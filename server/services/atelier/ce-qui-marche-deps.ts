// Atelier v2, « Ce qui marche » et bilans d'essai : lectures réelles. Tout porte le userId.
import { and, eq, gte, isNull, lte, or } from "drizzle-orm";
import { db } from "../../db";
import type { PropositionVue } from "@shared/agent";
import { content, reglesContenu } from "@shared/schema";
import { depot } from "../agent/depot";
import { storage } from "../../storage";
import type { PostNaya } from "./ce-qui-marche";

const JOUR = 86400000;

/** Les posts de Naya du projet prévus ou publiés sur les derniers jours, 31 par défaut (rapprochement Metricool). */
export async function postsNaya(userId: string, projectId: number, maintenant = new Date(), jours = 31): Promise<PostNaya[]> {
  const lignes = await db.select({
    id: content.id, platform: content.platform, postFormat: content.postFormat, pillar: content.pillar,
    essaiId: content.essaiId, scheduledFor: content.scheduledFor, publishedAt: content.publishedAt, body: content.body,
  }).from(content).where(and(
    eq(content.userId, userId), eq(content.projectId, projectId), isNull(content.supprimeLe),
    gte(content.scheduledFor, new Date(maintenant.getTime() - jours * JOUR)), lte(content.scheduledFor, maintenant),
  ));
  return lignes.filter((l) => l.scheduledFor).map((l) => ({
    id: l.id, platform: l.platform ?? "", postFormat: l.postFormat ?? null, pillar: l.pillar ?? null, essaiId: l.essaiId ?? null,
    scheduledFor: new Date(l.publishedAt ?? l.scheduledFor!).toISOString(), prevuLe: new Date(l.scheduledFor!).toISOString(), body: l.body ?? "",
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

/** Les règles de contenu actives qui valent pour ce projet (les siennes et celles de toutes les marques). */
export async function reglesRetenues(userId: string, projectId: number): Promise<{ texte: string; sourceRef: string | null }[]> {
  return db.select({ texte: reglesContenu.texte, sourceRef: reglesContenu.sourceRef }).from(reglesContenu).where(and(
    eq(reglesContenu.userId, userId), eq(reglesContenu.statut, "active"), eq(reglesContenu.portee, "contenu"),
    or(eq(reglesContenu.projectId, projectId), isNull(reglesContenu.projectId)),
  ));
}

/** La règle proposée depuis ce constat et pas encore répondue (écran rechargé avant de répondre), ou null. */
export async function propositionEnAttente(
  userId: string, projectId: number, estLaMeme: (r: { texte: string; sourceRef: string | null }) => boolean, maintenant = new Date(),
): Promise<PropositionVue | null> {
  for (const p of await depot.propositionsEnAttente(userId, ["retenir_regle"], maintenant)) {
    const a = (p.arguments ?? {}) as { projetId?: number | null; texte?: unknown; sourceRef?: unknown; portee?: string };
    if ((a.projetId ?? null) !== projectId || a.portee === "communaute" || typeof a.texte !== "string") continue;
    if (!estLaMeme({ texte: a.texte, sourceRef: typeof a.sourceRef === "string" ? a.sourceRef : null })) continue;
    return { id: p.id, resume: a.texte, changements: (p.changements ?? []) as PropositionVue["changements"], expireA: new Date(p.expireA).toISOString() };
  }
  return null;
}
