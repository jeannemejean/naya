/**
 * Chantier B : quels posts de l'entreprise méritent un relais de la personne (PUR). Au fil de
 * l'eau : un post passe s'il atteint le seuil et que la semaine n'a pas déjà ses 2 relais.
 */
export const RELAIS_PAR_SEMAINE = 2;
export const SEUIL = 6;
export const ARCHIVE_JOURS_OUVRES = 5;

export type Candidat = {
  contentId: number; instagramId: number | null; linkedinUrn: string | null; publieLe: string;
  forme: string | null; scoreIa: number; raison: string | null; procheVague: boolean;
  interactionsIg: number | null; medianeIg: number | null;
};

const JOUR = 86400000;
const plus = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);

export function scoreFinal(c: Candidat): number {
  let s = Math.max(0, Math.min(10, c.scoreIa));
  if (c.forme === "regard") s += 1;
  if (c.procheVague) s += 1;
  if (c.interactionsIg != null && c.medianeIg != null && c.interactionsIg >= c.medianeIg) s += 1;
  return Math.min(10, s);
}

export function choisirRelais(candidats: Candidat[], dejaCetteSemaine: number): Candidat[] {
  const places = Math.max(0, RELAIS_PAR_SEMAINE - dejaCetteSemaine);
  return candidats
    .filter((c) => (c.linkedinUrn || c.instagramId != null) && scoreFinal(c) >= SEUIL)
    .sort((a, b) => scoreFinal(b) - scoreFinal(a) || a.publieLe.localeCompare(b.publieLe))
    .slice(0, places);
}

/** Le n-ième jour ouvré après `iso` (exclu). */
function jourOuvreApres(iso: string, n: number, ouvre: (iso: string) => boolean): string {
  let d = iso, k = 0;
  for (let i = 0; i < 60 && k < n; i++) { d = plus(d, 1); if (ouvre(d)) k++; }
  return d;
}

/** La question arrive le 2e jour ouvré après la publication (lundi → mercredi). */
export function jourDeLaQuestion(publieLe: string, ouvre: (iso: string) => boolean): string {
  return jourOuvreApres(publieLe, 2, ouvre);
}

/** Plus de 5 jours ouvrés après la publication : le relais n'a plus de sens. */
export function aArchiver(publieLe: string, aujourdhui: string, ouvre: (iso: string) => boolean): boolean {
  return aujourdhui > jourOuvreApres(publieLe, ARCHIVE_JOURS_OUVRES, ouvre);
}
