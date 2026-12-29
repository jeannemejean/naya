// Le passage du matin sur les stories (spec 2026-12-22-stories-adaptees) : à 6 h, et à 8 h si 6 h n'a
// rien pu lire. Pour chaque projet relié à une marque Metricool : ce qui était prévu ces deux derniers
// jours, ce qui est vraiment sorti, et les stories d'aujourd'hui et de demain, réécrites seulement si
// elles s'appuient sur quelque chose qui n'a pas eu lieu. Une lecture refusée n'écrit RIEN.
// Toutes les E/S passent par DepsStories (câblage réel : deps.ts).
import type { ConnexionMarquesMc, ConnexionMc, RefusMc, StoryMc } from "../metricool/client";
import type { ImageIa } from "../ai/types";
import type { LigneJournal } from "../agent/depot";
import { heureParis, jourParis } from "../communaute/pur";
import { lundiDe } from "../campagne/budget/budget";
import { utilisatricesSuiviMetricool } from "../metricool/suivi/interrupteur";
import { passage } from "../../arret-propre";
import {
  consigneStories, DERNIERE_HEURE, doitPasser, fenetresStories, messageStories, modifiableSansRisque, resumeChangement, retenirDecisions,
  type DecisionStory, type StoryPrevue, type StorySuivante,
} from "./pur";

const MIN = 60_000;
/** Les plus récentes : ce sont elles que les stories du jour prolongent. */
const IMAGES_MAX = 10;

type Post = Record<string, any> & { id: number };

export interface DepsStories {
  utilisateurs(): string[];
  connexion(userId: string): Promise<ConnexionMarquesMc | null>;
  /** null : la dépense est permise. */
  garde(userId: string): Promise<unknown | null>;
  lire(cx: ConnexionMc, debut: Date, fin: Date): Promise<{ ok: true; stories: StoryMc[] } | RefusMc>;
  /** Stories que Naya avait prévues ces jours-là, même retirées du calendrier ou supprimées depuis. */
  prevues(userId: string, projectId: number, debut: Date, fin: Date): Promise<StoryPrevue[]>;
  /** Stories Instagram pas encore sorties, de `debut` à `fin`. */
  suivantes(userId: string, projectId: number, debut: Date, fin: Date): Promise<Post[]>;
  image(adresse: string, legende: string): Promise<ImageIa | null>;
  decider(userId: string, projectId: number, consigne: string, images: ImageIa[]): Promise<DecisionStory[]>;
  relire(userId: string, id: number): Promise<Post | undefined>;
  /** Faux : validé entre-temps, rien d'écrit. */
  enregistrer(userId: string, post: Post, patch: { title: string; body: string }): Promise<boolean>;
  /** Les tâches ouvertes qui citent l'ancien titre prennent le nouveau ; rend ce qui a changé. */
  renommerTaches(userId: string, contentId: number, avant: string, apres: string): Promise<LigneJournal[]>;
  journaliser(userId: string, resume: string, lignes: LigneJournal[]): Promise<void>;
  /** Remet ces lignes dans leur état d'avant (journal impossible). */
  remettre(userId: string, lignes: LigneJournal[]): Promise<void>;
  message(userId: string, texte: string, lien: string): Promise<void>;
}

const iso = (d: unknown): string => new Date(d as any).toISOString();
const enSuivante = (p: Post): StorySuivante => ({ id: p.id, titre: p.title ?? "", texte: p.body ?? "", prevueLe: iso(p.scheduledFor), modifiable: modifiableSansRisque(p) });
const inchangee = (p: Post | undefined, s: StorySuivante): p is Post => {
  if (!p?.scheduledFor) return false;
  const f = enSuivante(p);
  return f.modifiable && f.titre === s.titre && f.texte === s.texte && f.prevueLe === s.prevueLe;
};

/** Projets déjà traités aujourd'hui : 8 h ne reprend que ceux que 6 h n'a pas pu finir. */
const faits = new Map<string, string>();
export const oublierPassages = () => faits.clear();

