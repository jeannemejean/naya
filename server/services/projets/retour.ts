// Le jour où revient une tâche rangée avec son projet (pause, ou projet passé au week-end). PUR.
import { ecart, jourPlus } from "@shared/strategie/jours";
import type { JourISO } from "@shared/strategie/types";

/** Un jour passé avance de la durée du rangement, au plus tôt aujourd'hui, sur un jour travaillé. */
function jourDeRetour(jour: JourISO, o: { depuis: JourISO; aujourdhui: JourISO; ouvre: (j: JourISO) => boolean }): JourISO {
  let r = jourPlus(jour, Math.max(0, ecart(o.depuis, o.aujourdhui)));
  if (r < o.aujourdhui) r = o.aujourdhui; // déjà en retard avant le rangement
  for (let i = 0; i < 14 && !o.ouvre(r); i++) r = jourPlus(r, 1);
  return r;
}

/** Un jour où un créneau régulier a déjà une occurrence, quel que soit son état. */
export interface JourPris { ritualId: number; jour: JourISO }

/**
 * Le nouveau jour de chaque tâche dont le jour est passé, par id ; les autres gardent le leur. La base
 * n'accepte qu'une occurrence d'un créneau par jour (tasks_ritual_date_uq) : la suivante va plus loin.
 */
export function joursDeRetour(
  taches: { id: number; scheduledDate: string | null; ritualId: number | null }[], pris: JourPris[],
  o: { depuis: JourISO; aujourdhui: JourISO; ouvre: (j: JourISO) => boolean },
): Map<number, JourISO> {
  const cle = (rituel: number, jour: string) => `${rituel}|${jour}`;
  const occupes = new Set(pris.map((x) => cle(x.ritualId, x.jour))), jours = new Map<number, JourISO>();
  for (const t of taches) {
    if (t.scheduledDate == null || t.scheduledDate >= o.aujourdhui) continue;
    let jour = jourDeRetour(t.scheduledDate, o);
    if (t.ritualId != null) {
      while (occupes.has(cle(t.ritualId, jour))) jour = jourDeRetour(jourPlus(jour, 1), { ...o, depuis: o.aujourdhui });
      occupes.add(cle(t.ritualId, jour));
    }
    jours.set(t.id, jour);
  }
  return jours;
}
