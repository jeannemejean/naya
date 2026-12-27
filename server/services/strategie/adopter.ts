// Au premier jour, un plan déjà validé devient la stratégie en cours de son projet, tel quel : mêmes tâches,
// mêmes dates. Seulement si le projet n'a jamais eu de stratégie. Mesure et point d'arrêt ne se supposent pas.
import { and, desc, eq, notExists, sql } from "drizzle-orm";
import { plansObjectif, projectGoals, projects, strategies, type InsertStrategie, type PlanObjectif } from "@shared/schema";
import { db } from "../../db";
import type { Couche } from "../cerveau/couche";
import { planPrepareDe } from "../fil/plan-placement";
import { friseDuPlan } from "../methodes/preparer";
import { inserer } from "./depot";
import { photoDeLaCouche, photoDuPlan } from "./photo";

export interface DepsAdopter {
  /** Plans validés d'objectifs actifs, dont le projet (pas en pause) n'a aucune stratégie. */
  plansOrphelins: (userId: string) => Promise<{ plan: PlanObjectif; projectId: number; but: string }[]>;
  /** Jours travaillés de la semaine, sans les vacances : la mise en place les compte à part. */
  ouvre: (userId: string) => Promise<(iso: string) => boolean>;
  inserer: (s: InsertStrategie) => Promise<unknown>;
  /** Les anciennes propositions d'étapes ou de plan encore ouvertes : la stratégie est le seul chemin. */
  retirerPropositions: (userId: string, maintenant: Date) => Promise<void>;
}

export async function joursOuvres(userId: string): Promise<(iso: string) => boolean> {
  const [{ storage }, { ouvreDe }] = await Promise.all([import("../../storage"), import("../cerveau/couche")]);
  return ouvreDe((await storage.getUserPreferences(userId) as { workDays?: string | null } | undefined)?.workDays ?? null);
}

export const depsAdopter: DepsAdopter = {
  async plansOrphelins(userId) {
    const l = await db.select({ plan: plansObjectif, projectId: projects.id, but: projectGoals.title }).from(plansObjectif)
      .innerJoin(projectGoals, eq(projectGoals.id, plansObjectif.goalId)).innerJoin(projects, eq(projects.id, projectGoals.projectId))
      .where(and(eq(plansObjectif.userId, userId), eq(projects.userId, userId), eq(plansObjectif.statut, "valide"), eq(projectGoals.status, "active"),
        sql`coalesce(${projects.projectStatus}, 'active') <> 'paused'`,
        notExists(db.select({ un: sql`1` }).from(strategies).where(eq(strategies.projectId, projects.id)))))
      .orderBy(desc(plansObjectif.id));
    return l;
  },
  ouvre: joursOuvres,
  inserer,
  async retirerPropositions(userId, maintenant) {
    const { depot } = await import("../agent/depot");
    for (const p of await depot.propositionsEnAttente(userId, ["proposer_etapes", "proposer_plan"], maintenant)) await depot.reclamerProposition(p.id, userId, "annulee");
  },
};

export async function adopterPlans(userId: string, maintenant: Date, deps: DepsAdopter = depsAdopter): Promise<number> {
  await deps.retirerPropositions(userId, maintenant).catch((e: any) => console.error("[strategie] anciennes propositions :", e?.message ?? e));
  const orphelins = await deps.plansOrphelins(userId);
  if (!orphelins.length) return 0;
  const recents = new Map<number, (typeof orphelins)[number]>();
  for (const o of [...orphelins].sort((a, b) => b.plan.id - a.plan.id)) if (!recents.has(o.projectId)) recents.set(o.projectId, o);
  const ouvre = await deps.ouvre(userId);
  let n = 0;
  for (const { plan, projectId, but } of recents.values()) {
    try {
      const frise = friseDuPlan(planPrepareDe(plan)), posee = String(plan.aujourdhui), echeance = String(plan.echeance);
      const reference = [...photoDuPlan(frise, ouvre), ...photoDeLaCouche(plan.couche as Couche | null, frise.phases, posee, ouvre)];
      if (await deps.inserer({
        userId, projectId, goalId: plan.goalId, planId: plan.id, statut: "en_cours", but, echeance, echeanceInitiale: echeance, poseeLe: posee, reference,
      })) n++;
    } catch (e: any) {
      console.error(`[strategie] plan ${plan.id} pas repris :`, e?.message ?? e);
    }
  }
  return n;
}
