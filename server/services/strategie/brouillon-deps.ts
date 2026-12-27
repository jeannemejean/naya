// Branchement en base d'une stratégie qui se prépare (brouillon.ts reste testable).
import { and, asc, eq, gte } from "drizzle-orm";
import { projectGoals, projects, tasks } from "@shared/schema";
import { jourPlus, lundiDe } from "@shared/strategie/jours";
import { db } from "../../db";
import { storage } from "../../storage";
import { hhmmToMin } from "../campagne/placement";
import { minutesPlanifiables } from "../orchestre/capacite";
import { aujourdhuiParis } from "../repack-from";
import { joursOuvres } from "./adopter";
import type { DepsBrouillon } from "./brouillon";
import { brouillon, enCours, inserer, lire, maj } from "./depot";
import { preparerPlanDeFacon, proposerFacons } from "./facons";
import { SEMAINES_PASSEES, occupeParSemaine } from "./libre";
import { minuit } from "./mesures-deps";
import { heuresLibres } from "./temps";

export const depsBrouillon: DepsBrouillon = {
  projetAMoi: async (userId, projectId) => !!(await storage.getProject(projectId, userId)),
  enCours, brouillon, lire, inserer, maj,
  objectifs: (userId, projectId) => db.select({ id: projectGoals.id, title: projectGoals.title, status: projectGoals.status, dueDate: projectGoals.dueDate }).from(projectGoals)
    .innerJoin(projects, eq(projects.id, projectGoals.projectId)).where(and(eq(projectGoals.projectId, projectId), eq(projects.userId, userId))).orderBy(asc(projectGoals.id)),
  proposer: proposerFacons,
  preparer: preparerPlanDeFacon,
  async libres(userId, projectId, maintenant) {
    const aujourdhui = aujourdhuiParis(maintenant), debut = jourPlus(lundiDe(aujourdhui), -7 * SEMAINES_PASSEES);
    const [prefs, ouvre, vacances, faites] = await Promise.all([
      storage.getUserPreferences(userId) as Promise<any>, joursOuvres(userId), storage.joursVacances(userId, debut),
      db.select({ le: tasks.completedAt, projectId: tasks.projectId, prevu: tasks.estimatedDuration, reel: tasks.actualDuration, source: tasks.source }).from(tasks)
        .where(and(eq(tasks.userId, userId), eq(tasks.completed, true), gte(tasks.completedAt, minuit(debut)))),
    ]);
    const dejeuner = prefs?.lunchBreakEnabled === false ? 0 : Math.max(0, hhmmToMin(prefs?.lunchBreakEnd || "13:00") - hhmmToMin(prefs?.lunchBreakStart || "12:00"));
    const disponibles = Math.max(60, hhmmToMin(prefs?.workDayEnd || "18:00") - hhmmToMin(prefs?.workDayStart || "09:00") - dejeuner);
    return heuresLibres(occupeParSemaine({
      // La vie perso occupe ses soirs, pas ses heures de travail.
      taches: faites.filter((t) => t.source !== "vie_perso").map((t) => ({ jour: aujourdhuiParis(t.le!), projectId: t.projectId, minutes: t.reel || t.prevu })),
      projectId, aujourdhui, minutesParJour: minutesPlanifiables({ disponibles, energie: 1 }), ouvre, vacances,
    }));
  },
};
