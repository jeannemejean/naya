// Petits outils communs aux adaptateurs des gestes de Claude (deps.ts, deps-marque.ts,
// deps-clients.ts) : passer des champs du catalogue aux colonnes et retour, extraire l'état d'une
// ligne pour le journal, dire ce qui a changé. Aucun accès à la base hors `projetsDe` et
// `projetIntrouvable`.
import { storage } from "../../storage";
import type { LigneJournal } from "../agent/depot";
import type { Fait, FiltreLecture } from "./service";

export type Valeurs = Record<string, unknown>;
export type Carte = Record<string, string>;

/** Champs du catalogue → colonnes. */
export function versColonnes(v: Valeurs, carte: Carte): Valeurs {
  const sortie: Valeurs = {};
  for (const [champ, col] of Object.entries(carte)) if (champ in v) sortie[col] = v[champ];
  return sortie;
}

/** Une ligne de la base → champs du catalogue (les instants en texte). */
export function versChamps(ligne: Record<string, any>, carte: Carte): Valeurs {
  const sortie: Valeurs = {};
  for (const [champ, col] of Object.entries(carte)) sortie[champ] = enJson(ligne[col]);
  return sortie;
}

export const enJson = (v: unknown) => (v instanceof Date ? v.toISOString() : v ?? null);

/** Les colonnes `cles` d'une ligne, prêtes pour le journal (JSON). */
export function extrait(ligne: Record<string, any> | null | undefined, cles: string[]): Valeurs {
  const sortie: Valeurs = {};
  for (const k of cles) sortie[k] = enJson(ligne?.[k]);
  return sortie;
}

const court = (v: unknown) => {
  if (Array.isArray(v) || (v && typeof v === "object")) return null;
  const s = v == null ? "vide" : String(v);
  return s.length > 40 ? null : s;
};

/** « statut active → paused, description modifiée » */
export function changements(avant: Record<string, any>, apres: Record<string, any>, champs: Valeurs, carte: Carte): string {
  return Object.keys(champs).map((champ) => {
    const col = carte[champ] ?? champ;
    const a = court(enJson(avant[col])), b = court(enJson(apres[col]));
    if (a !== null && a === b) return `${champ} inchangé`;
    return a !== null && b !== null ? `${champ} ${a} → ${b}` : `${champ} modifié`;
  }).join(", ");
}

function contient(textes: unknown[], mot: string): boolean {
  const m = mot.toLowerCase();
  return textes.some((t) => typeof t === "string" && t.toLowerCase().includes(m));
}

export function filtrer<T extends { id: number }>(l: T[], f: FiltreLecture, textes: (x: T) => unknown[]): T[] {
  let r = l;
  if (f.ids?.length) r = r.filter((x) => f.ids!.includes(x.id));
  if (f.recherche) r = r.filter((x) => contient(textes(x), f.recherche!));
  return r;
}

export const tronque = (t: unknown, max: number) => (typeof t === "string" && t.length > max ? `${t.slice(0, max)}… (tronqué : naya_lire avec ids pour tout lire)` : t ?? null);

export async function projetsDe(userId: string, f: FiltreLecture): Promise<number[]> {
  if (f.projet) return (await storage.getProject(f.projet, userId)) ? [f.projet] : [];
  return (await storage.getProjects(userId, 200)).map((p) => p.id);
}

/** Ses projets (un seul avec le filtre projet), avec leur nom. */
export async function projetsLus(userId: string, f: FiltreLecture) {
  const l = await storage.getProjects(userId, 200);
  return f.projet ? l.filter((p) => p.id === f.projet) : l;
}

export async function projetIntrouvable(userId: string, id: unknown): Promise<string | null> {
  if (id == null) return null;
  return (await storage.getProject(id as number, userId)) ? null : `projet #${id} introuvable.`;
}

export const fait = (lignes: LigneJournal[], libelle: string, phrase: string): Fait => ({ lignes, libelle, phrase });

/** Le début d'un texte, pour un libellé d'une ligne. */
export function debut(t: unknown, max = 50): string {
  const s = String(t ?? "").replace(/\s+/g, " ").trim();
  return s.length > max ? `${s.slice(0, max)}…` : s;
}
