// Branchement en base de la pose et de son annulation (poser.ts et annuler.ts restent testables).
// Toute écriture porte le userId ; un objectif passe par son projet.
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { agentPropositions, plansObjectif, projectGoals, projectMilestones, projects, prospectionCampaigns, tasks } from "@shared/schema";
import { db } from "../../db";
import { storage } from "../../storage";
import { depot } from "../agent/depot";
import { depsPause } from "../projets/pause-deps";
import type { DepsAnnuler } from "./annuler";
import { brouillon, enCours, lire, maj, passerEnCours } from "./depot";
import { preparerPlanDeFacon } from "./facons";
import { mesuresPossibles } from "./mesures";
import type { DepsPoser } from "./poser";
import { depsSuivre } from "./suivre-deps";
import { depsVue } from "./vue-deps";

const doublon = (e: any) => (e?.code ?? e?.cause?.code) === "23505";

const communs: Omit<DepsAnnuler, "replacerJournees" | "premierLibre"> = {
  strategie: lire,
  maj,
  async majObjectifs(userId, ids, champs, si) {
    await db.update(projectGoals).set(champs).where(and(inArray(projectGoals.id, ids), si ? eq(projectGoals.status, si) : undefined, inArray(projectGoals.projectId, db.select({ id: projects.id }).from(projects).where(eq(projects.userId, userId)))));
  },
  etapes: (userId, goalId) => db.select({ id: projectMilestones.id, status: projectMilestones.status }).from(projectMilestones)
    .where(and(eq(projectMilestones.userId, userId), eq(projectMilestones.goalId, goalId))).orderBy(asc(projectMilestones.id)),
  async majEtapes(userId, ids, champs) {
    await db.update(projectMilestones).set(champs).where(and(eq(projectMilestones.userId, userId), inArray(projectMilestones.id, ids)));
  },
  async majTaches(userId, ids, champs) {
    await db.update(tasks).set(champs).where(and(eq(tasks.userId, userId), inArray(tasks.id, ids)));
  },
  plansValides: async (userId, goalId) => (await db.select({ id: plansObjectif.id }).from(plansObjectif)
    .where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.goalId, goalId), eq(plansObjectif.statut, "valide")))).map((p) => p.id),
  async majPlan(userId, planId, champs) {
    await db.update(plansObjectif).set(champs as Partial<typeof plansObjectif.$inferInsert>).where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.id, planId)));
  },
  placees: depsVue.placees as DepsAnnuler["placees"],
  async retirerPropositions(userId, goalId) {
    const retirees: number[] = [];
    for (const p of await depot.propositionsEnAttente(userId, ["proposer_couche"], new Date())) {
      if (Number((p.arguments as { objectifId?: unknown } | null)?.objectifId) === goalId && await depot.reclamerProposition(p.id, userId, "annulee")) retirees.push(p.id);
    }
    return retirees;
  },
  async remettrePropositions(userId, ids) {
    await db.update(agentPropositions).set({ statut: "en_attente" }).where(and(eq(agentPropositions.userId, userId), inArray(agentPropositions.id, ids), eq(agentPropositions.statut, "annulee")));
  },
  brouillon,
  enCours,
  campagnes: (userId, ids) => db.select({ id: prospectionCampaigns.id, nom: prospectionCampaigns.name, statut: prospectionCampaigns.status }).from(prospectionCampaigns)
    .where(and(eq(prospectionCampaigns.userId, userId), inArray(prospectionCampaigns.id, ids))).orderBy(asc(prospectionCampaigns.id)),
  changerCampagne: depsPause.changerCampagne,
};

export const depsAnnuler: DepsAnnuler = {
  ...communs,
  replacerJournees: (userId, depuis) => storage.fixOverlappingTasks(userId, depuis),
  premierLibre: depsSuivre.premierLibre,
};

export const depsPoser: DepsPoser = {
  ...communs,
  async passerEnCours(id, userId, champs) {
    // Deux brouillons ne peuvent pas être posés sur le même projet : la base refuse le second.
    try { return await passerEnCours(id, userId, champs); } catch (e) { if (doublon(e)) return null; throw e; }
  },
  mesures: mesuresPossibles,
  preparer: preparerPlanDeFacon,
  objectifs: (userId, projectId) => db.select({ id: projectGoals.id, title: projectGoals.title, status: projectGoals.status, dueDate: projectGoals.dueDate, targetValue: projectGoals.targetValue })
    .from(projectGoals).innerJoin(projects, eq(projects.id, projectGoals.projectId)).where(and(eq(projectGoals.projectId, projectId), eq(projects.userId, userId))),
  creerObjectif: async (projectId, champs) => (await storage.createProjectGoal({ projectId, ...champs })).id,
  tachesOuvertes: async (userId, etapeIds) => (await db.select({ id: tasks.id, milestoneId: tasks.milestoneId }).from(tasks)
    .where(and(eq(tasks.userId, userId), inArray(tasks.milestoneId, etapeIds), sql`${tasks.completed} is not true`, isNull(tasks.archivedAt)))).map((t) => ({ id: t.id, milestoneId: t.milestoneId! })),
  async executer(userId, goalId, plan, maintenant, avantPlacement) {
    const { executerPlan } = await import("../fil/plan");
    const b = await executerPlan({ userId, maintenant, fuseau: "Europe/Paris" }, { objectifId: goalId, plan }, { avantPlacement });
    if (b.planId === undefined) throw new Error(b.echecs.join(" ; ") || "plan non créé");
    return { creees: b.creees ?? 0, reporte: b.creees === undefined };
  },
  async proposerCouche(userId, goalId, maintenant) {
    const { proposerCouchePour } = await import("../cerveau/outil-couche");
    const r = await proposerCouchePour(userId, goalId, maintenant);
    if ("erreur" in r) console.warn(`[strategie] pas de campagne proposée pour l'objectif ${goalId} : ${r.erreur}`);
  },
};
