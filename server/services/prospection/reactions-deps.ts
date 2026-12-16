/** Ce qu'un prospect a aimé ou commenté (relevé d'engagement) : lecture pour le Suivi de sa fiche. */
import { and, desc, eq, ne } from "drizzle-orm";
import { db } from "../../db";
import { engagementPersonnes, engagementPosts } from "@shared/schema";
import type { ReactionProspect } from "./suivi";

/** Le premier passage (« ancien ») est une photo : sa date n'est pas celle de la réaction, on ne la montre pas. */
export async function reactionsDuProspect(userId: string, leadId: number): Promise<ReactionProspect[]> {
  const l = await db.select({
    genre: engagementPersonnes.reaction, compte: engagementPersonnes.compte, reseau: engagementPersonnes.reseau,
    le: engagementPersonnes.updatedAt, idee: engagementPersonnes.postIdee, texte: engagementPosts.texte,
  }).from(engagementPersonnes)
    .leftJoin(engagementPosts, and(eq(engagementPosts.userId, engagementPersonnes.userId), eq(engagementPosts.cle, engagementPersonnes.postCle)))
    .where(and(eq(engagementPersonnes.userId, userId), eq(engagementPersonnes.leadId, leadId), ne(engagementPersonnes.statut, "ancien")))
    .orderBy(desc(engagementPersonnes.updatedAt));
  return l.flatMap((r) => (r.le ? [{ ...r, le: r.le } as ReactionProspect] : []));
}
