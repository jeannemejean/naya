// Branchement en base du placement glissant du plan à rebours (plan-placement.ts reste testable).
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { plansObjectif, projectGoals, projectMilestones, tasks, type PlanObjectif } from "@shared/schema";
import { creerTache, type Refus } from "../taches/ecrire-tache";
import { aujourdhuiParis } from "../repack-from";
import type { Task } from "@shared/schema";
import { etapeEnCours } from "./plan-placement";

export interface DepsPlacementPlan {
  lirePlan: (userId: string, planId: number) => Promise<PlanObjectif | undefined>;
  plansValides: (userId: string) => Promise<number[]>;
  etapeActive: (userId: string, goalId: number) => Promise<{ id: number } | undefined>;
  projetDe: (userId: string, goalId: number) => Promise<number | null>;
  clesPlacees: (userId: string, planId: number) => Promise<Set<string>>;
  creer: (userId: string, donnees: Record<string, unknown>) => Promise<{ ok: true; tache: Task } | Refus>;
  majPlacement: (planId: number, m: { placeJusqua: string; phasePlacee: number; phaseDepuis: string }) => Promise<void>;
  aujourdhui: (maintenant: Date) => string;
}

export const depsPlacementPlan: DepsPlacementPlan = {
  async lirePlan(userId, planId) {
    const [l] = await db.select().from(plansObjectif).where(and(eq(plansObjectif.id, planId), eq(plansObjectif.userId, userId)));
    return l;
  },
  async plansValides(userId) {
    const l = await db.select({ id: plansObjectif.id }).from(plansObjectif)
      .where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.statut, "valide")));
    return l.map((x) => x.id);
  },
  async etapeActive(userId, goalId) {
    const l = await db.select({ id: projectMilestones.id, status: projectMilestones.status, order: projectMilestones.order }).from(projectMilestones)
      .where(and(eq(projectMilestones.userId, userId), eq(projectMilestones.goalId, goalId)));
    return etapeEnCours(l);
  },
  async projetDe(_userId, goalId) {
    const [g] = await db.select({ projectId: projectGoals.projectId }).from(projectGoals).where(eq(projectGoals.id, goalId));
    return g?.projectId ?? null;
  },
  async clesPlacees(userId, planId) {
    const l = await db.select({ actionData: tasks.actionData }).from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.source, "plan_rebours")));
    return new Set(l.map((t) => t.actionData as any).filter((a) => a?.planId === planId && typeof a?.cle === "string").map((a) => a.cle));
  },
  creer: (userId, donnees) => creerTache(userId, donnees),
  async majPlacement(planId, m) {
    await db.update(plansObjectif).set(m).where(eq(plansObjectif.id, planId));
  },
  aujourdhui: (maintenant) => aujourdhuiParis(maintenant),
};
