// Branchement en base des signaux du plan à rebours (plan-evenements.ts reste testable).
import { and, eq, gte, inArray, isNull } from "drizzle-orm";
import { db } from "../../db";
import { outreachMessages, plansObjectif, projectMilestones, tasks, type InsertRepriseTache, type PlanObjectif, type Task } from "@shared/schema";
import { depsPlacementPlan } from "./plan-placement-deps";
import type { Refus } from "../taches/ecrire-tache";
import type { StatPostMc } from "../metricool/client";

export type EtatEtape = { id: number; title: string; status: string; order: number | null; completedAt: Date | null; activatedAt: Date | null };

export interface DepsEvenements {
  lirePlan: (userId: string, planId: number) => Promise<PlanObjectif | undefined>;
  projetDe: (userId: string, goalId: number) => Promise<number | null>;
  etapes: (userId: string, goalId: number) => Promise<EtatEtape[]>;
  /** Étapes qui portent encore une tâche critique ni faite ni archivée. */
  critiquesOuvertes: (userId: string, milestoneIds: number[]) => Promise<Set<number>>;
  reponsesPositives: (userId: string, projectId: number, depuis: Date) => Promise<{ id: number }[]>;
  confirmer: (milestoneId: number) => Promise<unknown>;
  noterEvenements: (planId: number, cles: string[]) => Promise<void>;
  journal: (lignes: InsertRepriseTache[]) => Promise<void>;
  /** Réels Instagram du projet sur 90 jours (Metricool) ; null : pas de relevé. */
  reels: (userId: string, projectId: number, maintenant: Date) => Promise<StatPostMc[] | null>;
  /** Le plus ancien plan valide du projet (un réel ne déclenche qu'une fois par projet). Absent : oui. */
  estPremierPlan?: (userId: string, planId: number, projectId: number) => Promise<boolean>;
  creer: (userId: string, donnees: Record<string, unknown>) => Promise<{ ok: true; tache: Task } | Refus>;
  aujourdhui: (maintenant: Date) => string;
  /** Tâches du plan déjà créées, par clé (`<étape>|etape`…). Absent : pas de fin de phase automatique. */
  etapesPlacees?: (userId: string, planId: number) => Promise<Map<string, { completed: boolean }>>;
}

export const depsEvenements: DepsEvenements = {
  lirePlan: depsPlacementPlan.lirePlan,
  projetDe: depsPlacementPlan.projetDe,
  creer: depsPlacementPlan.creer,
  etapesPlacees: async (userId, planId) => new Map([...(await depsPlacementPlan.tachesPlacees(userId, planId))].map(([c, t]) => [c, { completed: !!t.completed }])),
  aujourdhui: depsPlacementPlan.aujourdhui,
  async etapes(userId, goalId) {
    return db.select({
      id: projectMilestones.id, title: projectMilestones.title, status: projectMilestones.status, order: projectMilestones.order,
      completedAt: projectMilestones.completedAt, activatedAt: projectMilestones.activatedAt,
    }).from(projectMilestones).where(and(eq(projectMilestones.userId, userId), eq(projectMilestones.goalId, goalId)));
  },
  async critiquesOuvertes(userId, milestoneIds) {
    if (!milestoneIds.length) return new Set();
    const l = await db.select({ milestoneId: tasks.milestoneId }).from(tasks).where(and(
      eq(tasks.userId, userId), inArray(tasks.milestoneId, milestoneIds), eq(tasks.critique, true),
      eq(tasks.completed, false), isNull(tasks.archivedAt),
    ));
    return new Set(l.map((x) => x.milestoneId!).filter((x) => x != null));
  },
  async reponsesPositives(userId, projectId, depuis) {
    return db.select({ id: outreachMessages.id }).from(outreachMessages).where(and(
      eq(outreachMessages.userId, userId), eq(outreachMessages.projectId, projectId),
      eq(outreachMessages.reponseTonalite, "positive"), gte(outreachMessages.responseDate, depuis),
    ));
  },
  async confirmer(milestoneId) {
    const { confirmMilestone } = await import("../milestone-engine");
    return confirmMilestone(milestoneId);
  },
  async noterEvenements(planId, cles) {
    const [l] = await db.select({ evenements: plansObjectif.evenements }).from(plansObjectif).where(eq(plansObjectif.id, planId));
    const deja = (l?.evenements as string[] | undefined) ?? [];
    await db.update(plansObjectif).set({ evenements: [...new Set([...deja, ...cles])] }).where(eq(plansObjectif.id, planId));
  },
  async reels(userId, projectId, maintenant) {
    const { reelsDuProjet } = await import("../metricool/releve");
    return reelsDuProjet(userId, projectId, maintenant);
  },
  async estPremierPlan(userId, planId, projectId) {
    const { projectGoals } = await import("@shared/schema");
    const l = await db.select({ id: plansObjectif.id }).from(plansObjectif)
      .innerJoin(projectGoals, eq(projectGoals.id, plansObjectif.goalId))
      .where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.statut, "valide"), eq(projectGoals.projectId, projectId)));
    return Math.min(...l.map((x) => x.id)) === planId;
  },
  async journal(lignes) {
    const { storage } = await import("../../storage");
    await (storage as any).ajouterReprises(lignes);
  },
};