/** Vrai si le projet est réglé pour la journée ; faux : à reprendre au passage suivant. */
async function passerProjet(deps: DepsStories, userId: string, cx: ConnexionMarquesMc, projectId: number, maintenant: Date): Promise<boolean> {
  const f = fenetresStories(maintenant);
  const posts = await deps.suivantes(userId, projectId, maintenant, f.finSuivantes);
  if (posts.length === 0) return true;

  // 1. Ce qui est sorti : toutes les marques du projet, ou rien (jamais juger sur une lecture partielle).
  const publiees: StoryMc[] = [];
  for (const m of cx.marques.filter((x) => x.projectId === projectId)) {
    const r = await deps.lire({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId: m.blogId }, f.debutPassees, maintenant);
    if (!r.ok) {
      console.warn(`[stories] projet ${projectId} : Metricool non lu (${m.nom} : ${r.raison}), rien n'a changé`);
      return false;
    }
    publiees.push(...r.stories);
  }
  publiees.sort((a, b) => Date.parse(a.publieeLe) - Date.parse(b.publieeLe));
  // Aucune story : rien publié, ou pas encore relevé ? On laisse à Metricool jusqu'au dernier passage.
  if (publiees.length === 0 && heureParis(maintenant) < DERNIERE_HEURE) return false;

  // 2. Ce qui était prévu, et l'avis du modèle.
  const prevues = await deps.prevues(userId, projectId, f.debutPassees, f.debutDuJour);
  if (publiees.length === 0 && prevues.length === 0) return true;
  const suivantes = posts.map(enSuivante);
  const premiere = Math.max(0, publiees.length - IMAGES_MAX);
  const images = (await Promise.all(publiees.map((s, i) => (i >= premiere && s.image ? deps.image(s.image, `Story publiée n° ${i + 1} :`) : null))))
    .filter((i): i is ImageIa => i !== null);
  const decisions = await deps.decider(userId, projectId, consigneStories({ prevues, publiees, suivantes, maintenant, images: images.length }), images);
  const { reecrire, prevenir } = retenirDecisions(decisions, suivantes, { publiees: publiees.length, prevues });

  // 3. Écrire : seulement ce qui n'a pas bougé pendant la réflexion, et jamais sans « Annuler ».
  const parId = new Map(suivantes.map((s) => [s.id, s]));
  const reecrites: Array<{ id: number; prevueLe: string; raison: string }> = [];
  for (const r of reecrire) {
    const s = parId.get(r.id)!;
    try {
      const avant = await deps.relire(userId, r.id);
      if (!inchangee(avant, s)) continue;
      if (!(await deps.enregistrer(userId, avant, { title: r.titre, body: r.texte }))) continue;
      const apres = (await deps.relire(userId, r.id)) ?? avant;
      const ligne: LigneJournal = {
        table: "content", id: r.id,
        avant: { title: avant.title, body: avant.body, contentStatus: avant.contentStatus ?? null, autoPost: avant.autoPost ?? false },
        apres: { title: r.titre, body: r.texte, contentStatus: apres.contentStatus ?? null, autoPost: apres.autoPost ?? false },
      };
      const taches = await deps.renommerTaches(userId, r.id, s.titre, r.titre).catch((e: any) => {
        console.error(`[stories] tâches du post ${r.id} :`, e?.message ?? e);
        return [] as LigneJournal[];
      });
      const lignes = [ligne, ...taches];
      try {
        await deps.journaliser(userId, resumeChangement({ prevueLe: s.prevueLe, titre: r.titre, raison: r.raison }), lignes);
      } catch (e: any) {
        console.error(`[stories] journal du post ${r.id}, je remets son texte :`, e?.message ?? e);
        await deps.remettre(userId, lignes);
        continue;
      }
      reecrites.push({ id: r.id, prevueLe: s.prevueLe, raison: r.raison });
    } catch (e: any) {
      console.error(`[stories] post ${r.id} :`, e?.message ?? e);
    }
  }

  // 4. Dire, en un seul message.
  const aPrevenir = prevenir.map((a) => ({ id: a.id, prevueLe: parId.get(a.id)!.prevueLe, raison: a.raison }));
  const texte = messageStories({ reecrites, aPrevenir });
  const cible = reecrites[0] ?? aPrevenir[0];
  if (texte && cible) {
    await deps.message(userId, texte, `/atelier?semaine=${lundiDe(jourParis(new Date(cible.prevueLe)))}&post=${cible.id}`)
      .catch((e: any) => console.error("[stories] message :", e?.message ?? e));
  }
  console.log(`[stories] projet ${projectId} : ${publiees.length} publiée(s), ${images.length} image(s) vue(s), ${prevues.length} prévue(s), ${reecrites.length} réécrite(s), ${aPrevenir.length} signalée(s)`);
  return true;
}

export async function passerStories(deps: DepsStories, maintenant: Date = new Date()): Promise<void> {
  const jour = jourParis(maintenant);
  for (const userId of deps.utilisateurs()) {
    try {
      const cx = await deps.connexion(userId);
      const projets = Array.from(new Set((cx?.marques ?? []).map((m) => m.projectId).filter((p): p is number => p != null)))
        .filter((p) => faits.get(`${userId}:${p}`) !== jour);
      if (!cx || projets.length === 0 || (await deps.garde(userId))) continue;
      for (const projectId of projets) {
        try {
          if (await passerProjet(deps, userId, cx, projectId, maintenant)) faits.set(`${userId}:${projectId}`, jour);
        } catch (e: any) {
          console.error(`[stories] projet ${projectId} :`, e?.message ?? e);
        }
      }
    } catch (e: any) {
      console.error(`[stories] passage (${userId}) :`, e?.message ?? e);
    }
  }
}

let dernier: Date | null = null;

async function tic(): Promise<void> {
  const maintenant = new Date();
  if (utilisatricesSuiviMetricool().length === 0 || !doitPasser(maintenant, dernier)) return;
  dernier = maintenant;
  const { depsStories } = await import("./deps");
  await passerStories(depsStories, maintenant);
}

export function scheduleStoriesPubliees(): void {
  // Tic de 10 min : la première story part à 8 h 30, un passage de 6 h ne doit jamais sauter.
  setInterval(passage("stories", tic), 10 * MIN);
  console.log("[stories] stories publiées : passage à 6 h et 8 h Paris (METRICOOL_SUIVI_USERS)");
}
