// Atelier v2, « Tes envies » : où en est un essai. PUR, partagé client / serveur.
const JOUR = 86400000;

/** Semaine en cours de l'essai (1 à `semaines`), ou 0 s'il n'a pas commencé. */
export function semaineDeLEssai(e: { lundiDebut: string | null; semaines: number }, jour: string): number {
  if (!e.lundiDebut || jour < e.lundiDebut) return 0;
  return Math.min(e.semaines, Math.floor((Date.parse(jour) - Date.parse(e.lundiDebut)) / (7 * JOUR)) + 1);
}

/** Un essai en cours dont une semaine commencée n'a pas eu son post (budget déjà plein) : à signaler. */
export function semaineSansPlace(e: { statut: string; lundiDebut: string | null; semaines: number }, postsPlaces: number, jour: string): boolean {
  return e.statut === "en_cours" && postsPlaces < semaineDeLEssai(e, jour);
}
