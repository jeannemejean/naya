// Une tâche cochée AVANT sa date prend le jour (et l'heure) où elle a été faite.
//
// Constaté le 14 déc. 2026 : le bilan de projet du 27 nov. avait coché des tâches repoussées
// au 14-18 déc., et la Communauté coche seule les « Répondre à … » prévues plus tard. Restées à
// leur date, elles s'affichaient barrées dans la semaine à venir (« pourquoi c'est coché ça »).
// Une tâche du passé ou du jour garde sa place : son créneau est de l'histoire.
// Un créneau régulier aussi : la base n'en accepte qu'un par jour (tasks_ritual_date_uq) et celui
// d'aujourd'hui existe souvent déjà ; sa date libérée, le passage du matin le recréerait.
import { sql, type SQL } from "drizzle-orm";
import { tasks } from "@shared/schema";

const fmt = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function parisMaintenant(now: Date): { jour: string; minutes: number } {
  const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(now);
  const [h, m] = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false })
    .format(now).split(":").map(Number);
  return { jour, minutes: (h % 24) * 60 + (m || 0) };
}

/** Version pure (tests, lecture) : où se range une tâche cochée maintenant. `null` = elle ne bouge pas. */
export function placeDuFait(
  t: { scheduledDate: string | null; estimatedDuration: number | null; ritualId?: number | null },
  now: Date,
): { scheduledDate: string; scheduledTime: string; scheduledEndTime: string } | null {
  const { jour, minutes } = parisMaintenant(now);
  if (!t.scheduledDate || t.scheduledDate <= jour || t.ritualId != null) return null;
  const debut = Math.max(0, minutes - (t.estimatedDuration && t.estimatedDuration > 0 ? t.estimatedDuration : 30));
  return { scheduledDate: jour, scheduledTime: fmt(debut), scheduledEndTime: fmt(minutes) };
}

/** Champs de date à poser dans le même UPDATE que `completed: true` (calculés par Postgres, ligne par ligne). */
export function champsJourFait(now: Date): { scheduledDate: SQL; scheduledTime: SQL; scheduledEndTime: SQL } {
  const { jour, minutes } = parisMaintenant(now);
  const enAvance = sql`(${tasks.scheduledDate} > ${jour}::text and ${tasks.ritualId} is null)`;
  const debut = sql`greatest(${minutes}::int - coalesce(nullif(${tasks.estimatedDuration}, 0), 30), 0)`;
  return {
    scheduledDate: sql`case when ${enAvance} then ${jour}::text else ${tasks.scheduledDate} end`,
    scheduledTime: sql`case when ${enAvance} then lpad((${debut} / 60)::text, 2, '0') || ':' || lpad((${debut} % 60)::text, 2, '0') else ${tasks.scheduledTime} end`,
    scheduledEndTime: sql`case when ${enAvance} then ${fmt(minutes)}::text else ${tasks.scheduledEndTime} end`,
  };
}

/** Tout ce qu'il faut pour cocher une tâche : `db.update(tasks).set(cochee())`. */
export function cochee(now: Date = new Date()) {
  return { completed: true, completedAt: now, ...champsJourFait(now) };
}

type Placee = { scheduledDate: string | null; scheduledTime?: string | null; scheduledEndTime?: string | null; estimatedDuration: number | null; ritualId?: number | null; actionData?: unknown };
const objet = (v: unknown): Record<string, any> => (v && typeof v === "object" && !Array.isArray(v) ? { ...(v as Record<string, any>) } : {});

/** Cocher en avance retient la place prévue (`actionData.avantCoche`), pour qu'une coche par erreur s'annule. */
export function memoireDeCoche(t: Placee, now: Date = new Date()): { actionData?: Record<string, unknown> } {
  const fait = placeDuFait(t, now);
  if (!fait) return {};
  return { actionData: { ...objet(t.actionData), avantCoche: { jour: t.scheduledDate, heure: t.scheduledTime ?? null, fin: t.scheduledEndTime ?? null, faite: fait.scheduledDate } } };
}

/** Décocher : la tâche retourne où elle était prévue, sauf si elle a été déplacée depuis ou si ce jour est passé. */
export function decochee(t: Placee, now: Date = new Date()) {
  const base = { completed: false, completedAt: null };
  const { avantCoche, ...reste } = objet(t.actionData);
  if (!avantCoche) return base;
  const actionData = Object.keys(reste).length > 0 ? reste : null;
  const revient = avantCoche.faite === t.scheduledDate && typeof avantCoche.jour === "string" && avantCoche.jour >= parisMaintenant(now).jour;
  return { ...base, actionData, ...(revient ? { scheduledDate: avantCoche.jour as string, scheduledTime: avantCoche.heure as string | null, scheduledEndTime: avantCoche.fin as string | null } : {}) };
}
