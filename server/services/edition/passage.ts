// L'édito : le passage du matin (spec 2026-12-23-edition-du-matin). Toutes les cinq minutes de
// 6 h 15 à 9 h, heure de Paris, les jours choisis : la collecte, puis au passage suivant le choix.
// Chaque étape est enregistrée quand elle réussit : un redémarrage reprend sans refaire ni repayer.
// Une étape ratée est retentée deux fois ; ensuite l'écran dit simplement ce qui a manqué.
import type { Edition, EditionReglages } from "@shared/schema";
import { localWallClock, parisTodayString } from "../../utils/timezone";
import { passage } from "../../arret-propre";
import { parseDateRelative } from "../reading/source";
import type { SerpOptions, SerpResult } from "../serp";
import { choisirSujets, type Choix, type DepsChoix, type PisteLue } from "./choisir";
import { adresse, type ArticleLu } from "./flux";
import { utilisatricesEdition } from "./interrupteur";
import { anticipationsDues, type SujetMemoire } from "./memoire";
import { requetesDuJour } from "./recherches";
import { regrouper, type Origine } from "./regrouper";
import { aPlusieurs, faireLeTour, type DepsTour } from "./tour";
import { trierPistes, type SortieTri } from "./trier";

export const ESSAIS_MAX = 3;
const PAGES_MAX = 25;
const TEXTE_MAX = 12_000;
const DEBUT_MIN = 6 * 60 + 15;
const FIN_MIN = 9 * 60;
const JOURS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export interface Collecte {
  pistes: PisteLue[];
  muets: string[];
  /** Nombre d'articles récents lus dans les magazines. */
  lus: number;
  /** Ce qui était sur les pages d'accueil, sans date : demain, ce ne sera plus neuf. */
  unes: string[];
}

export interface DepsIa extends DepsChoix { trier(prompt: string): Promise<SortieTri> }

export interface DepsEdition {
  actif(userId: string): boolean;
  /** Null : aucun réglage enregistré, donc aucun projet pour L'édito. */
  reglages(userId: string): Promise<EditionReglages | null>;
  /** L'édition de ce jour, créée si besoin. */
  edition(userId: string, projectId: number, jour: string): Promise<Edition>;
  memoire(userId: string, projectId: number): Promise<SujetMemoire[]>;
  /** Les `unes` de l'édition précédente. */
  dejaVus(userId: string, projectId: number, jour: string): Promise<Set<string>>;
  /** Faux : le plafond de dépense de l'utilisatrice est atteint. */
  depensePermise(userId: string): Promise<boolean>;
  /** Ce qui lit les magazines ; chaque lecture payante est comptée dans l'édition. */
  tour(e: Edition): DepsTour;
  chercher(userId: string, requete: string, opts: SerpOptions): Promise<SerpResult[]>;
  lireArticle(url: string, max: number): Promise<string | null>;
  /** Les appels IA de cette édition ; chacun ajoute son coût dès qu'il est connu. */
  ia(e: Edition, r: EditionReglages): Promise<DepsIa>;
  coutRecherche: number;
  ajouterCout(editionId: number, eur: number): Promise<void>;
  enregistrerCollecte(editionId: number, c: Collecte): Promise<void>;
  enregistrerChoix(e: Edition, c: Choix): Promise<void>;
  noterEchec(editionId: number, etape: string, essais: number, raison: string | null): Promise<void>;
  /** En vacances : rien n'est lu, rien n'est dépensé. */
  enVacances?(userId: string, jour: string): Promise<boolean>;
  /** Un seul passage à la fois, y compris entre deux serveurs. Null : un autre est en cours. */
  seul<T>(userId: string, fn: () => Promise<T>): Promise<T | null>;
}

export function dansLaFenetre(maintenant: Date, jours: number[] = [1, 2, 3, 4, 5]): boolean {
  const { minuteOfDay, dayAbbr } = localWallClock("Europe/Paris", maintenant);
  const jour = JOURS.findIndex((j) => j.toLowerCase() === dayAbbr.toLowerCase().slice(0, 3));
  return jours.includes(jour === 0 ? 7 : jour) && minuteOfDay >= DEBUT_MIN && minuteOfDay < FIN_MIN;
}

/** Les résultats d'une recherche, dans la forme des articles de magazine. */
export const resultatsEnArticles = (l: SerpResult[], maintenant: Date): ArticleLu[] => l.flatMap((x) => {
  const url = adresse(x.link);
  return !url || !x.title ? [] : [{
    titre: x.title, resume: x.description ?? "", url, magazine: x.source || new URL(url).hostname.replace(/^www\./, ""),
    date: parseDateRelative(x.publishedAtRaw, maintenant)?.toISOString() ?? null,
  }];
});

