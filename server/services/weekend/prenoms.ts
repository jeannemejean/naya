// Aucun prénom ne part à l'IA (chaque appel est gardé dans `ai_invocations`). Module pur.
// Message : un jeton tient la place du nom, remis ici après coup. Foyer : « Personne 1 », « Personne 2 ».
import type { Language } from "@shared/language";
import type { MembrePrompt } from "../vie-perso/consignes";

export const PRENOM = "[PRENOM]";
export const MESSAGE_MAX = 299;
const NOM_MAX = 60;

const uneLigne = (s: string) => s.replace(/\s+/g, " ").trim();
/** Remplace un mot (ou des mots) entier, jamais un morceau de mot. */
function remplacer(texte: string, mots: string, par: string, o: { exact: boolean }): string {
  if (!mots.trim()) return texte;
  const motif = mots.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  return texte.replace(new RegExp(`(?<![\\p{L}\\p{N}])${motif}(?![\\p{L}\\p{N}\\p{M}])`, o.exact ? "gu" : "giu"), () => par);
}

// ─── Le message à quelqu'un ──────────────────────────────────────────────────────────────

const SEPARATEURS = /\s*(?:,|&|\+|\s(?:et|and)\s)\s*/i;
const NOM = /^\p{Lu}[\p{L}\p{M}'’.-]*(?: \p{Lu}[\p{L}\p{M}'’.-]*){0,2}$/u;
/** Le téléphone met une majuscule au premier mot : « Mes parents », « Copines » ne sont pas des prénoms. */
const PAS_UN_NOM = new Set(("ma mon mes ta ton tes sa son ses notre nos la le les l un une des my our the a an some "
  + "parents ami amie amis amies copain copine copains copines famille voisin voisine voisins voisines collègue collègues "
  + "quelqu'un personne friend friends family neighbour neighbours neighbor neighbors colleague colleagues someone anyone").split(" "));
const commun = (mot: string) => PAS_UN_NOM.has(mot.toLowerCase().replace(/’/g, "'"));

const ACCENTS = /[\u0300-\u036f]/g;
/** Comme `remplacer`, sans tenir compte de la casse ni des accents : « lea » est aussi Léa. */
function masquer(texte: string, mots: string, par: string): string {
  const d = texte.normalize("NFD"), sans: string[] = [], positions: number[] = [];
  for (let k = 0; k < d.length; k++) if (!/[\u0300-\u036f]/.test(d[k])) { sans.push(d[k]); positions.push(k); }
  const cherche = mots.normalize("NFD").replace(ACCENTS, "").trim();
  if (!cherche) return texte;
  const motif = cherche.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  let sortie = "", fin = 0;
  for (const m of Array.from(sans.join("").matchAll(new RegExp(`(?<![\\p{L}\\p{N}])${motif}(?![\\p{L}\\p{N}])`, "giu")))) {
    sortie += d.slice(fin, positions[m.index!]) + par;
    fin = positions[m.index! + m[0].length] ?? d.length;
  }
  return (sortie + d.slice(fin)).normalize("NFC");
}

export interface Destinataire { nom: string | null; plusieurs: boolean; quoi: string | null }

/** À qui écrire : `nom` n'est rempli que pour un ou des prénoms. `quoi` est rendu sans aucun nom de « qui ». */
export function destinataire(qui: string | null, quoi: string | null, langue: Language): Destinataire {
  const dit = uneLigne(qui ?? "");
  const parts = dit.split(SEPARATEURS).filter(Boolean);
  const estNom = parts.length > 0 && Array.from(dit).length <= NOM_MAX
    && parts.every((p) => NOM.test(p) && !p.split(" ").some(commun));
  let activite = quoi ? uneLigne(quoi) : null;
  if (activite) {
    const par = estNom ? PRENOM : langue === "en" ? "you" : "toi";
    const mots = dit.split(/[\s,&+]+/).filter((m) => /^\p{Lu}.*\p{L}/u.test(m) && !commun(m));
    for (const m of [dit, ...parts, ...mots].sort((a, b) => b.length - a.length)) activite = masquer(activite, m, par);
    // « Léa et Milan » : un seul jeton pour tous.
    if (estNom) activite = activite.replace(/\[PRENOM\](?:\s*(?:,|&|\+|et|and)\s*\[PRENOM\])+/g, PRENOM);
  }
  return { nom: estNom ? dit : null, plusieurs: estNom && parts.length > 1, quoi: activite };
}

/** Le message avec le nom à la place du jeton, ou null si le jeton manque, se répète, est abîmé, ou si c'est trop long. */
export function poserPrenom(message: string, nom: string | null): string | null {
  const morceaux = message.split(PRENOM);
  if (morceaux.length !== (nom ? 2 : 1) || morceaux.some((m) => /[[\]]|pr[ée]nom/i.test(m.normalize("NFC")))) return null;
  const complet = morceaux.join(nom ?? "");
  return complet.length <= MESSAGE_MAX ? complet : null;
}

// ─── Le foyer ────────────────────────────────────────────────────────────────────────────

const numero = (i: number) => `Personne ${i + 1}`;

/** Les prénoms d'un texte deviennent des numéros. Un élément fait du seul prénom reste : c'est un aliment (« Clémentine »). */
export function sansPrenoms(texte: string, membres: MembrePrompt[], o = { exact: true }): string {
  return texte.split(/([,;\n])/).map((morceau) => membres.reduce((t, m, i) =>
    (t.trim().toLowerCase() === m.prenom.trim().toLowerCase() ? t : remplacer(t, m.prenom, numero(i), o)), morceau)).join("");
}

/**
 * Le foyer sans prénom. Régime et exclusions : seulement le prénom tel qu'il est écrit, pour ne jamais
 * perdre « clémentine » dans le foyer d'une Clémentine.
 */
export function membresAnonymes(membres: MembrePrompt[]): MembrePrompt[] {
  const large = { exact: false };
  return membres.map((m, i) => ({
    ...m, prenom: numero(i), regime: sansPrenoms(m.regime, membres), exclusions: sansPrenoms(m.exclusions, membres),
    aime: sansPrenoms(m.aime, membres, large), aimePas: sansPrenoms(m.aimePas, membres, large),
  }));
}
