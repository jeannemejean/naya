// Dépendances réelles de proposerCorrectionsProfil (proposer.ts).
import { and, eq, gte, isNull, sql } from "drizzle-orm";
import { reprisesTaches, tasks } from "@shared/schema";
import { db } from "../../db";
import { depot } from "../agent/depot";
import { proposerHorsConversation } from "../agent/propositions";
import { depsRangement } from "../orchestre/rangement-deps";
import type { DepsProposer } from "./proposer";

export const depsProposer: DepsProposer = {
  profil: depsRangement.profil,
  prefs: depsRangement.prefs,
  cochees: (userId, depuis) => db.select({
    scheduledDate: tasks.scheduledDate, completedAt: tasks.completedAt, contentId: tasks.contentId,
    type: tasks.type, taskEnergyType: tasks.taskEnergyType, source: tasks.source,
    // Ramenée à son jour par la reprise (hors rangement et équilibre, qui ne sont pas des rattrapages).
    rattrapee: sql<boolean>`exists (select 1 from ${reprisesTaches} r where r.task_id = ${tasks.id}
      and r.action not in ('moment', 'equilibre', 'cede_place') and r.apres->>'scheduledDate' = ${tasks.scheduledDate})`,
  }).from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.completed, true), gte(tasks.completedAt, depuis), isNull(tasks.archivedAt))),
  dejaProposees: async (userId, depuis) => (await depot.propositionsCreeesDepuis(userId, ["corriger_profil"], depuis))
    .map((p) => ({ nature: (p.arguments as any)?.nature })),
  proposer: (userId, args, maintenant) => proposerHorsConversation(userId, "corriger_profil", args, maintenant),
};
