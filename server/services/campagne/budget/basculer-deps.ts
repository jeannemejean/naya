// Branchement réel de la bascule (basculer.ts).
import { and, eq, gt, isNotNull } from "drizzle-orm";
import { campaigns, content, projects } from "@shared/schema";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { depot } from "../../agent/depot";
import { proposerHorsConversation } from "../../agent/propositions";
import type { DepsBascule } from "./basculer";

export const depsBascule: DepsBascule = {
  postsAVenir: (userId, maintenant) => db.select({
    id: content.id, title: content.title, campaignId: content.campaignId, projectId: content.projectId,
    platform: content.platform, sourceId: content.sourceId, scheduledFor: content.scheduledFor,
    publishedAt: content.publishedAt, postStatus: content.postStatus, mediaUrl: content.mediaUrl, mediaIds: content.mediaIds,
  }).from(content)
    .innerJoin(projects, eq(projects.id, content.projectId))
    .where(and(eq(content.userId, userId), isNotNull(content.campaignId), gt(content.scheduledFor, maintenant), isNotNull(projects.budgetProduction))),
  tachesDe: async (userId, ids) => ids.length
    ? (await storage.getTasksForContents(userId, ids)).map((t) => ({ id: t.id, contentId: t.contentId, completed: t.completed, archivedAt: t.archivedAt }))
    : [],
  dejaProposee: async (userId) => (await depot.propositionsCreeesDepuis(userId, ["basculer_campagnes"], new Date(0))).length > 0,
  proposer: (userId, args, maintenant) => proposerHorsConversation(userId, "basculer_campagnes", args, maintenant),
  retirer: async (id) => { await storage.updateContent(id, { scheduledFor: null } as any); },
  archiverTache: async (id) => { await storage.updateTask(id, { archivedAt: new Date() } as any); },
  journaliser: (lignes) => storage.ajouterReprises(lignes as any),
  ecrire: async (userId, projets) => (await import("./ecrire-semaine-deps")).ecrireDansLeBudget(userId, projets[0], undefined, projets),
  sujetsEcrits: async (userId) => {
    const lignes = await db.select({ id: campaigns.id, plan: campaigns.contentPlan }).from(campaigns).where(eq(campaigns.userId, userId));
    return new Set(lignes.flatMap((c) => (Array.isArray(c.plan) ? (c.plan as any[]) : [])
      .filter((p) => p?.materialisee).map((p) => `${c.id}|${p.angle ?? ""}`)));
  },
  reajusterAteliers: async (userId, lundis) => {
    const [{ reajusterAteliers }, { depsQuotidien }, { parisTodayString }] = await Promise.all([
      import("../../atelier/reajuster"), import("../../atelier/deps"), import("../../../utils/timezone"),
    ]);
    await reajusterAteliers(depsQuotidien, userId, lundis, parisTodayString(new Date()));
  },
};
