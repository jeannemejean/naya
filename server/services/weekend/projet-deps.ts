// Branchement en base de « ce projet se fait le week-end » (projet.ts reste testable).
import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { projects, recurringRituals, tasks } from "@shared/schema";
import { db, type DbExecutor } from "../../db";
import { depsPause } from "../projets/pause-deps";
import { projetCuisine, weekendsActifsPour } from "./interrupteur";
import type { DepsProjetWeekend, OpsProjetWeekend } from "./projet";

const pasFaite = sql`${tasks.completed} is not true`;

const ops = (x: DbExecutor, verrou: boolean): OpsProjetWeekend => ({
  async projet(userId, id) {
    const q = x.select({ id: projects.id, seFaitLeWeekend: projects.seFaitLeWeekend, weekendMemoire: projects.weekendMemoire, projectStatus: projects.projectStatus, pause: projects.pause })
      .from(projects).where(and(eq(projects.id, id), eq(projects.userId, userId)));
    return (await (verrou ? q.for("update") : q))[0];
  },
  tachesOuvertes: (userId, projectId) => x.select({ id: tasks.id, title: tasks.title, source: tasks.source, contentId: tasks.contentId, taskType: tasks.taskType, actionData: tasks.actionData })
    .from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.projectId, projectId), pasFaite, isNull(tasks.archivedAt))),
  rituelsActifs: (userId, projectId) => x.select({ id: recurringRituals.id, title: recurringRituals.title, days: recurringRituals.days, startTime: recurringRituals.startTime })
    .from(recurringRituals).where(and(eq(recurringRituals.userId, userId), eq(recurringRituals.projectId, projectId), eq(recurringRituals.active, true))),
  ecrire: (userId, id, patch) => x.update(projects).set({ ...patch, updatedAt: new Date() }).where(and(eq(projects.id, id), eq(projects.userId, userId))),
  ranger: async (userId, ids, le) => {
    if (ids.length) await x.update(tasks).set({ archivedAt: le }).where(and(eq(tasks.userId, userId), inArray(tasks.id, ids), pasFaite, isNull(tasks.archivedAt)));
  },
  marquer: async (userId, ids, le) => {
    if (ids.length) await x.update(tasks).set({ archivedAt: le }).where(and(eq(tasks.userId, userId), inArray(tasks.id, ids), pasFaite, isNotNull(tasks.archivedAt)));
  },
  arreterRituels: async (userId, ids) => {
    if (ids.length) await x.update(recurringRituals).set({ active: false }).where(and(eq(recurringRituals.userId, userId), inArray(recurringRituals.id, ids)));
  },
  rangees: async (userId, ids, le) => (ids.length ? x.select({ id: tasks.id, scheduledDate: tasks.scheduledDate, ritualId: tasks.ritualId })
    .from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.id, ids), eq(tasks.archivedAt, le), pasFaite)) : []),
  joursDesRituels: async (userId, rituels) => (rituels.length ? (await x.select({ ritualId: tasks.ritualId, jour: tasks.scheduledDate })
    .from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.ritualId, rituels), isNotNull(tasks.scheduledDate)))) as { ritualId: number; jour: string }[] : []),
  remettre: (userId, id, patch) => x.update(tasks).set(patch).where(and(eq(tasks.id, id), eq(tasks.userId, userId), pasFaite)),
  relancerRituels: async (userId, ids) => {
    if (ids.length) await x.update(recurringRituals).set({ active: true }).where(and(eq(recurringRituals.userId, userId), inArray(recurringRituals.id, ids)));
  },
});

export const depsProjetWeekend: DepsProjetWeekend = {
  ...ops(db, false),
  transaction: (faire) => db.transaction((tx) => faire(ops(tx, true))),
  joursTravailles: depsPause.joursTravailles,
  replacer: depsPause.replacer,
  projetCuisine: (userId) => (weekendsActifsPour(userId) ? projetCuisine(userId) : null),
  maintenant: () => new Date(),
};
