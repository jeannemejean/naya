// Branchement en base du placement glissant du plan à rebours (plan-placement.ts reste testable).
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { plansObjectif, projectGoals, projectMilestones, projects, strategies, tasks, type InsertRepriseTache, type PlanObjectif } from "@shared/schema";
import { creerTache, type Refus } from "../taches/ecrire-tache";
import { aujourdhuiParis } from "../repack-from";
import type { Task } from "@shared/schema";
import type { ItemPhoto } from "@shared/strategie/types";
import { etapeEnCours } from "./etape-en-cours";
import { regrouperTachesDuPlan } from "./taches-du-plan";
import { ajouterDependance } from "../dependances";

export type TachePlacee = { id: number; completed: boolean; completedAt: string | null; titre: string; noeud: string; archivee?: boolean; jour?: string | null; jourChoisi?: string | null;
  /** Découpée ou fusionnée : la tâche qui la porte aujourd'hui, et ses parties encore ouvertes. */
  porteur?: number; parties?: number[];
  heure?: string | null;
  /** Découpée ou fusionnée : la tâche à cocher maintenant. */
  suite?: { id: number; titre: string; jour: string | null; heure: string | null } };

export interface DepsPlacementPlan {
  lirePlan: (userId: string, planId: number) => Promise<PlanObjectif | undefined>;
  plansValides: (userId: string) => Promise<number[]>;
  etapeActive: (userId: string, goalId: number) => Promise<{ id: number } | undefined>;
  projetDe: (userId: string, goalId: number) => Promise<number | null>;
  /** Tâches déjà créées pour ce plan, par clé (cochée : jour de Paris où elle l'a été). */
  tachesPlacees: (userId: string, planId: number) => Promise<Map<string, TachePlacee>>;
  lier: (userId: string, taskId: number, dependsOnTaskId: number) => Promise<boolean>;
  creer: (userId: string, donnees: Record<string, unknown>) => Promise<{ ok: true; tache: Task } | Refus>;
  majPlacement: (planId: number, m: { placeJusqua: string; phasePlacee: number; phaseDepuis: string }) => Promise<void>;
  aujourdhui: (maintenant: Date) => string;
  /** Cerveau, lot 2 : réactive la routine de sourcing d'une campagne (créée en pause). */
  activerSourcing?: (userId: string, prospectionCampaignId: number, maintenant: Date) => Promise<boolean>;
  /** Note une clé traitée dans plans_objectif.evenements (ne pas refaire). */
  noterEvenement?: (planId: number, cle: string) => Promise<void>;
  /** Jours travaillés de l'utilisatrice (couche : la validation d'une vague du lundi recule au vendredi). */
  joursTravailles?: (userId: string) => Promise<(iso: string) => boolean>;
  /** Jours de vacances : une action régulière qui y tombe n'est pas reportée au retour. */
  joursVacances?: (userId: string, depuis: string) => Promise<Set<string>>;
  /** Archive une tâche devenue sans objet (couche remplacée) ; réversible depuis l'archive. */
  archiverTache?: (userId: string, taskId: number) => Promise<void>;
  /** La photo du plan de la stratégie en cours ; null sans stratégie (placement d'avant). */
  photoDuPlan?: (userId: string, planId: number) => Promise<ItemPhoto[] | null>;
  /** Note ce qui a été rangé dans « Ce qui a changé » (annulable). */
  journal?: (lignes: InsertRepriseTache[]) => Promise<void>;
}

