// Les vraies sources de « ce qui attend une suite » (base, tâches, ateliers). Séparées de suites.ts
// pour que ses tests n'importent pas la base. Rien n'y envoie de message à personne.
import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "../../db";
import { inboxConversations, inboxMessages, leads, tasks } from "@shared/schema";
import { TYPE_ATELIER, TYPE_VALIDATION } from "@shared/atelier";
import { storage } from "../../storage";
import { depsCreation } from "./creation-deps";
import type { DepsSuites } from "./suites";

export const depsSuites: DepsSuites = {
  async conversationsATraiter(userId) {
    // Le sens du dernier message (le plus récent, puis le plus grand id).
    const dernierSens = sql<string | null>`(select ${inboxMessages.sens} from ${inboxMessages}
      where ${inboxMessages.conversationId} = ${inboxConversations.id}
      order by ${inboxMessages.sentAt} desc, ${inboxMessages.id} desc limit 1)`;
    const lignes = await db.select({
      id: inboxConversations.id, taskId: inboxConversations.taskId, derniereActivite: inboxConversations.lastMessageAt,
      tacheId: tasks.id, completed: tasks.completed, archivedAt: tasks.archivedAt, dernierSens,
    }).from(inboxConversations)
      .innerJoin(leads, eq(leads.id, inboxConversations.leadId))
      .leftJoin(tasks, and(eq(tasks.id, inboxConversations.taskId), eq(tasks.userId, userId)))
      .where(and(
        eq(inboxConversations.userId, userId), eq(inboxConversations.statut, "a_traiter"),
        // Un prospect archivé n'a plus rien à traiter.
        isNull(leads.archivedAt),
      ))
      .orderBy(desc(inboxConversations.lastMessageAt), desc(inboxConversations.id));
    return lignes.map((l) => ({
      id: l.id, taskId: l.taskId, dernierSens: l.dernierSens ?? null, derniereActivite: l.derniereActivite ?? null,
      tache: l.tacheId != null ? { completed: !!l.completed, archivedAt: l.archivedAt ?? null } : null,
    }));
  },

  async marquerTraitee(userId, conversationId) {
    await db.update(inboxConversations).set({ statut: "traitee", nonLu: false })
      .where(and(eq(inboxConversations.id, conversationId), eq(inboxConversations.userId, userId), eq(inboxConversations.statut, "a_traiter")));
  },

  async poserTacheReponse(userId, conversationId) {
    const conv = await storage.getInboxConversationParId(conversationId, userId);
    if (!conv || conv.statut !== "a_traiter") return false;
    const lead = await storage.getLead(conv.leadId, userId);
    if (!lead) return false;
    const { poserTacheReponse, depsDepuisStorage } = await import("../reponses/ingestion");
    return poserTacheReponse(depsDepuisStorage(storage), { userId, conv, lead, channel: conv.channel, projetCompte: conv.projectId ?? null });
  },

  posts: (userId, debut, fin) => depsCreation.posts(userId, debut, fin),

  async tachesDeProduction(userId, semaines, postIds) {
    const conditions = [
      ...(semaines.length ? [and(inArray(tasks.taskType, [TYPE_ATELIER, TYPE_VALIDATION]), inArray(sql<string>`${tasks.actionData} ->> 'semaine'`, semaines))] : []),
      ...(postIds.length ? [inArray(tasks.contentId, postIds)] : []),
    ];
    if (conditions.length === 0) return [];
    const lignes = await db.select({
      taskType: tasks.taskType, semaine: sql<string | null>`${tasks.actionData} ->> 'semaine'`, contentId: tasks.contentId,
    }).from(tasks).where(and(
      eq(tasks.userId, userId), eq(tasks.completed, false), isNull(tasks.archivedAt), or(...conditions),
    ));
    return lignes.map((l) => ({
      semaine: l.taskType === TYPE_ATELIER || l.taskType === TYPE_VALIDATION ? l.semaine : null,
      contentId: l.contentId ?? null,
    }));
  },

  async poserAteliers(userId, semaines, aujourdhui, apres) {
    const { poserAteliersUniques } = await import("../atelier/placement");
    const { passageUnique } = await import("../passage-unique");
    return poserAteliersUniques(storage as any, {
      userId, semaines, aujourdhui, apres,
      // La trace vit dans `etat_taches_fond`, que rien ne purge : une tâche supprimée n'en laisse pas d'autre.
      uneFois: async (semaine, moment, creer) =>
        (await passageUnique(`atelier_semaine:${userId}:${semaine}`, moment, creer)).etat === "fait",
    });
  },
};
