// Branchement en base des gestes de suivi (suivre.ts reste testable). Toute écriture porte le userId.
import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { plansObjectif, projectGoals, projects, reprisesTaches, strategies, tasks } from "@shared/schema";
import { jourPlus } from "@shared/strategie/jours";
import { db } from "../../db";
import { storage } from "../../storage";
import { joursTravailles } from "../campagne/placement";
import { depsEvenements } from "../fil/plan-evenements-deps";
import { typeDuJour } from "../journee-du-jour";
import { placerFenetre } from "../fil/plan-placement";
import { depsPlacementPlan } from "../fil/plan-placement-deps";
import { compte, plafondDeLaJournee } from "../reprise";
import { enCours, lire, maj } from "./depot";
import { mesuresPossibles } from "./mesures";
import type { DepsSuivre } from "./suivre";
import { depsVue } from "./vue-deps";

export const depsSuivre: DepsSuivre = {
  strategie: lire,
  maj,
  plan: depsVue.plan,
  placees: depsVue.placees,
  vacances: depsVue.vacances,
  etapes: depsEvenements.etapes,
  joursTravailles: async (userId, depuis) => (await joursTravailles(storage as any, userId, depuis, jourPlus(depuis, 60))).isWorkDay,
  async creneau(userId, jour, minutes) {
    // Une journée à son plafond de tâches est pleine, même s'il y reste un trou.
    const [prefs, type, l] = await Promise.all([
      storage.getUserPreferences(userId), typeDuJour(userId, jour), db.select().from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.scheduledDate, jour), isNull(tasks.archivedAt))),
    ]);
    if (l.filter((t) => compte(t as any)).length >= plafondDeLaJournee(prefs, type)) return null;
    const libre = await storage.findFirstFreeSlot(userId, jour, minutes);
    return libre.date === jour ? libre.time : null;
  },
  async premierLibre(userId, depuis, minutes) {
    const l = await storage.findFirstFreeSlot(userId, depuis, minutes);
    return { jour: l.date, heure: l.time };
  },
  tache: async (id) => (await storage.getTask(id)) as any,
  ecrireTache: (id, patch) => storage.updateTask(id, patch as any),
  async journal(l) {
    const [r] = await db.insert(reprisesTaches).values(l).returning({ id: reprisesTaches.id });
    return r.id;
  },
  lignePlan: depsPlacementPlan.lirePlan,
  async ecrireRetrait(userId, r) {
    await db.transaction(async (tx) => {
      await tx.update(plansObjectif).set(r.plan).where(and(eq(plansObjectif.id, r.planId), eq(plansObjectif.userId, userId)));
      if (r.archiver.length) {
        await tx.update(tasks).set({ archivedAt: new Date() })
          .where(and(eq(tasks.userId, userId), inArray(tasks.id, r.archiver), sql`${tasks.completed} is not true`, isNull(tasks.archivedAt)));
      }
      await tx.update(strategies).set({ ...r.strategie, updatedAt: new Date() }).where(and(eq(strategies.id, r.strategieId), eq(strategies.userId, userId)));
    });
  },
  confirmer: depsEvenements.confirmer,
  placer: (userId, planId, maintenant) => placerFenetre(userId, planId, maintenant),
  mesures: mesuresPossibles,
  async objectif(userId, projectId, goalId) {
    const [g] = await db.select({ id: projectGoals.id, projectId: projectGoals.projectId, title: projectGoals.title, status: projectGoals.status }).from(projectGoals)
      .innerJoin(projects, eq(projects.id, projectGoals.projectId)).where(and(eq(projectGoals.id, goalId), eq(projectGoals.projectId, projectId), eq(projects.userId, userId)));
    return g ?? null;
  },
  majObjectif: (goalId, champs) => storage.updateProjectGoal(goalId, champs as any),
  creerObjectif: (projectId, titre) => storage.createProjectGoal({ projectId, title: titre, status: "paused" } as any),
  projetAMoi: async (userId, projectId) => !!(await storage.getProject(projectId, userId)),
  async strategiesEnCours(userId, projectId) {
    const s = await enCours(userId, projectId);
    return s ? [s] : [];
  },
};
