// Les Reels de L'édito : quand ils partent, quand Claude repasse, quand relire Metricool (PUR, heure de Paris).
import { plusJours } from "@shared/atelier";
import { localWallClock, parisTodayString, parisWallClockToInstant } from "../../../utils/timezone";

const MIN = 60_000;
const DEPARTS_DU_JOUR = ["17:00", "19:00", "21:00"];
const DEPARTS_SUIVANTS = ["12:00", "17:00", "19:00", "21:00"];
const AVANCE_MS = 30 * MIN;
const ECART_MS = 45 * MIN;
/** La tâche programmée de Claude : un montage, puis deux passages pour les changements demandés. */
export const PASSAGES_MONTAGE = ["07:15", "09:15", "11:15"];
const RELECTURES_MIN = [10, 60, 6 * 60, 24 * 60, 48 * 60];

/** 1 = lundi, 7 = dimanche. */
export function jourSemaine(d: Date): number {
  const i = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"].indexOf(localWallClock("Europe/Paris", d).dayAbbr.toLowerCase().slice(0, 3));
  return i === 0 ? 7 : i;
}
export const minuteParis = (d: Date): number => localWallClock("Europe/Paris", d).minuteOfDay;

/** Encore le temps de l'envoyer à Metricool. */
export const assezLoin = (x: Date | null | undefined, maintenant: Date): x is Date => !!x && x.getTime() - maintenant.getTime() > 5 * MIN;
export const heureLibre = (quand: Date, occupees: Date[]): boolean => occupees.every((o) => Math.abs(o.getTime() - quand.getTime()) >= ECART_MS);

/** La première heure de départ sans autre publication autour. */
export function premiereHeure(maintenant: Date, occupees: Date[]): Date {
  const jour = parisTodayString(maintenant);
  for (let n = 0; n < 60; n++) {
    for (const h of n ? DEPARTS_SUIVANTS : DEPARTS_DU_JOUR) {
      const quand = parisWallClockToInstant(plusJours(jour, n), h);
      if (quand.getTime() - maintenant.getTime() >= AVANCE_MS && heureLibre(quand, occupees)) return quand;
    }
  }
  return parisWallClockToInstant(plusJours(jour, 60), DEPARTS_SUIVANTS[0]);
}

/** Le prochain passage de Claude, un jour réglé. */
export function prochainPassage(maintenant: Date, jours: number[]): Date {
  const jour = parisTodayString(maintenant);
  for (let n = 0; n <= 7; n++) {
    for (const h of PASSAGES_MONTAGE) {
      const quand = parisWallClockToInstant(plusJours(jour, n), h);
      if (quand > maintenant && (!jours.length || jours.includes(jourSemaine(quand)))) return quand;
    }
  }
  return parisWallClockToInstant(plusJours(jour, 1), PASSAGES_MONTAGE[0]);
}

/** Après l'heure prévue : 10 minutes, une heure, puis de loin en loin pendant deux jours. */
export function aRelire(prevu: Date, relu: Date | null, maintenant: Date): boolean {
  const passees = RELECTURES_MIN.map((m) => prevu.getTime() + m * MIN).filter((t) => t <= maintenant.getTime());
  return passees.length > 0 && (relu?.getTime() ?? 0) < passees[passees.length - 1];
}