export const depsPlacementPlan: DepsPlacementPlan = {
  async lirePlan(userId, planId) {
    const [l] = await db.select().from(plansObjectif).where(and(eq(plansObjectif.id, planId), eq(plansObjectif.userId, userId)));
    return l;
  },
  async plansValides(userId) {
    // Un objectif en attente, un projet en pause ou qui se fait le week-end ne reçoit plus de tâches (spec 2026-12-27).
    const l = await db.select({ id: plansObjectif.id }).from(plansObjectif)
      .innerJoin(projectGoals, eq(projectGoals.id, plansObjectif.goalId))
      .innerJoin(projects, eq(projects.id, projectGoals.projectId))
      .where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.statut, "valide"),
        sql`coalesce(${projectGoals.status}, 'active') = 'active'`, sql`coalesce(${projects.projectStatus}, 'active') <> 'paused'`, eq(projects.seFaitLeWeekend, false)));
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
  async archiverTache(userId, taskId) {
    await db.update(tasks).set({ archivedAt: new Date() } as any)
      .where(and(eq(tasks.id, taskId), eq(tasks.userId, userId), eq(tasks.completed, false), isNull(tasks.archivedAt)));
  },
  async tachesPlacees(userId, planId) {
    const l = await db.select({ id: tasks.id, title: tasks.title, completed: tasks.completed, completedAt: tasks.completedAt, actionData: tasks.actionData, archivedAt: tasks.archivedAt, scheduledDate: tasks.scheduledDate, scheduledTime: tasks.scheduledTime })
      .from(tasks).where(and(eq(tasks.userId, userId), or(
        eq(tasks.source, "plan_rebours"), sql`${tasks.actionData} ? 'partieDe'`, sql`${tasks.actionData} ? 'clesAbsorbees'`,
      )));
    return regrouperTachesDuPlan(l, planId);
  },
  lier: (userId, taskId, dependsOnTaskId) => ajouterDependance(userId, taskId, dependsOnTaskId),
  creer: (userId, donnees) => creerTache(userId, donnees),
  async majPlacement(planId, m) {
    await db.update(plansObjectif).set(m).where(eq(plansObjectif.id, planId));
  },
  aujourdhui: (maintenant) => aujourdhuiParis(maintenant),
  // Cerveau : la routine de sourcing d'une campagne créée par la couche (en pause) est réactivée
  // 7 jours avant sa vague ; une routine déjà active n'est pas touchée. Vrai si réactivée.
  async activerSourcing(userId, prospectionCampaignId, maintenant) {
    const { storage } = await import("../../storage");
    const c = await storage.getProspectionCampaign(prospectionCampaignId);
    if (!c || c.userId !== userId || c.status !== "active") return false;
    const { routineSourcingPour } = await import("../routines/ordonnanceur");
    const ligne = routineSourcingPour(c as any, maintenant, true);
    const r = await storage.ensureRoutine(ligne as any);
    if (!r || r.actif) return false;
    await storage.updateRoutine(r.id, userId, { actif: true, prochainPassage: ligne.prochainPassage } as any);
    return true;
  },
  async joursTravailles(userId) {
    const [{ storage }, { ouvreDe }] = await Promise.all([import("../../storage"), import("../cerveau/couche")]);
    // Depuis un mois : une répétition tombée pendant des vacances finies s'est reportée au retour.
    const depuis = aujourdhuiParis(new Date(Date.now() - 31 * 86_400_000));
    const [prefs, off] = await Promise.all([storage.getUserPreferences(userId), storage.joursVacances(userId, depuis)]);
    const ouvre = ouvreDe((prefs as any)?.workDays ?? null);
    return (iso) => ouvre(iso) && !off.has(iso);
  },
  async joursVacances(userId, depuis) {
    const { storage } = await import("../../storage");
    return storage.joursVacances(userId, depuis);
  },
  async journal(lignes) {
    const { storage } = await import("../../storage");
    await storage.ajouterReprises(lignes);
  },
  async photoDuPlan(userId, planId) {
    const [s] = await db.select({ reference: strategies.reference }).from(strategies)
      .where(and(eq(strategies.userId, userId), eq(strategies.planId, planId), eq(strategies.statut, "en_cours")));
    return s?.reference ?? null;
  },
  async noterEvenement(planId, cle) {
    await db.update(plansObjectif)
      .set({ evenements: sql`coalesce(${plansObjectif.evenements}, '[]'::jsonb) || ${JSON.stringify([cle])}::jsonb` })
      .where(eq(plansObjectif.id, planId));
  },
};
