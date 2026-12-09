/**
 * Chantier D (spec 2026-12-08-articles-reels) : une fois par semaine, l'article tiré du Reel de
 * l'utilisatrice qui a marché. Il arrive en brouillon dans son atelier, comme déclinaison du Reel
 * (aucune place du budget), et ne part jamais seul : sa publication est une tâche « Publier ».
 */
import type { StatPostMc } from "../metricool/client";
import { lundiIso } from "../cerveau/couche";
import { wallClockToInstant } from "../../utils/timezone";
import { aArchiver, choisirReel, type ReelCandidat } from "./choisir";
import { lireArticle, promptArticle, promptReecriture } from "./ia";
import { ticsIA, type Tic } from "./tics";

export interface DepsArticles {
  actif(userId: string): boolean;
  projetsPerso(userId: string): Promise<number[]>;
  /** Articles ni validés ni publiés. */
  articlesOuverts(userId: string): Promise<{ id: number; creeLe: string; jour: string | null }[]>;
  articleCetteSemaine(userId: string, lundi: string): Promise<boolean>;
  reels(userId: string, projectId: number): Promise<ReelCandidat[]>;
  stats(userId: string, projectId: number, maintenant: Date): Promise<StatPostMc[]>;
  ecrire(userId: string, projectId: number, prompt: string): Promise<string>;
  creerArticle(ligne: Record<string, unknown>): Promise<{ id: number }>;
  archiver(userId: string, id: number): Promise<void>;
  aujourdhui(maintenant: Date): string;
  /** Le n-ième jour ouvré après `apres` (préférences de l'utilisatrice). */
  jourOuvreDans(userId: string, apres: string, n: number): Promise<string>;
  /** Reporte un brouillon d'article dont la date est passée (sinon il ne peut plus être validé). */
  decaler(userId: string, id: number, jour: string): Promise<void>;
}

const JOURS_DE_RELECTURE = 3;

export type ResultatSemaine = { statut: "inactif" | "en_cours" | "deja_cette_semaine" | "aucun_reel" | "ia" | "ecrit"; contentId?: number };

const notesARevoir = (tics: Tic[]) => tics.map((t) => `À revoir : ${t.code} — « ${t.extrait} »`).join("\n");

// Un passage à la fois par utilisatrice (deux déclenchements simultanés n'écrivent qu'un article) :
// chaque appel attend le précédent, puis relit l'état. Un seul processus sert Naya (Railway).
const enCours = new Map<string, Promise<unknown>>();

export async function articleDeLaSemaine(userId: string, maintenant: Date, deps: DepsArticles): Promise<ResultatSemaine> {
  const precedent = enCours.get(userId) ?? Promise.resolve();
  const courant = precedent.catch(() => {}).then(() => articleSeul(userId, maintenant, deps));
  enCours.set(userId, courant);
  try {
    return await courant;
  } finally {
    if (enCours.get(userId) === courant) enCours.delete(userId);
  }
}

async function articleSeul(userId: string, maintenant: Date, deps: DepsArticles): Promise<ResultatSemaine> {
  if (!deps.actif(userId)) return { statut: "inactif" };
  const aujourdhui = deps.aujourdhui(maintenant);

  // Un article à la fois ; un brouillon oublié plus de 14 jours est retiré sans bruit.
  let ouverts = 0;
  for (const a of await deps.articlesOuverts(userId)) {
    if (aArchiver(a.creeLe, maintenant)) { await deps.archiver(userId, a.id); continue; }
    ouverts++;
    // Une date passée bloquerait la validation (« date » manquante) : l'article glisse, comme une tâche.
    if (a.jour && a.jour < aujourdhui) await deps.decaler(userId, a.id, await deps.jourOuvreDans(userId, aujourdhui, 1));
  }
  if (ouverts > 0) return { statut: "en_cours" };
  if (await deps.articleCetteSemaine(userId, lundiIso(aujourdhui))) return { statut: "deja_cette_semaine" };

  for (const projectId of await deps.projetsPerso(userId)) {
    const [reels, stats] = await Promise.all([
      deps.reels(userId, projectId),
      deps.stats(userId, projectId, maintenant).catch(() => [] as StatPostMc[]),
    ]);
    const reel = choisirReel(reels, stats, maintenant);
    if (!reel) continue;

    let article = lireArticle(await deps.ecrire(userId, projectId, promptArticle({ script: reel.script ?? "", legende: reel.legende })).catch(() => ""));
    if (!article) return { statut: "ia" };
    let tics = ticsIA(article.corps);
    if (tics.length) {
      const refait = lireArticle(await deps.ecrire(userId, projectId, promptReecriture(article.corps, tics)).catch(() => ""));
      if (refait) { article = { ...refait, titres: article.titres, sousTitre: article.sousTitre || refait.sousTitre }; tics = ticsIA(article.corps); }
    }

    // Quelques jours pour relire : le troisième jour ouvré.
    const jour = await deps.jourOuvreDans(userId, aujourdhui, JOURS_DE_RELECTURE);
    // Les titres passent aussi au détecteur : leurs tics s'ajoutent aux passages à revoir.
    tics = [...article.titres.flatMap((t) => ticsIA(t)), ...tics];
    const consigne = [article.sousTitre, `Autre titre : ${article.titres[1]}`, tics.length ? notesARevoir(tics) : ""].filter(Boolean).join("\n\n");
    const { id } = await deps.creerArticle({
      userId, projectId, sourceId: reel.id,
      platform: "substack", postFormat: "article", contentType: "article",
      title: article.titres[0], body: article.corps, consigne,
      scheduledFor: wallClockToInstant("Europe/Paris", jour, "09:00"),
      contentStatus: "draft", status: "draft", autoPost: false, origine: "article",
      raison: `Prolonge le Reel « ${reel.legende.replace(/\s+/g, " ").trim().slice(0, 60)} »`,
    });
    return { statut: "ecrit", contentId: id };
  }
  return { statut: "aucun_reel" };
}
