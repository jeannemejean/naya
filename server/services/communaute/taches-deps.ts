// Communauté (chantier 4) : dépendances réelles de la synchronisation des tâches.
import { and, eq, gte, inArray, isNotNull, or, sql } from "drizzle-orm";
import { messagesCommunaute } from "@shared/schema";
import { db } from "../../db";
import { storage } from "../../storage";
import type { DepsTaches } from "./taches";
import { comptesCommunaute, majMessage, majReglage, reglageDe } from "./releve-deps";

export const depsTaches: DepsTaches = {
  comptes: async (userId) => (await comptesCommunaute(userId)).map((c) => ({ id: c.id, accountName: c.accountName, projectId: c.projectId })),
  reglage: reglageDe,
  majReglage,
  messagesDuCompte: (userId, compteId) => db.select().from(messagesCommunaute).where(and(
    eq(messagesCommunaute.userId, userId), eq(messagesCommunaute.socialAccountId, compteId),
    or(
      inArray(messagesCommunaute.statut, ["a_toi", "a_verifier"]),
      and(isNotNull(messagesCommunaute.tacheId), gte(messagesCommunaute.updatedAt, new Date(Date.now() - 3 * 24 * 3600_000))),
    ),
  )),
  async tache(id) {
    const t = await storage.getTask(id);
    return t ? { id: t.id, title: t.title, completed: t.completed, scheduledDate: t.scheduledDate, urgent: t.urgent, createdAt: t.createdAt ?? null } : null;
  },
  createTask: async (t) => ({ id: (await storage.createTask(t)).id }),
  updateTask: async (id, patch) => { await storage.updateTask(id, patch as any); },
  completeTask: async (id) => { await storage.completeTask(id); },
  majMessage,
  async reponsesAutoEnvoyeesDuJour(compteId, jour) {
    const [l] = await db.select({ n: sql<number>`count(*)::int` }).from(messagesCommunaute).where(and(
      eq(messagesCommunaute.socialAccountId, compteId), eq(messagesCommunaute.statut, "repondu_naya"),
      sql`to_char(${messagesCommunaute.updatedAt} AT TIME ZONE 'UTC' AT TIME ZONE 'Europe/Paris', 'YYYY-MM-DD') = ${jour}`,
    ));
    return l?.n ?? 0;
  },
  now: () => new Date(),
};
