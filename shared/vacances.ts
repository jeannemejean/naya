/**
 * Les vacances : des journées « off » (table day_availability) qui portent la note NOTE_VACANCES, suivie
 * du réglage que le jour avait avant (« vacances|half-am »). Aucune table de plus. Un jour off posé à la
 * main, sans cette note, n'est pas des vacances : il garde son comportement à lui. PUR.
 */
export const NOTE_VACANCES = "vacances";
export const VACANCES_MAX_JOURS = 60;

export interface Vacances { debut: string; fin: string }
export interface JourDispo { date: string; dayType: string; notes?: string | null }
export type RefusVacances = "dates" | "ordre" | "passee" | "trop_long";

const JOUR = 86_400_000;
const plus = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * JOUR).toISOString().slice(0, 10);
const estDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && plus(v, 0) === v;

export const estJourDeVacances = (j: JourDispo) =>
  j.dayType === "off" && (j.notes === NOTE_VACANCES || !!j.notes?.startsWith(`${NOTE_VACANCES}|`));

export const joursVacancesDe = (jours: JourDispo[]): Set<string> => new Set(jours.filter(estJourDeVacances).map((j) => j.date));

/**
 * Un jour de salon se bloque comme des vacances (rien n'y est placé, ses tâches reviennent si elle n'y va plus) ;
 * sa note porte la fiche : « vacances|half-am|salon:12 ». Il ne s'affiche jamais comme des vacances.
 */
export const salonDuJour = (j: JourDispo): number | null => {
  const m = estJourDeVacances(j) ? /\|salon:(\d+)$/.exec(j.notes ?? "") : null;
  return m ? Number(m[1]) : null;
};

/** La journée une fois en vacances ; son réglage d'avant (demi-journée, déplacement…) est gardé dans la note. */
export const jourEnVacances = (date: string, avant?: JourDispo, salonId?: number): JourDispo =>
  avant && estJourDeVacances(avant) ? avant
    : { date, dayType: "off", notes: [NOTE_VACANCES, avant?.dayType ?? (salonId ? "" : null), salonId ? `salon:${salonId}` : null].filter((x) => x !== null).join("|") };

/** La journée une fois les vacances retirées : son réglage d'avant, ou null si elle n'en avait pas. */
export function jourRendu(j: JourDispo): JourDispo | null {
  const avant = j.notes?.split("|")[1];
  return avant ? { date: j.date, dayType: avant, notes: null } : null;
}

/**
 * Où va une tâche posée un jour de vacances : au retour ; ou au dernier jour travaillé avant le départ quand
 * son échéance tombe avant le retour (à partir de `plancher`, jamais dans le passé).
 */
export function jourHorsVacances(o: {
  date: string; echeance: string | null; plancher: string; estTravaille: (iso: string) => boolean; suivant: (iso: string) => string;
}): string {
  const retour = o.suivant(o.date);
  if (o.echeance && o.echeance < retour) {
    for (let d = plus(o.date, -1); d >= o.plancher; d = plus(d, -1)) if (o.estTravaille(d)) return d;
  }
  return retour;
}

/** Chaque jour de la période, bornes comprises. */
export function joursEntre(p: Vacances): string[] {
  const jours: string[] = [];
  for (let d = p.debut; d <= p.fin; d = plus(d, 1)) jours.push(d);
  return jours;
}

/** Les périodes de vacances : les jours de vacances qui se suivent. */
export function periodesVacances(jours: JourDispo[]): Vacances[] {
  const res: Vacances[] = [];
  for (const d of Array.from(new Set(jours.filter(estJourDeVacances).map((j) => j.date))).sort()) {
    const derniere = res.at(-1);
    if (derniere && plus(derniere.fin, 1) === d) derniere.fin = d;
    else res.push({ debut: d, fin: d });
  }
  return res;
}

export const vacancesEnCours = (periodes: Vacances[], jour: string): Vacances | null =>
  periodes.find((p) => p.debut <= jour && jour <= p.fin) ?? null;

const JOURS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];
/** Un jour de la semaine que tu travailles (`workDays` : « mon,tue,… », lundi à vendredi par défaut). */
export const estJourOuvre = (jour: string, workDays?: string | null): boolean =>
  (workDays || "mon,tue,wed,thu,fri").split(",").some((j) => j.trim().toLowerCase().slice(0, 3) === JOURS[new Date(`${jour}T12:00:00Z`).getUTCDay()]);

/** Le premier jour travaillé à partir de `jour`, hors vacances. */
export function premierJourTravaille(jour: string, workDays: string | null | undefined, periodes: Vacances[]): string {
  let d = jour;
  for (let i = 0; i < 400 && (vacancesEnCours(periodes, d) || !estJourOuvre(d, workDays)); i++) d = plus(d, 1);
  return d;
}

/** Le jour où le travail reprend après `p` ; `periodes` : les autres vacances, qui peuvent suivre après un week-end. */
export const jourDeRetour = (p: Vacances, workDays?: string | null, periodes: Vacances[] = []): string =>
  premierJourTravaille(plus(p.fin, 1), workDays, periodes);

/** Une période demandée : lisible, dans l'ordre, pas finie, 60 jours au plus. Déjà commencée : elle part d'aujourd'hui. */
export function controlerVacances(p: unknown, o: { aujourdhui: string }): { ok: true; periode: Vacances } | { ok: false; raison: RefusVacances } {
  const { debut, fin } = (p ?? {}) as Record<string, unknown>;
  if (!estDate(debut) || !estDate(fin)) return { ok: false, raison: "dates" };
  if (fin < debut) return { ok: false, raison: "ordre" };
  if (fin < o.aujourdhui) return { ok: false, raison: "passee" };
  const periode = { debut: debut < o.aujourdhui ? o.aujourdhui : debut, fin };
  if (Date.parse(fin) - Date.parse(periode.debut) >= VACANCES_MAX_JOURS * JOUR) return { ok: false, raison: "trop_long" };
  return { ok: true, periode };
}

/** « du 26 décembre 2026 au 3 janvier 2027 », « du 8 février au 12 février », « le 1er février ». */
export function phraseVacances(p: Vacances, langue: "fr" | "en"): string {
  const annee = p.debut.slice(0, 4) !== p.fin.slice(0, 4);
  const dire = (iso: string) => new Date(`${iso}T12:00:00Z`)
    .toLocaleDateString(langue === "en" ? "en-GB" : "fr-FR", { day: "numeric", month: "long", ...(annee ? { year: "numeric" } : {}), timeZone: "UTC" })
    .replace(/^1 /, langue === "en" ? "1 " : "1er ");
  if (p.debut === p.fin) return langue === "en" ? `on ${dire(p.debut)}` : `le ${dire(p.debut)}`;
  return langue === "en" ? `from ${dire(p.debut)} to ${dire(p.fin)}` : `du ${dire(p.debut)} au ${dire(p.fin)}`;
}
