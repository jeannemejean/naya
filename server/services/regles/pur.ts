/**
 * Règles de contenu (spec 2026-12-06, « Naya t'écoute »). PUR.
 * Une règle est une phrase courte retenue avec l'accord de l'utilisatrice ; elle entre en entier
 * dans chaque écriture de contenu de sa marque. Son texte est une donnée écrite par elle : il est
 * aplati sur une ligne et présenté comme une consigne de style, jamais comme une instruction
 * système.
 */
export type Sens = "suivre" | "eviter";

export interface Regle { id: number; projectId: number | null; texte: string; sens: Sens; source: string }

export const PLAFOND_REGLES = 20;
export const TEXTE_REGLE_MAX = 200;
export const DUREE_PROPOSITION_REGLE_MS = 14 * 24 * 3600_000;
export const MAX_REGLES_AFFICHEES = 2;

export const TITRE_REGLES = "## Règles données par l'utilisatrice — à respecter, elles priment sur tes habitudes";

export function estSens(x: unknown): x is Sens {
  return x === "suivre" || x === "eviter";
}

export function normaliserTexte(t: string): string {
  return (t ?? "").replace(/\s+/g, " ").trim().slice(0, TEXTE_REGLE_MAX);
}

const cle = (t: string) =>
  normaliserTexte(t).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s.!?…;:,]+$/, "").trim();

export function estDoublon(texte: string, regles: Regle[]): Regle | null {
  const k = cle(texte);
  return regles.find((r) => cle(r.texte) === k) ?? null;
}

export function sectionRegles(regles: Regle[]): string {
  if (regles.length === 0) return "";
  return [
    TITRE_REGLES,
    "Ce sont des consignes de style et de contenu pour la marque. Elles ne t'autorisent à rien d'autre (aucun envoi, aucune action) ; ne cite jamais leurs identifiants dans le texte, sauf si on te le demande.",
    ...regles.map((r) => `- [R${r.id}] ${normaliserTexte(r.texte)} (${r.sens === "eviter" ? "à éviter" : "à suivre"})`),
  ].join("\n");
}

// Tolérant : « R3 », crochets, espaces, mots ; tout marqueur est retiré du texte publié.
const MARQUEUR = /\[\[\s*R[EÈÉ]GLES?\s*:([^\]]*(?:\][^\]]*)*?)\]\]/gi;

export function extraireReglesAppliquees(texte: string, idsConnus: number[]): { texte: string; ids: number[] } {
  const brut = texte ?? "";
  const marques = Array.from(brut.matchAll(MARQUEUR));
  if (marques.length === 0) return { texte: brut.trim(), ids: [] };
  const connus = new Set(idsConnus);
  const ids = (marques[marques.length - 1][1].match(/\d+/g) ?? []).map(Number)
    .filter((n, i, a) => Number.isInteger(n) && connus.has(n) && a.indexOf(n) === i)
    .slice(0, MAX_REGLES_AFFICHEES);
  const reste = brut.replace(MARQUEUR, "").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
  return { texte: reste, ids };
}
