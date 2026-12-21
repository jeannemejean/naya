// Branchement réel des suites de séquence (sequences.ts). Une requête par table, toujours bornée à
// l'utilisatrice.
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { inboxConversations, inboxMessages, leadSequenceState, outreachMessages, outreachStepSends } from "@shared/schema";
import { db } from "../../db";
import { storage } from "../../storage";
import { requeteFichesSuites } from "../../lectures-prospects";
import { filActifPour } from "../fil/interrupteur";
import { MESSAGE_SUITE } from "../prospection/suivi";
import { creerTache } from "../taches/ecrire-tache";
import { isAiBlocked } from "../usage";
import { redigerSuite } from "./brouillon";
import { cloreProspect } from "./clore";
import { joursDe } from "./jours";
import { assemblerProspects } from "./lecture";
import type { DepsSequences, TacheSuite } from "./sequences";
import { garderBrouillon, suiteDe, tachesDeSuite } from "./taches";

const enTache = (t: { id: number; leadId: number | null; completed: boolean; archivedAt: Date | null; scheduledDate: string | null }, suite: TacheSuite["suite"]): TacheSuite =>
  ({ id: t.id, leadId: t.leadId!, ouverte: !t.completed && !t.archivedAt, date: t.scheduledDate, suite });

export const depsSequences: DepsSequences = {
  actif: filActifPour,
  maintenant: () => new Date(),
  jours: joursDe,

  async prospects(userId, filtre) {
    const [fiches, etats, bloques] = await Promise.all([
      requeteFichesSuites(userId), // archivées comprises : voir lecture.ts ; les seuls champs lus (7,9 s en fiches entières)
      db.select({ leadId: leadSequenceState.leadId, status: leadSequenceState.status }).from(leadSequenceState).where(eq(leadSequenceState.userId, userId)),
      storage.getProspectsBloques(userId),
    ]);
    const voulus = filtre.leadIds ? new Set(filtre.leadIds) : null;
    const choisies = fiches.filter((f) => !f.archivedAt && (!voulus || voulus.has(f.id)) && (filtre.campagneId === undefined || f.prospectionCampaignId === filtre.campagneId)).map((f) => f.id);
    if (!choisies.length) return [];
    const [messages, envois, repondus, taches] = await Promise.all([
      db.select({ leadId: outreachMessages.leadId, canal: outreachMessages.platform, le: outreachMessages.sentAt }).from(outreachMessages)
        .where(and(eq(outreachMessages.userId, userId), isNotNull(outreachMessages.sentAt), inArray(outreachMessages.leadId, choisies))),
      // Une invitation sans note ne laisse pas toujours de message : l'envoi de l'étape compte aussi.
      db.select({ leadId: outreachStepSends.leadId, canal: outreachStepSends.channel, le: outreachStepSends.sentAt }).from(outreachStepSends)
        .where(and(eq(outreachStepSends.userId, userId), eq(outreachStepSends.status, "sent"), isNotNull(outreachStepSends.sentAt), inArray(outreachStepSends.leadId, choisies))),
      db.selectDistinct({ leadId: inboxConversations.leadId }).from(inboxMessages)
        .innerJoin(inboxConversations, eq(inboxConversations.id, inboxMessages.conversationId))
        .where(and(eq(inboxConversations.userId, userId), eq(inboxMessages.sens, "entrant"), eq(inboxMessages.nature, "reponse"))),
      tachesDeSuite(userId, choisies),
    ]);
    return assemblerProspects({
      fiches, etats, bloques, taches, seulement: new Set(choisies),
      envoyes: [...messages, ...envois].map((m) => ({ ...m, le: m.le! })),
      repondus: new Set(repondus.map((r) => r.leadId)),
    });
  },

  desinscrit: (userId, leadId) => storage.isLeadUnsubscribed(leadId, userId),
  creerTache,
  clore: cloreProspect,

  async tache(userId, taskId) {
    const t = await storage.getTask(taskId);
    const suite = t && t.userId === userId && t.leadId != null ? suiteDe(t) : null;
    return suite ? enTache(t!, suite) : undefined;
  },
  async tachesOuvertes(userId, leadId) {
    return (await tachesDeSuite(userId, [leadId])).map((t) => enTache(t, t.suite)).filter((t) => t.ouverte);
  },
  garderBrouillon,
  rediger: (userId, leadId, demande) => redigerSuite(userId, leadId, demande),
  iaBloquee: isAiBlocked,
  async noterEnvoi(userId, e, maintenant) {
    const lead = await storage.getLead(e.leadId, userId);
    if (!lead) throw new Error("prospect introuvable");
    await storage.createOutreachMessage({
      userId, projectId: lead.projectId ?? null, leadId: lead.id, platform: e.canal, messageType: MESSAGE_SUITE, subject: e.sujet, body: e.texte, sentAt: maintenant,
    } as any);
  },
  cocher: (taskId) => storage.completeTask(taskId),
};
