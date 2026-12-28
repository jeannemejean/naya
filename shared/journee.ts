/**
 * Ce qu'une journée laisse au travail, d'après son réglage dans le Planning (day_availability.day_type).
 * Une seule règle pour l'écran et pour tout ce qui pose des tâches : jusqu'au 28 déc. 2026, l'écran
 * hachurait l'après-midi d'une demi-journée, et presque rien d'autre ne le savait. PUR, en minutes.
 */
export type DemiJournee = "half-am" | "half-pm";
export interface Horaires { debut: number; fin: number; dejeunerDebut: number; dejeunerFin: number }
/** `fermee` : la moitié où elle ne travaille pas (null : journée complète). */
export interface Journee { debut: number; fin: number; fermee: { start: number; end: number } | null }

export const estDemiJournee = (type: unknown): type is DemiJournee => type === "half-am" || type === "half-pm";

const enMin = (h: unknown, defaut: number): number => {
  const m = typeof h === "string" ? /^(\d{1,2}):(\d{2})$/.exec(h) : null;
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? Number(m[1]) * 60 + Number(m[2]) : defaut;
};

/** Les horaires des préférences, avec les défauts de toute l'application. */
export function horairesDe(prefs: unknown): Horaires {
  const p = (prefs ?? {}) as Record<string, unknown>;
  return {
    debut: enMin(p.workDayStart, 9 * 60), fin: enMin(p.workDayEnd, 18 * 60),
    dejeunerDebut: enMin(p.lunchBreakStart, 12 * 60), dejeunerFin: enMin(p.lunchBreakEnd, 13 * 60),
  };
}

/** Le matin finit au déjeuner, l'après-midi commence après. */
export function journeeDe(type: string | null | undefined, h: Horaires): Journee {
  if (type === "half-am") {
    const fin = Math.max(h.debut, Math.min(h.fin, h.dejeunerDebut));
    return { debut: h.debut, fin, fermee: { start: fin, end: h.fin } };
  }
  if (type === "half-pm") {
    const debut = Math.min(h.fin, Math.max(h.debut, h.dejeunerFin));
    return { debut, fin: h.fin, fermee: { start: h.debut, end: debut } };
  }
  return { debut: h.debut, fin: h.fin, fermee: null };
}

/** Le temps de travail de la journée ; la pause n'en retire que ce qui tombe dedans. */
export function minutesTravaillees(type: string | null | undefined, h: Horaires, dejeuner: boolean): number {
  const j = journeeDe(type, h);
  const pause = dejeuner ? Math.max(0, Math.min(j.fin, h.dejeunerFin) - Math.max(j.debut, h.dejeunerDebut)) : 0;
  return Math.max(0, j.fin - j.debut - pause);
}

export const dansLaFenetre = (debut: number, duree: number, j: Pick<Journee, "debut" | "fin">): boolean =>
  debut >= j.debut && debut + duree <= j.fin;

/** Les demi-journées parmi ces réglages de jours. */
export function demiJourneesDe(jours: Array<{ date: string; dayType?: string | null; notes?: string | null }>): Map<string, DemiJournee> {
  return new Map(jours.flatMap((j) => (estDemiJournee(j.dayType) ? [[j.date, j.dayType] as [string, DemiJournee]] : [])));
}
