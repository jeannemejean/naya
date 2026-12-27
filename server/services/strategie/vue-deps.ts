// Branchement en base de la page Stratégie (vue.ts reste testable). Toute lecture porte le userId.
import type { Couche } from "../cerveau/couche";
import { and, asc, count, desc, eq, gte, inArray, isNull, max, or } from "drizzle-orm";
import { content, leads, outreachMessages, plansObjectif, projectGoals, projectMilestones, projects, tasks } from "@shared/schema";
import type { JourISO } from "@shared/strategie/types";
import { db } from "../../db";
import { depsPlacementPlan } from "../fil/plan-placement-deps";
import { planPrepareDe } from "../fil/plan-placement";
import { friseDuPlan } from "../methodes/preparer";
import { aujourdhuiParis } from "../repack-from";
import { duProjet as strategiesDuProjet } from "./depot";
import { duProjet, minuit, principal, sourcesMesures } from "./mesures-deps";
import type { Jalon } from "./plan-lu";
import type { DepsVue, ProjetLu } from "./vue";

type LigneProjetLue = Pick<typeof projects.$inferSelect, "id" | "name" | "projectKind" | "isPrimary" | "projectStatus" | "pause">;
const colonnes = { id: projects.id, name: projects.name, projectKind: projects.projectKind, isPrimary: projects.isPrimary, projectStatus: projects.projectStatus, pause: projects.pause };
const projetLu = (p: LigneProjetLue): ProjetLu => ({ id: p.id, name: p.name, client: p.projectKind === "client", principal: !!p.isPrimary, enPause: p.projectStatus === "paused",
  enPauseDepuis: p.pause?.depuis?.slice(0, 10) ?? null, campagnesArretees: p.pause?.campagnes.length ?? 0 });

export async function projetsDuCompte(userId: string): Promise<ProjetLu[]> {
  const l = await db.select(colonnes).from(projects).where(eq(projects.userId, userId)).orderBy(asc(projects.id));
  return l.map(projetLu);
}

export const depsVue: DepsVue = {
  async projet(userId, projectId) {
    const [p] = await db.select(colonnes).from(projects).where(and(eq(projects.id, projectId), eq(projects.userId, userId)));
    return p ? projetLu(p) : null;
  },
  strategies: strategiesDuProjet,
  async objectifs(userId, projectId) {
    const [buts, ouvertes] = await Promise.all([
      db.select({ id: projectGoals.id, title: projectGoals.title, status: projectGoals.status, createdAt: projectGoals.createdAt }).from(projectGoals)
        .innerJoin(projects, eq(projects.id, projectGoals.projectId)).where(and(eq(projectGoals.projectId, projectId), eq(projects.userId, userId))).orderBy(asc(projectGoals.id)),
      db.select({ goalId: projectMilestones.goalId, n: count() }).from(projectMilestones)
        .where(and(eq(projectMilestones.userId, userId), eq(projectMilestones.projectId, projectId), inArray(projectMilestones.status, ["locked", "unlocked", "active"])))
        .groupBy(projectMilestones.goalId),
    ]);
    const n = new Map(ouvertes.map((o) => [o.goalId, Number(o.n)]));
    return buts.map((g) => ({ ...g, etapes: n.get(g.id) ?? 0 }));
  },
  async plan(userId, planId) {
    const ligne = await depsPlacementPlan.lirePlan(userId, planId);
    if (!ligne) return null;
    try {
      return { frise: friseDuPlan(planPrepareDe(ligne)), jalons: (ligne.jalons as Jalon[] | null) ?? [], suggeree: ligne.echeanceSuggeree ? String(ligne.echeanceSuggeree) : null,
        campagnes: (ligne.couche as Couche | null)?.campagnes?.length ?? 0 };
    } catch (e: any) {
      console.error(`[strategie] plan ${planId} illisible :`, e?.message ?? e);
      return null;
    }
  },
  etapes: (userId, goalId) => db.select({
    id: projectMilestones.id, title: projectMilestones.title, status: projectMilestones.status, order: projectMilestones.order, completedAt: projectMilestones.completedAt,
  }).from(projectMilestones).where(and(eq(projectMilestones.userId, userId), eq(projectMilestones.goalId, goalId))),
  placees: (userId, planId) => depsPlacementPlan.tachesPlacees(userId, planId),
  cocheesDuBut: (userId, goalId, depuis) => db.select({ actionData: tasks.actionData }).from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.completed, true), gte(tasks.completedAt, minuit(depuis)), or(
      eq(tasks.goalId, goalId), inArray(tasks.milestoneId, db.select({ id: projectMilestones.id }).from(projectMilestones).where(eq(projectMilestones.goalId, goalId)))))),
  async autresPlans(userId, projectId) {
    const l = await db.select({ id: projectGoals.id, titre: projectGoals.title }).from(plansObjectif).innerJoin(projectGoals, eq(projectGoals.id, plansObjectif.goalId))
      .where(and(eq(plansObjectif.userId, userId), eq(projectGoals.projectId, projectId), eq(plansObjectif.statut, "valide"), eq(projectGoals.status, "active")))
      .orderBy(desc(plansObjectif.id));
    return [...new Map(l.map((p) => [p.id, p])).values()];
  },
  async vacances(userId, depuis) {
    const { storage } = await import("../../storage");
    return storage.joursVacances(userId, depuis);
  },
  async dernierMouvement(userId, projectId) {
    const l = await Promise.all([
      db.select({ d: max(tasks.completedAt) }).from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.projectId, projectId), eq(tasks.completed, true))),
      db.select({ d: max(outreachMessages.sentAt) }).from(outreachMessages).innerJoin(leads, eq(leads.id, outreachMessages.leadId))
        .where(and(eq(outreachMessages.userId, userId), duProjet(projectId, await principal(userId, projectId)))),
      db.select({ d: max(content.publishedAt) }).from(content).where(and(eq(content.userId, userId), eq(content.projectId, projectId), isNull(content.supprimeLe))),
    ]);
    const derniers = l.map(([r]) => r?.d).filter((d): d is Date => !!d).sort((a, b) => b.getTime() - a.getTime());
    return derniers[0] ? aujourdhuiParis(derniers[0]) : null;
  },
  mesures: sourcesMesures,
};
