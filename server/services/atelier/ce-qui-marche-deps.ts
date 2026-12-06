// Atelier v2, « Ce qui marche » et bilans d'essai : lectures réelles. Tout porte le userId.
import { and, eq, gte, isNull, lte } from "drizzle-orm";
import { db } from "../../db";
import { content } from "@shared/schema";
import { storage } from "../../storage";
import type { PostNaya } from "./ce-qui-marche";

const JOUR = 86400000;

/** Les posts de Naya du projet prévus ou publiés sur les 31 derniers jours (rapprochement Metricool). */
export async function postsNaya(userId: string, projectId: number, maintenant = new Date()): Promise<PostNaya[]> {
  const lignes = await db.select({
    id: content.id, platform: content.platform, postFormat: content.postFormat, pillar: content.pillar,
    essaiId: content.essaiId, scheduledFor: content.scheduledFor, publishedAt: content.publishedAt, body: content.body,
  }).from(content).where(and(
    eq(content.userId, userId), eq(content.projectId, projectId), isNull(content.supprimeLe),
    gte(content.scheduledFor, new Date(maintenant.getTime() - 31 * JOUR)), lte(content.scheduledFor, maintenant),
  ));
  return lignes.filter((l) => l.scheduledFor).map((l) => ({
    id: l.id, platform: l.platform ?? "", postFormat: l.postFormat ?? null, pillar: l.pillar ?? null, essaiId: l.essaiId ?? null,
    scheduledFor: new Date(l.publishedAt ?? l.scheduledFor!).toISOString(), body: l.body ?? "",
  }));
}

export async function masques(userId: string): Promise<Record<string, string>> {
  const p = await storage.getUserPreferences(userId);
  const m = (p as any)?.constatsMasques;
  return m && typeof m === "object" && !Array.isArray(m) ? m : {};
}

export async function masquer(userId: string, cle: string, jusqua: string): Promise<void> {
  const actuels = await masques(userId);
  await storage.upsertUserPreferences(userId, { constatsMasques: { ...actuels, [cle]: jusqua } });
}
