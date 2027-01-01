// L'édito : le câblage réel du passage du matin (base, réseau, IA).
import type { Edition, EditionReglages } from "@shared/schema";
import type { z } from "zod/v4";
import { NAYA_SYSTEM_VOICE } from "../../naya-voice";
import { route } from "../ai/router";
import type { ImageIa } from "../ai/types";
import { genererStructure } from "../ai/structure";
import { collecterParLot, instagramDataset } from "../brightdata-enrich";
import { CLAUDE_MODELS } from "../claude";
import { buildNayaContext } from "../naya-context";
import { passageUnique } from "../passage-unique";
import { enVacances } from "../vacances/jours";
import { lireProfilInstagram } from "../profils-veille/collecte/instagram";
import { gardeDepense } from "../routines/garde";
import { SCRAPE_COST_EUR, SERP_COST_EUR, recordSpend } from "../usage";
import { chercher } from "../veille/collecte";
import { telechargerTexte } from "./adresse-sure";
import { SCHEMA_CHOIX, SCHEMA_MEME_IDEE } from "./choisir";
import { coutApresEchec } from "./cout";
import { lireTexte, type ArticleLu } from "./flux";
import { editionActivePour } from "./interrupteur";
import { duSite, resultatsEnArticles, type DepsEdition, type DepsIa } from "./passage";
import * as s from "./stockage";
import type { DepsTour } from "./tour";
import { SCHEMA_TRI } from "./trier";

const FOCUS = "sujets éditoriaux : campagnes de mode, de beauté et de lifestyle";

/** La consigne de fond de chaque appel : la voix de Naya, le contexte du projet, la ligne éditoriale. */
export function systemeEdition(contexte: string, r: Pick<EditionReglages, "ligneEditoriale" | "corrections">): string {
  return [
    NAYA_SYSTEM_VOICE, "", contexte, "",
    "Tu prépares L'édito : les sujets que la marque publiera sous son nom, chaque matin. Tu écris en français.",
    "", "LIGNE ÉDITORIALE (elle prime sur tes habitudes) :", r.ligneEditoriale || "(aucune ligne enregistrée)",
    ...(r.corrections.length ? ["", "Corrections déjà données, à respecter :", ...r.corrections.map((c) => `- ${c}`)] : []),
  ].join("\n");
}

/** Les dernières publications d'un compte public. */
async function lireInstagram(profil: string, magazine: string): Promise<ArticleLu[]> {
  const ds = instagramDataset();
  const [brut] = (ds ? await collecterParLot(ds, [profil], { maxWaitMs: 180_000 }) : null) ?? [];
  if (!brut) throw new Error("profil non lu");
  const p = lireProfilInstagram(brut);
  if (p.erreur) throw new Error(p.erreur);
  return p.posts.filter((x) => x.legende).map((x) => ({
    titre: x.legende!.replace(/\s+/g, " ").slice(0, 160), resume: x.legende!.replace(/\s+/g, " ").slice(0, 500), url: x.url, magazine, date: x.publieLe?.toISOString() ?? null,
  }));
}

const depsTour = (e: Edition): DepsTour => ({
  telecharger: (url) => telechargerTexte(url),
  instagram: async (profil, magazine) => {
    // Compté dès que l'appel part, comme partout ailleurs : un profil vide se paie aussi.
    recordSpend(e.userId, SCRAPE_COST_EUR).catch(() => {});
    await s.ajouterCout(e.id, SCRAPE_COST_EUR);
    return lireInstagram(profil, magazine);
  },
  rechercher: async (m) => {
    const site = new URL(m.url).hostname.replace(/^www\./, "");
    const l = await chercher(e.userId, `site:${site}`, { vertical: "news", freshness: "week", ...(m.langue ? { langue: m.langue } : {}) });
    await s.ajouterCout(e.id, SERP_COST_EUR);
    return duSite(resultatsEnArticles(l, new Date()), site).map((a) => ({ ...a, magazine: m.nom }));
  },
});

/** Lu directement chez le magazine. Un refus reste un refus : la piste garde son résumé. */
export async function lireArticle(url: string, max: number): Promise<string | null> {
  const texte = lireTexte(await telechargerTexte(url.replace(/^http:/i, "https:")), max);
  return texte.length >= 300 ? texte : null;
}

/** Un appel IA de L'édito : la sortie vérifiée par son schéma, et son coût ajouté à l'édition, même raté. */
export interface AppelEdition<T> {
  schema: z.ZodType<T>; prompt: string; model: string; maxTokens: number; etape: string; images?: ImageIa[]; effort?: "low" | "medium" | "high"; delaiMs: number; reprises: number;
}
export async function appelEdition(e: Pick<Edition, "id" | "userId" | "projectId">, r: Pick<EditionReglages, "ligneEditoriale" | "corrections">) {
  const system = systemeEdition(await buildNayaContext(e.userId, e.projectId, FOCUS, { destinataire: "audience" }), r);
  return async <T>(o: AppelEdition<T>): Promise<T> => {
    try {
      const { valeur, coutEur } = await genererStructure({ ...o, system, taskKind: "edition", userId: e.userId, projectId: e.projectId });
      await s.ajouterCout(e.id, coutEur);
      return valeur;
    } catch (err) {
      await s.ajouterCout(e.id, coutApresEchec(err, { ...o, system }));
      throw err;
    }
  };
}

export const depsEdition: DepsEdition = {
  actif: (u) => editionActivePour(u),
  reglages: s.reglagesDe, edition: s.editionOuCreer, memoire: s.memoireDe, dejaVus: s.unesPrecedentes,
  depensePermise: async (u) => !(await gardeDepense(u)),
  tour: depsTour,
  chercher, lireArticle,
  coutRecherche: SERP_COST_EUR,
  enVacances,
  ajouterCout: s.ajouterCout, enregistrerCollecte: s.enregistrerCollecte, enregistrerChoix: s.enregistrerChoix, noterEchec: s.noterEchec,
  seul: async (u, fn) => {
    const p = await passageUnique(`edition:${u}`, null, fn);
    return p.etat === "fait" ? p.valeur : null;
  },
  ia: async (e, r): Promise<DepsIa> => {
    const appeler = await appelEdition(e, r);
    const model = route("edition").model;
    return {
      trier: (prompt) => appeler({ schema: SCHEMA_TRI, prompt, model: CLAUDE_MODELS.fast, maxTokens: 6000, etape: "tri des pistes", delaiMs: 180_000, reprises: 1 }),
      // Un seul choix par matin, et tout en dépend : le modèle prend le temps qu'il faut. S'il a dépassé
      // la place ou le temps prévus, l'essai suivant réfléchit moins longtemps plutôt que de rater pareil.
      choisir: (prompt) => appeler({ schema: SCHEMA_CHOIX, prompt, model, maxTokens: 20_000, etape: "choix des sujets", effort: e.essais > 0 ? "medium" : "high", delaiMs: 330_000, reprises: 0 }),
      memeIdee: (prompt) => appeler({ schema: SCHEMA_MEME_IDEE, prompt, model, maxTokens: 4000, etape: "comparaison des idées", effort: "low", delaiMs: 90_000, reprises: 1 }),
    };
  },
};
