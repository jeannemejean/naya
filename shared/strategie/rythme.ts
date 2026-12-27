// PUR. Les petits calculs d'une stratégie : rythme, point d'arrêt, barre, chiffre de la semaine.
import { ecart, jourPlus, jourSemaine, lundiDe } from "./jours";
import type { JourISO, Mesure } from "./types";

/** Combien il en faut par semaine pour tenir la date ; null si la date est passée. */
export function rythmeNecessaire(o: { valeur: number; cible: number; aujourdhui: JourISO; echeance: JourISO }): number | null {
  const jours = ecart(o.aujourdhui, o.echeance);
  if (jours <= 0) return null;
  return Math.max(0, ((o.cible - o.valeur) * 7) / jours);
}

/** Le point d'arrêt proposé : à mi-chemin, jamais avant quatre semaines, jamais après la fin. */
export function arretPropose(poseeLe: JourISO, echeance: JourISO): JourISO {
  const duree = Math.max(0, ecart(poseeLe, echeance));
  return jourPlus(poseeLe, Math.min(duree, Math.max(28, Math.floor(duree / 2))));
}

/** Au point d'arrêt, à mi-parcours : un tiers du chemin, en entiers, jamais plus que le but. */
export const seuilPropose = (depart: number, cible: number): number => Math.min(cible, Math.ceil(depart + (cible - depart) / 3));

/** Les clients, rendez-vous et réponses sont déjà comptés depuis la pose : leur barre part de zéro. */
export function departDeBarre(mesure: Mesure | null, depart: number | null): number {
  return mesure === "main" || mesure?.startsWith("abonnes:") ? depart ?? 0 : 0;
}

/** La part du chemin faite, entre 0 et 1, sans jamais inventer. */
export function partDeBarre(depart: number, valeur: number | null, cible: number | null): number {
  if (valeur === null || cible === null) return 0;
  if (valeur >= cible) return 1;
  if (cible <= depart) return 0;
  return Math.min(1, Math.max(0, (valeur - depart) / (cible - depart)));
}

/** Le chiffre donné à la main se demande dès le vendredi, s'il n'a pas été donné depuis le lundi. */
export function chiffreAttendu(releves: { jour: JourISO }[], aujourdhui: JourISO): boolean {
  if (jourSemaine(aujourdhui) < 5) return false;
  const lundi = lundiDe(aujourdhui);
  return !releves.some((r) => r.jour >= lundi && r.jour <= aujourdhui);
}
