// Branchements réels du plan à rebours (base, chaîne d'étapes, placement). Injectés : les tests
// de plan.ts les simulent sans base.
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { plansObjectif, type PlanObjectif } from "@shared/schema";
import { storage } from "../../storage";
import { createMilestoneChain } from "../milestone-engine";
import { preparerPlan, depsPreparer, type ObjectifAPlanifier, type PlanPrepare } from "../methodes/preparer";
import type { Couche } from "../cerveau/couche";

export interface DepsPlan {
  preparer: (o: ObjectifAPlanifier, maintenant: Date) => ReturnType<typeof preparerPlan>;
  creerChaine: typeof createMilestoneChain;
  majEtape: (id: number, champs: { targetDate: string; critique: boolean }) => Promise<unknown>;
  remplacerPlans: (userId: string, goalId: number) => Promise<void>;
  insererPlan: (ligne: {
    userId: string; goalId: number; plan: PlanPrepare; jalons: { phase: number; milestoneId: number }[];
  }) => Promise<{ id: number }>;
  planValide: (userId: string, goalId: number) => Promise<PlanObjectif | undefined>;
  placer: (userId: string, planId: number, maintenant: Date) => Promise<{ creees: number }>;
  /** Cerveau, lot 2 : la couche prospection validée remplace la précédente sur ce plan. */
  ecrireCouche: (userId: string, planId: number, couche: Couche) => Promise<void>;
}

export const depsPlan: DepsPlan = {
  preparer: (o, maintenant) => preparerPlan(o, maintenant, depsPreparer),
  creerChaine: createMilestoneChain,
  majEtape: (id, champs) => storage.updateMilestone(id, champs),
  async remplacerPlans(userId, goalId) {
    await db.update(plansObjectif).set({ statut: "remplace" })
      .where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.goalId, goalId), eq(plansObjectif.statut, "valide")));
  },
  async insererPlan({ userId, goalId, plan, jalons }) {
    const [l] = await db.insert(plansObjectif).values({
      userId, goalId, methodeId: plan.methodeId, methodeVersion: plan.methodeVersion, provisoire: plan.provisoire,
      methode: plan.methode, pointDeDepart: plan.pointDeDepart, ajouts: plan.ajouts, reglages: plan.reglages,
      echeance: plan.echeance, aujourdhui: plan.aujourdhui, jalons, retirees: plan.retirees ?? [], statut: "valide",
    }).returning({ id: plansObjectif.id });
    return l;
  },
  async planValide(userId, goalId) {
    const [l] = await db.select().from(plansObjectif)
      .where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.goalId, goalId), eq(plansObjectif.statut, "valide")));
    return l;
  },
  placer: async (userId, planId, maintenant) =>
    (await import("./plan-placement")).placerFenetre(userId, planId, maintenant),
  async ecrireCouche(userId, planId, couche) {
    await db.update(plansObjectif).set({ couche }).where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.id, planId)));
  },
};
