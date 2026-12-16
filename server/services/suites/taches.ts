// Les tâches qui portent une suite validée : `source` des relances, et `actionData.suite`. Toutes
// les lectures et écritures de cette forme passent par ici.
import { and, eq, inArray, isNull } from "drizzle-orm";
import { tasks, type Task } from "@shared/schema";
import type { Brouillon } from "@shared/suites";
import { db } from "../../db";
import { SOURCE_TACHE_PROPOSITION, SOURCE_TACHE_RELANCE } from "../reponses/relance-etat";
import type { SuiteDeTache } from "./lecture";

/** La suite portée par une tâche, ou null (une relance demandée par le prospect n'en est pas une). */
export function suiteDe(t: Pick<Task, "source" | "actionData">): SuiteDeTache | null {
  const s = (t.actionData as any)?.suite;
  if (t.source !== SOURCE_TACHE_RELANCE || !s) return null;
  if (!["autre_canal", "reposer"].includes(s.type) || !["email", "linkedin", "instagram"].includes(s.canal)) return null;
  return { type: s.type, canal: s.canal, brouillon: typeof s.brouillon?.texte === "string" ? s.brouillon : null };
}

/** Les tâches de suite de ces prospects, faites ou non. */
export async function tachesDeSuite(userId: string, leadIds: number[]) {
  if (!leadIds.length) return [];
  const l = await db.select().from(tasks)
    .where(and(eq(tasks.userId, userId), eq(tasks.source, SOURCE_TACHE_RELANCE), inArray(tasks.leadId, leadIds)));
  return l.flatMap((t) => { const suite = suiteDe(t); return suite ? [{ ...t, leadId: t.leadId!, suite }] : []; });
}

/** Garde le message écrit dans la tâche, sans toucher au reste de ses données. */
export async function garderBrouillon(taskId: number, brouillon: Brouillon): Promise<void> {
  const [t] = await db.select().from(tasks).where(eq(tasks.id, taskId));
  const a = (t?.actionData ?? {}) as Record<string, any>;
  await db.update(tasks).set({ actionData: { ...a, suite: { ...a.suite, brouillon } } }).where(eq(tasks.id, taskId));
}

/**
 * Le prospect a répondu, signé ou quitté la prospection : ses suites prévues n'ont plus d'objet.
 * Archivées, pas supprimées.
 */
export async function archiverSuitesOuvertes(userId: string, leadId: number): Promise<void> {
  const ouvertes = (await tachesDeSuite(userId, [leadId])).filter((t) => !t.completed && !t.archivedAt);
  if (!ouvertes.length) return;
  await db.update(tasks).set({ archivedAt: new Date() })
    .where(and(eq(tasks.userId, userId), inArray(tasks.id, ouvertes.map((t) => t.id)), isNull(tasks.archivedAt), eq(tasks.completed, false)));
}

/**
 * « Sans suite » ou désinscrit : plus rien n'est prévu pour ce prospect, ni suite, ni relance qu'il
 * avait demandée, ni proposition à préparer. « Répondre à X » reste : un merci peut encore partir.
 * `userId` absent : la désinscription vient du prospect, personne n'est connecté.
 */
export async function archiverTachesDuProspect(leadId: number, userId?: string): Promise<void> {
  await db.update(tasks).set({ archivedAt: new Date() }).where(and(
    eq(tasks.leadId, leadId), userId ? eq(tasks.userId, userId) : undefined,
    inArray(tasks.source, [SOURCE_TACHE_RELANCE, SOURCE_TACHE_PROPOSITION]), eq(tasks.completed, false), isNull(tasks.archivedAt),
  ));
}
