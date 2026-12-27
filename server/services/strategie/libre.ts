// PUR. Ce que les autres projets ont vraiment pris, semaine par semaine, sur les quatre semaines passées.
import { ecart, jourPlus, lundiDe } from "@shared/strategie/jours";
import type { JourISO } from "@shared/strategie/types";
import { MINUTES_TACHE } from "./temps";

export const SEMAINES_PASSEES = 4;
/** Une tâche faite : le jour où elle l'a été. */
export type TacheFaite = { jour: JourISO; projectId: number | null; minutes: number | null };

/** Aucune tâche faite en quatre semaines : on ne sait rien de son temps, aucune semaine. Celles de vacances ne comptent pas. */
export function occupeParSemaine(o: {
  taches: TacheFaite[]; projectId: number; aujourdhui: JourISO; minutesParJour: number; ouvre: (j: JourISO) => boolean; vacances: ReadonlySet<JourISO>;
}): { capacite: number; occupe: number }[] {
  const debut = jourPlus(lundiDe(o.aujourdhui), -7 * SEMAINES_PASSEES), rang = (j: JourISO) => Math.floor(ecart(debut, j) / 7);
  const passees = o.taches.filter((t) => rang(t.jour) >= 0 && rang(t.jour) < SEMAINES_PASSEES);
  if (!passees.length) return [];
  return Array.from({ length: SEMAINES_PASSEES }, (_, s) => {
    const jours = Array.from({ length: 7 }, (_, i) => jourPlus(debut, 7 * s + i)).filter((j) => o.ouvre(j) && !o.vacances.has(j));
    return {
      capacite: jours.length * o.minutesParJour,
      occupe: passees.filter((t) => rang(t.jour) === s && t.projectId !== o.projectId).reduce((n, t) => n + (t.minutes ?? MINUTES_TACHE), 0),
    };
  }).filter((s) => s.capacite > 0);
}
