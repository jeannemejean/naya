// Enregistrer un post de l'atelier (texte, titre, date, format…) : le corps de
// PATCH /api/atelier/posts/:id, sorti tel quel pour que les gestes de Claude (services/gestes)
// passent par le même chemin que l'écran. Le post doit déjà être dévalidé (sinon : rien d'écrit).
import { and, eq, sql } from "drizzle-orm";
import { db } from "../../db";
import { content } from "@shared/schema";
import { etatPost } from "@shared/atelier";
import { journaliserChangement } from "../gestion-posts/historique";
import { champsRelanceValidation, journaliserRelanceSiEdite } from "../validation/relance";

/**
 * Écrit `patch` (rendu par `lireModifications`) sur le post lu `post`. Rend false si rien n'a été
 * écrit : le post a été validé entre la lecture et l'écriture (il part tel que validé).
 */
export async function enregistrerPost(userId: string, post: Record<string, any>, patch: Record<string, unknown>): Promise<boolean> {
  // Écrire soi-même un post « à rédiger » en fait un brouillon (Naya ne le réécrira plus seule).
  if (typeof patch.body === "string" && etatPost(post as any) === "a_rediger") {
    patch.contentStatus = "draft";
    // Jamais une consigne vide : elle sert de verrou (« déjà rédigé »).
    if (post.consigne == null) patch.consigne = (post.body ?? "").trim() || post.title || "—";
  }
  // Relance de la validation client dans la même écriture que la modification.
  const ecrit = await db.update(content).set({ ...(patch as any), ...champsRelanceValidation(post, patch), updatedAt: new Date() })
    // Jamais sous un post validé entre-temps (il part tel que validé).
    .where(and(eq(content.id, post.id), eq(content.userId, userId), sql`coalesce(${content.contentStatus}, '') <> 'ready'`, sql`coalesce(${content.autoPost}, false) = false`))
    .returning({ id: content.id });
  // Rien d'écrit (validé entre la lecture et l'écriture) : ni historique ni relance.
  if (ecrit.length === 0) return false;
  await journaliserChangement(userId, post, patch);
  await journaliserRelanceSiEdite(userId, post, patch);
  return true;
}
