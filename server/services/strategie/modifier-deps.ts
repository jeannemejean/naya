// Branchement en base des modifications d'une stratégie (modifier.ts reste testable). Tout porte le userId.
import { and, asc, eq, inArray } from "drizzle-orm";
import { projectGoals, projectMilestones, projects, tasks } from "@shared/schema";
import { db } from "../../db";
import { placerFenetre } from "../fil/plan-placement";
import { depsPlacementPlan } from "../fil/plan-placement-deps";
import { joursOuvres } from "./adopter";
import type { DepsModifier } from "./modifier";
import { depsAnnuler } from "./poser-deps";
import { depsVue } from "./vue-deps";

export const depsModifier: DepsModifier = {
  ...depsAnnuler,
  etapes: (userId, goalId) => db.select({ id: projectMilestones.id, status: projectMilestones.status, targetDate: projectMilestones.targetDate, critique: projectMilestones.critique })
    .from(projectMilestones).where(and(eq(projectMilestones.userId, userId), eq(projectMilestones.goalId, goalId))).orderBy(asc(projectMilestones.id)),
  lirePlan: depsPlacementPlan.lirePlan,
  async objectif(userId, goalId) {
    const [g] = await db.select({ dueDate: projectGoals.dueDate }).from(projectGoals).innerJoin(projects, eq(projects.id, projectGoals.projectId))
      .where(and(eq(projectGoals.id, goalId), eq(projects.userId, userId)));
    return g ?? null;
  },
  taches: (userId, ids) => db.select({
    id: tasks.id, scheduledDate: tasks.scheduledDate, scheduledTime: tasks.scheduledTime, scheduledEndTime: tasks.scheduledEndTime, estimatedDuration: tasks.estimatedDuration,
  }).from(tasks).where(and(eq(tasks.userId, userId), inArray(tasks.id, ids))),
  ouvre: joursOuvres,
  vacances: depsVue.vacances,
  placer: (userId, planId, maintenant) => placerFenetre(userId, planId, maintenant),
};
