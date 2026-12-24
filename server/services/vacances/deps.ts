// Les vacances : le câblage en base.
import { and, count, eq, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { periodesVacances, premierJourTravaille } from "@shared/vacances";
import { content, dayAvailability, tasks } from "@shared/schema";
import { db } from "../../db";
import { storage } from "../../storage";
import { parisDayBoundsUTC } from "../../utils/timezone";
import { jourDuPost } from "../campagne/production";
import { reposerRepetitions } from "../fil/plan-placement";
import { passageUnique } from "../passage-unique";
import { aujourdhuiParis } from "../repack-from";
import type { DepsVacances, TacheVacances } from "./index";

export const depsVacances: DepsVacances = {
  aujourdhui: (maintenant) => aujourdhuiParis(maintenant),
  jours: (userId, debut, fin) => storage.getDayAvailabilityRange(userId, debut, fin),
  async ecrireJours(userId, poser, vider) {
    const siens = (dates: string[]) => and(eq(dayAvailability.userId, userId), inArray(dayAvailability.date, dates));
    // Une écriture par réglage, pas par jour : presque tous les jours d'une période ont le même.
    const lots = new Map<string, { reglage: { dayType: string; notes: string | null }; dates: string[] }>();
    for (const { date, dayType, notes = null } of poser) {
      const cle = `${dayType}|${notes}`;
      lots.set(cle, { reglage: { dayType, notes }, dates: [...(lots.get(cle)?.dates ?? []), date] });
    }
    await db.transaction(async (tx) => {
      if (vider.length) await tx.delete(dayAvailability).where(siens(vider));
      for (const { reglage, dates } of Array.from(lots.values())) {
        const deja = new Set((await tx.update(dayAvailability).set(reglage).where(siens(dates)).returning({ date: dayAvailability.date })).map((l) => l.date));
        const neufs = dates.filter((date) => !deja.has(date));
        if (neufs.length) await tx.insert(dayAvailability).values(neufs.map((date) => ({ userId, date, ...reglage })));
      }
    });
  },
  async premierJourTravaille(userId, jour) {
    const [prefs, l] = await Promise.all([storage.getUserPreferences(userId), storage.getDayAvailabilityRange(userId, jour, "9999-12-31")]);
    return premierJourTravaille(jour, prefs?.workDays, periodesVacances(l));
  },
  taches: async (userId, debut, fin) => (await storage.getTasksInRange(userId, debut, fin)) as TacheVacances[],
  marquees: async (userId) =>
    (await db.select().from(tasks).where(and(eq(tasks.userId, userId), sql`${tasks.actionData} ? 'vacances'`))) as TacheVacances[],
  modifier: (userId, id, patch) => db.update(tasks).set(patch as any).where(and(eq(tasks.id, id), eq(tasks.userId, userId))),
  retasser: (userId, depuis) => storage.fixOverlappingTasks(userId, depuis),
  reposerRepetitions: (userId, p, maintenant) => reposerRepetitions(userId, p, maintenant),
  async joursDesPosts(userId, ids) {
    if (!ids.length) return new Map();
    const l = await db.select({ id: content.id, scheduledFor: content.scheduledFor }).from(content)
      .where(and(eq(content.userId, userId), inArray(content.id, ids), isNotNull(content.scheduledFor)));
    return new Map(l.map((c) => [c.id, jourDuPost(c.scheduledFor!)]));
  },
  async posts(userId, debut, fin) {
    const [l] = await db.select({ n: count() }).from(content).where(and(
      eq(content.userId, userId), isNull(content.publishedAt), eq(content.contentStatus, "ready"),
      gte(content.scheduledFor, parisDayBoundsUTC(debut).start), lt(content.scheduledFor, parisDayBoundsUTC(fin).end),
    ));
    return Number(l?.n ?? 0);
  },
  // Le même verrou que la reprise des tâches : jamais les deux à la fois.
  seul: async (userId, fn) => {
    const r = await passageUnique(`reprise:${userId}`, null, fn);
    return r.etat === "fait" ? { valeur: r.valeur } : null;
  },
};
