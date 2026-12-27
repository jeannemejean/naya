// PUR. Ce que la fenêtre « Modifier » envoie, et la phrase qui dit son effet avant de l'appliquer.
import type { TFunction } from "i18next";
import { jourPlus } from "@shared/strategie/jours";
import type { JourISO } from "@shared/strategie/types";
import type { ApercuModification, StrategieVue } from "@shared/strategie/vue";
import { dureeSemaine, jourLong } from "@/lib/strategies-textes";

export type CorpsModification = { echeance?: JourISO; heures?: number };
/** Seulement ce qui a changé ; null : rien. */
export function corpsModification(st: Pick<StrategieVue, "echeance" | "heuresSemaine">, o: { echeance: string; heures: number | null }): CorpsModification | null {
  const c: CorpsModification = {
    ...(o.echeance && o.echeance !== st.echeance ? { echeance: o.echeance } : {}), ...(o.heures !== null && o.heures !== st.heuresSemaine ? { heures: o.heures } : {}),
  };
  return Object.keys(c).length ? c : null;
}

/** « 11 tâches décalées, 3 ajoutées, aucune retirée. », le point d'arrêt, puis le temps que ça prend. */
export function effetEnPhrases(t: TFunction, langue: string, aujourdhui: JourISO, a: ApercuModification, heures: number | null): string[] {
  const jour = (j: JourISO) => jourLong(langue, aujourdhui, j), C = "strategies.modifier.effet";
  return [
    a.decalees + a.ajoutees + a.retirees === 0 ? t(`${C}.rien`)
      : `${t(`${C}.decalees`, { count: a.decalees })}, ${t(`${C}.ajoutees`, { count: a.ajoutees })}, ${t(`${C}.retirees`, { count: a.retirees })}.`,
    ...(a.arret ? [t(`${C}.arret`, { avant: jour(a.arret.avant), apres: jour(a.arret.apres) })] : []),
    ...(a.minutes === null ? [] : [t(a.depasse ? `${C}.depasse` : "strategies.poser.plan.temps", { duree: dureeSemaine(langue, a.minutes), n: heures })]),
  ];
}

const DEUX_SEMAINES = 14;
/** Le point d'arrêt deux semaines plus tard ; null quand la fin arrive avant : il n'y a plus qu'à conclure. */
export function prolonger(st: Pick<StrategieVue, "arret" | "echeance">, aujourdhui: JourISO): { date: JourISO; seuil: number } | null {
  if (!st.arret) return null;
  const date = jourPlus(st.arret.date > aujourdhui ? st.arret.date : aujourdhui, DEUX_SEMAINES);
  return date <= st.echeance ? { date, seuil: st.arret.seuil } : null;
}
