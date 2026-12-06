// Communauté (chantier 4) : lectures pour l'écran. Tout filtre sur userId.
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { content, messagesCommunaute, type MessageCommunaute } from "@shared/schema";
import { db } from "../../db";

export const STATUTS_A_TOI = ["a_toi", "a_verifier", "fenetre_fermee"];
export const STATUTS_JOURNAL = ["reponse_en_attente", "envoi_en_cours", "repondu_naya", "masque", "annule"];
const JOURS_JOURNAL = 14;
const MAX_TOUT = 200;

export async function messagesDe(userId: string, onglet: "a_toi" | "journal" | "tout", compteId: number | null): Promise<MessageCommunaute[]> {
  const conditions = [eq(messagesCommunaute.userId, userId)];
  if (compteId != null) conditions.push(eq(messagesCommunaute.socialAccountId, compteId));
  if (onglet === "a_toi") {
    conditions.push(inArray(messagesCommunaute.statut, STATUTS_A_TOI));
    return db.select().from(messagesCommunaute).where(and(...conditions))
      .orderBy(desc(messagesCommunaute.important), desc(messagesCommunaute.recuLe));
  }
  if (onglet === "journal") {
    conditions.push(inArray(messagesCommunaute.statut, STATUTS_JOURNAL));
    conditions.push(gte(messagesCommunaute.updatedAt, new Date(Date.now() - JOURS_JOURNAL * 24 * 3600_000)));
    return db.select().from(messagesCommunaute).where(and(...conditions)).orderBy(desc(messagesCommunaute.updatedAt));
  }
  return db.select().from(messagesCommunaute).where(and(...conditions)).orderBy(desc(messagesCommunaute.recuLe)).limit(MAX_TOUT);
}

export async function legendesDe(userId: string, contentIds: number[]): Promise<Map<number, string>> {
  if (!contentIds.length) return new Map();
  const lignes = await db.select({ id: content.id, body: content.body }).from(content)
    .where(and(eq(content.userId, userId), inArray(content.id, contentIds)));
  return new Map(lignes.map((l) => [l.id, l.body.slice(0, 120)]));
}
