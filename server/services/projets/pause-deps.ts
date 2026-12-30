// Branchement en base de la pause d'un projet (pause.ts reste testable).
import { and, eq, gt, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import { content, prospectionCampaigns, tasks } from "@shared/schema";
import { db, type DbExecutor } from "../../db";
import { storage } from "../../storage";
import { joursTravailles } from "../campagne/placement";
import { jourPlus } from "@shared/strategie/jours";
import type { DepsPause } from "./pause";
import type { JourPris } from "./retour";

const colonnes = { id: tasks.id, source: tasks.source, scheduledDate: tasks.scheduledDate, actionData: tasks.actionData, ritualId: tasks.ritualId, taskType: tasks.taskType, contentId: tasks.contentId };

export async function lireJoursDesRituels(x: DbExecutor, userId: string, rituels: number[]): Promise<JourPris[]> {
  if (rituels.length === 0) return [];
  return (await x.select({ ritualId: tasks.ritualId, jour: tasks.scheduledDate }).from(tasks)
    .where(and(eq(tasks.userId, userId), inArray(tasks.ritualId, rituels), isNotNull(tasks.scheduledDate)))) as JourPris[];
}

export const depsPause: DepsPause = {
  projet: async (userId, id) => ((await storage.getProject(id, userId)) as any) ?? undefined,
  tachesOuvertes: (userId, projectId) => db.select(colonnes).from(tasks).where(and(
    eq(tasks.userId, userId), eq(tasks.projectId, projectId), sql`${tasks.completed} is not true`, isNull(tasks.archivedAt),
  )),
  archivees: async (userId, ids) => (ids.length ? db.select(colonnes).from(tasks).where(and(
    eq(tasks.userId, userId), inArray(tasks.id, ids), sql`${tasks.completed} is not true`, isNotNull(tasks.archivedAt),
  )) : []),
  joursDesRituels: (userId, rituels) => lireJoursDesRituels(db, userId, rituels),
  ecrireTache: (id, patch) => storage.updateTask(id, patch as any),
  campagnes: (userId, projectId) => db.select({ id: prospectionCampaigns.id, name: prospectionCampaigns.name, status: prospectionCampaigns.status })
    .from(prospectionCampaigns).where(and(eq(prospectionCampaigns.userId, userId), eq(prospectionCampaigns.projectId, projectId))),
  changerCampagne: async (userId, id, status) => {
    if (!(await storage.updateProspectionCampaign(id, userId, { status }))) throw new Error("campagne introuvable");
  },
  async postsProgrammes(userId, projectId, maintenant) {
    const [l] = await db.select({ n: sql<number>`count(*)::int` }).from(content).where(and(
      eq(content.userId, userId), eq(content.projectId, projectId), eq(content.autoPost, true), eq(content.postStatus, "pending"),
      isNull(content.publishedAt), isNull(content.supprimeLe), gt(content.scheduledFor, maintenant),
    ));
    return l?.n ?? 0;
  },
  ecrire: (userId, id, patch) => storage.updateProject(id, userId, patch as any),
  // Import paresseux : projet-deps.ts lit ce fichier.
  confierAuWeekend: async (userId, projectId, ids) => (await import("../weekend/projet")).confier(userId, projectId, ids, (await import("../weekend/projet-deps")).depsProjetWeekend),
  joursTravailles: async (userId, depuis) => (await joursTravailles(storage as any, userId, depuis, jourPlus(depuis, 60))).isWorkDay,
  replacer: (userId, depuis) => storage.fixOverlappingTasks(userId, depuis),
};
