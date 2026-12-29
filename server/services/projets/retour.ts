// Le jour où revient une tâche rangée avec son projet (pause, ou projet passé au week-end). PUR.
import { ecart, jourPlus } from "@shared/strategie/jours";
import type { JourISO } from "@shared/strategie/types";

/** Un jour passé avance de la durée du rangement, au plus tôt aujourd'hui, sur un jour travaillé. */
export function jourDeRetour(jour: JourISO, o: { depuis: JourISO; aujourdhui: JourISO; ouvre: (j: JourISO) => boolean }): JourISO {
  let r = jourPlus(jour, Math.max(0, ecart(o.depuis, o.aujourdhui)));
  if (r < o.aujourdhui) r = o.aujourdhui; // déjà en retard avant le rangement
  for (let i = 0; i < 14 && !o.ouvre(r); i++) r = jourPlus(r, 1);
  return r;
}
