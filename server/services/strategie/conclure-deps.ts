// Branchement en base de la conclusion (conclure.ts reste testable). Tout porte le userId.
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { plansObjectif, projectGoals, projectMilestones, projects, tasks } from "@shared/schema";
import { db } from "../../db";
import type { DepsConclure } from "./conclure";
import { conclure } from "./depot";
import { depsAnnuler } from "./poser-deps";
import { vueStrategie } from "./vue";

export const depsConclure: DepsConclure = {
  ...depsAnnuler,
  conclure,
  vue: (userId, projectId, maintenant) => vueStrategie(userId, projectId, maintenant, undefined, { leger: true }),
  async objectif(userId, goalId) {
    const [g] = await db.select({ status: projectGoals.status }).from(projectGoals).innerJoin(projects, eq(projects.id, projectGoals.projectId))
      .where(and(eq(projectGoals.id, goalId), eq(projects.userId, userId)));
    return g ?? null;
  },
  tachesOuvertes: (userId, goalId) => db.select({ id: tasks.id, milestoneId: tasks.milestoneId, source: tasks.source, actionData: tasks.actionData }).from(tasks).where(and(
    eq(tasks.userId, userId), sql`${tasks.completed} is not true`, isNull(tasks.archivedAt),
    or(eq(tasks.goalId, goalId), inArray(tasks.milestoneId, db.select({ id: projectMilestones.id }).from(projectMilestones).where(eq(projectMilestones.goalId, goalId)))),
  )),
  async campagnesDuPlan(userId, planId) {
    const [p] = await db.select({ couche: plansObjectif.couche }).from(plansObjectif).where(and(eq(plansObjectif.id, planId), eq(plansObjectif.userId, userId)));
    const ids = ((p?.couche as { campagnes?: { prospectionCampaignId: number | null }[] } | null)?.campagnes ?? []).flatMap((c) => (c.prospectionCampaignId ? [c.prospectionCampaignId] : []));
    return ids.length ? depsAnnuler.campagnes(userId, [...new Set(ids)]) : [];
  },
};
