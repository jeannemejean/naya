// Lectures et écritures de « Régénérer le calendrier » (règle pure : regenerer.ts).
import { and, eq, inArray, isNull, ne } from "drizzle-orm";
import { content, historiquePost, tasks } from "@shared/schema";
import { db } from "../../db";
import { contenuBrut } from "./gardes-sql";

/** Parmi ces posts, ceux qui ont servi : un geste à l'historique (texte, date, note, validation…) ou une étape faite. */
export async function postsTouches(userId: string, ids: number[]): Promise<Set<number>> {
  if (ids.length === 0) return new Set();
  const [gestes, faites] = await Promise.all([
    db.selectDistinct({ id: historiquePost.contentId }).from(historiquePost)
      .where(and(eq(historiquePost.userId, userId), inArray(historiquePost.contentId, ids), ne(historiquePost.evenement, "cree"))),
    db.selectDistinct({ id: tasks.contentId }).from(tasks)
      .where(and(eq(tasks.userId, userId), inArray(tasks.contentId, ids), eq(tasks.completed, true))),
  ]);
  return new Set([...gestes, ...faites].flatMap((l) => (l.id == null ? [] : [l.id])));
}

/** Idées brutes périmées : à la corbeille avec leurs étapes, au même instant (la restauration les ramène). */
export async function rangerPerimes(userId: string, ids: number[], maintenant = new Date()): Promise<number> {
  if (ids.length === 0) return 0;
  return db.transaction(async (tx) => {
    const partis = await tx.update(content).set({ supprimeLe: maintenant, updatedAt: maintenant } as any)
      .where(and(eq(content.userId, userId), inArray(content.id, ids), isNull(content.supprimeLe), contenuBrut())).returning({ id: content.id });
    if (partis.length) {
      await tx.update(tasks).set({ archivedAt: maintenant })
        .where(and(eq(tasks.userId, userId), inArray(tasks.contentId, partis.map((p) => p.id)), eq(tasks.completed, false), isNull(tasks.archivedAt)));
    }
    return partis.length;
  });
}
