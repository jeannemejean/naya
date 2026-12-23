// L'édito : reprise unique de l'historique tenu par l'ancienne chaîne (PUR). Champs utiles seulement.
import type { EtatSujet } from "@shared/edition";
import { cleCampagne } from "./memoire";

export interface LigneImport {
  jour: string; etat: Extract<EtatSujet, "importe" | "a_suivre">; marque: string; campagne: string;
  mecanisme: string; these: string; hypothese: string; decision: string; dates: string; dateRelance: string | null; titre: string | null;
}

const JOUR = /^\d{4}-\d{2}-\d{2}/;
const texte = (v: unknown, max: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
/** Certaines entrées gardent un objet {objectif, hypothèse…} : ses phrases, bout à bout. */
const phrases = (v: unknown, max: number): string =>
  v && typeof v === "object" ? texte(Object.values(v).filter((x) => typeof x === "string").join(" "), max) : texte(v, max);

/** « 2026-11-12 », ou l'objet {date}. Une consigne en toutes lettres n'est pas une date. */
function dateDe(v: unknown): string | null {
  const s = v && typeof v === "object" ? (v as { date?: unknown }).date : v;
  const lu = typeof s === "string" ? s.match(JOUR)?.[0] : undefined;
  return lu && !Number.isNaN(Date.parse(`${lu}T00:00:00Z`)) ? lu : null;
}

/** « Prada — L'Écho » → « Prada ». Sans séparateur, rien : mieux vaut vide que faux. */
export function marqueDeCampagne(campagne: string): string {
  const [avant, ...reste] = campagne.split(/\s+[×—–|]\s+|\s+-\s+|\s*:\s+/);
  return reste.length && avant.trim().split(/\s+/).length <= 4 ? avant.trim() : "";
}

export function lireMemoireCodex(json: unknown): { sujets: LigneImport[]; anticipations: LigneImport[] } {
  const d = (json ?? {}) as Record<string, any>;
  const articles = new Map<unknown, any>();
  for (const l of Array.isArray(d.blog_deliveries) ? d.blog_deliveries : []) {
    for (const a of Array.isArray(l?.articles) ? l.articles : []) if (a?.id != null) articles.set(a.id, a);
  }
  const ligne = (e: any, etat: LigneImport["etat"], jour: string | null, relance: string | null): LigneImport | null => {
    const campagne = texte(e?.campaign, 300);
    if (!campagne || !jour) return null;
    const article = articles.get(e.article_id);
    return {
      jour, etat, campagne,
      marque: texte(e.brand, 120) || texte(article?.brand, 120) || marqueDeCampagne(campagne),
      mecanisme: phrases(e.mechanism ?? e.early_angle, 600), these: phrases(e.thesis, 600), hypothese: phrases(e.hypothesis, 600),
      decision: phrases(e.decision, 600), dates: phrases(e.campaign_dates, 400), dateRelance: relance,
      titre: texte(article?.title, 200) || texte(e.theme, 200) || null,
    };
  };
  const uniques = (l: (LigneImport | null)[]): LigneImport[] => {
    const vus = new Set<string>();
    return l.filter((x): x is LigneImport => {
      if (!x) return false;
      const cle = cleImport(x);
      return vus.has(cle) ? false : !!vus.add(cle);
    });
  };
  return {
    sujets: uniques((Array.isArray(d.entries) ? d.entries : []).map((e: any) => ligne(e, "importe", dateDe(e?.date) ?? dateDe(e?.assessed_on) ?? dateDe(e?.research_date), null))),
    anticipations: uniques((Array.isArray(d.upcoming_watchlist) ? d.upcoming_watchlist : [])
      .map((e: any) => ligne(e, "a_suivre", dateDe(e?.reviewed_on) ?? dateDe(e?.added_on) ?? dateDe(d.updated_at), dateDe(e?.next_check) ?? dateDe(e?.next_announced_date)))),
  };
}

/** Ce qui fait qu'une ligne est déjà importée : son état, son jour, sa campagne. */
export const cleImport = (l: { etat: string; jour: string; campagne: string }): string => `${l.etat}|${l.jour}|${cleCampagne("", l.campagne)}`;
