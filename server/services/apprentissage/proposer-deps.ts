// Dépendances réelles de proposerCorrectionsProfil (proposer.ts).
import { and, eq, gte, isNull } from "drizzle-orm";
import { tasks } from "@shared/schema";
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
  }).from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.completed, true), gte(tasks.completedAt, depuis), isNull(tasks.archivedAt))),
  dejaProposees: async (userId, depuis) => (await depot.propositionsCreeesDepuis(userId, ["corriger_profil"], depuis))
    .map((p) => ({ nature: (p.arguments as any)?.nature })),
  proposer: (userId, args, maintenant) => proposerHorsConversation(userId, "corriger_profil", args, maintenant),
};