/** Ce qui vient vraiment de ce site : la recherche ne respecte pas toujours « site: ». */
export const duSite = (l: ArticleLu[], site: string): ArticleLu[] => l.filter((a) => {
  const h = new URL(a.url).hostname;
  return h === site || h.endsWith(`.${site}`);
});

const RATE: Record<"collecte" | "choix", string> = {
  collecte: "La presse n'a pas pu être lue ce matin. Naya réessaiera au prochain matin de parution.",
  choix: "Le choix des sujets n'a pas abouti ce matin. Naya réessaiera au prochain matin de parution.",
};

async function collecter(d: DepsEdition, e: Edition, r: EditionReglages, maintenant: Date): Promise<void> {
  const [memoire, dejaVus] = await Promise.all([d.memoire(e.userId, e.projectId), d.dejaVus(e.userId, e.projectId, e.jour)]);
  const requetes = requetesDuJour(e.jour, anticipationsDues(memoire, e.jour));
  const [tour, recherches] = await Promise.all([
    faireLeTour(d.tour(e), r.sources, e.jour, maintenant, dejaVus),
    aPlusieurs(requetes, 4, async (q): Promise<(ArticleLu & { origine: Origine })[]> => {
      try {
        const l = await d.chercher(e.userId, q.requete, q.opts);
        await d.ajouterCout(e.id, d.coutRecherche);
        return resultatsEnArticles(l, maintenant).map((a) => ({ ...a, origine: q.anticipation ? "anticipation" : "recherche" }));
      } catch (err: any) {
        console.warn(`[edition] recherche « ${q.requete} » :`, err?.message ?? err);
        return [];
      }
    }),
  ]);
  const ia = await d.ia(e, r);
  const triees = await trierPistes(ia.trier, regrouper([...tour.articles, ...recherches.flat()]));
  const textes = await aPlusieurs(triees.slice(0, PAGES_MAX), 6, async (p) => {
    // Le premier article lisible de la piste suffit ; un refus du site laisse le résumé.
    for (const a of p.articles.slice(0, 2)) {
      const t = await d.lireArticle(a.url, TEXTE_MAX).catch(() => null);
      if (t) return t;
    }
    return null;
  });
  await d.enregistrerCollecte(e.id, {
    pistes: triees.map((p, i) => ({ ...p, texte: textes[i] ?? null })), muets: tour.muets, lus: tour.articles.length, unes: tour.sansDate,
  });
}

async function choisir(d: DepsEdition, e: Edition, r: EditionReglages): Promise<void> {
  const memoire = await d.memoire(e.userId, e.projectId);
  const { pistes } = e.collecte as Collecte;
  await d.enregistrerChoix(e, await choisirSujets(await d.ia(e, r), { pistes, memoire, jour: e.jour }));
}

/** Fait avancer l'édition du jour d'une étape au plus. */
export async function avancer(d: DepsEdition, userId: string, maintenant: Date): Promise<"rien" | "collecte" | "choix"> {
  if (!d.actif(userId)) return "rien";
  const r = await d.reglages(userId);
  if (!r || !dansLaFenetre(maintenant, r.jours)) return "rien";
  if (await d.enVacances?.(userId, parisTodayString(maintenant))) return "rien";
  const fait = await d.seul(userId, async () => {
    const e = await d.edition(userId, r.projectId, parisTodayString(maintenant));
    if ((e.etape !== "collecte" && e.etape !== "choix") || e.essais >= ESSAIS_MAX) return "rien" as const;
    if (e.coutEur >= r.plafondEur || !(await d.depensePermise(userId))) {
      await d.noterEchec(e.id, e.etape, ESSAIS_MAX, "Le budget prévu est atteint : Naya s'est arrêtée là.");
      return "rien" as const;
    }
    const etape = e.etape;
    try {
      await (etape === "collecte" ? collecter(d, e, r, maintenant) : choisir(d, e, r));
    } catch (err: any) {
      const essais = e.essais + 1;
      console.error(`[edition] ${etape}, essai ${essais} :`, err?.message ?? err);
      await d.noterEchec(e.id, etape, essais, essais >= ESSAIS_MAX ? RATE[etape] : null);
      return "rien" as const;
    }
    console.log(`[edition] ${e.jour} : ${etape} terminée`);
    return etape;
  });
  return fait ?? "rien";
}

async function tic(): Promise<void> {
  const utilisatrices = utilisatricesEdition();
  if (!utilisatrices.length) return;
  const { depsEdition } = await import("./deps");
  for (const u of utilisatrices) {
    try {
      await avancer(depsEdition, u, new Date());
    } catch (e: any) {
      console.error("[edition] passage :", e?.message ?? e);
    }
  }
}

export function scheduleEdition(): void {
  setInterval(passage("edition", tic), 5 * 60_000);
  console.log("[edition] L'édito : passage de 6 h 15 à 9 h Paris (EDITION_USERS)");
}
