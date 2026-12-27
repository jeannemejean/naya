// Dates AAAA-MM-JJ, sans fuseau : un jour est un jour.
import type { JourISO } from "./types";

const JOUR = 86_400_000;
const ms = (j: JourISO) => Date.parse(`${j}T00:00:00Z`);

export const jourPlus = (j: JourISO, n: number): JourISO => new Date(ms(j) + n * JOUR).toISOString().slice(0, 10);
/** Nombre de jours de `a` à `b` (négatif si b est avant). */
export const ecart = (a: JourISO, b: JourISO): number => Math.round((ms(b) - ms(a)) / JOUR);
/** 1 lundi … 7 dimanche. */
export const jourSemaine = (j: JourISO): number => new Date(ms(j)).getUTCDay() || 7;
export const lundiDe = (j: JourISO): JourISO => jourPlus(j, 1 - jourSemaine(j));
