// Les textes étrangers avant la base (PUR). PostgreSQL refuse dans un `jsonb` le caractère nul et la
// moitié d'un emoji : un seul titre abîmé ferait échouer toute l'édition, trois fois de suite.

/** Coupe sans laisser la moitié d'un emoji. */
export const couper = (t: string, max: number): string => t.slice(0, max).replace(/[\ud800-\udbff]$/, "");

export const sansCasse = (t: string): string => t.replace(/\u0000/g, "").replace(/\p{Surrogate}/gu, "");

/** La même valeur, chaque texte rendu acceptable pour la base. */
export function sain<T>(v: T): T {
  return JSON.parse(JSON.stringify(v), (_cle, x) => (typeof x === "string" ? sansCasse(x) : x));
}
