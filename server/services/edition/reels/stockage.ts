// Les Reels de L'édito : la base. Un Reel par sujet, jamais supprimé.
import { and, desc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { db } from "../../../db";
import { content, editions, mediaLibrary, reelsEdito, sujetsEdition, type Edition, type ReelEdito, type SujetEdition } from "@shared/schema";
import type { DossierReel, EtatReel } from "@shared/edition";
import { sain } from "../texte-sain";

const DEMANDES_MAX = 20;

export const reelsDans = (userId: string, etats: EtatReel[]): Promise<ReelEdito[]> =>
  db.select().from(reelsEdito).where(and(eq(reelsEdito.userId, userId), inArray(reelsEdito.etat, etats))).orderBy(reelsEdito.id);

export async function reelDe(userId: string, id: number): Promise<ReelEdito | null> {
  const [r] = await db.select().from(reelsEdito).where(and(eq(reelsEdito.id, id), eq(reelsEdito.userId, userId)));
  return r ?? null;
}

export async function editionPar(id: number): Promise<Edition | null> {
  const [e] = await db.select().from(editions).where(eq(editions.id, id));
  return e ?? null;
}

export async function sujetPar(id: number): Promise<SujetEdition | null> {
  const [s] = await db.select().from(sujetsEdition).where(eq(sujetsEdition.id, id));
  return s ?? null;
}

export async function creerReels(userId: string, projectId: number, sujets: Pick<SujetEdition, "id" | "jour">[]): Promise<void> {
  if (sujets.length) await db.insert(reelsEdito).values(sujets.map((s) => ({ userId, projectId, sujetId: s.id, jour: s.jour }))).onConflictDoNothing();
}

/** Les textes sans caractère qui casse la base ; les dates restent des dates. */
export const propre = (patch: Partial<ReelEdito>): Partial<ReelEdito> =>
  Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined).map(([k, v]) => [k, v === null || v instanceof Date ? v : sain(v)]));

/** Écrit seulement si le Reel n'a pas bougé depuis sa lecture : même état, même texte, même légende, mêmes demandes, pas d'envoi en cours. */
export async function majReel(r: ReelEdito, patch: Partial<ReelEdito>): Promise<boolean> {
  const l = await db.update(reelsEdito).set({ ...propre(patch), updatedAt: new Date() }).where(and(
    eq(reelsEdito.id, r.id), eq(reelsEdito.etat, r.etat), eq(reelsEdito.versionTexte, r.versionTexte), eq(reelsEdito.legende, r.legende), eq(reelsEdito.postStatus, r.postStatus),
    sql`jsonb_array_length(${reelsEdito.demandes}) = ${r.demandes.length}`,
  )).returning({ id: reelsEdito.id });
  return l.length > 0;
}

export async function rangerDossier(sujetId: number, dossier: DossierReel): Promise<void> {
  await db.update(sujetsEdition).set({ dossier: sain(dossier), updatedAt: new Date() }).where(eq(sujetsEdition.id, sujetId));
}

/** Ses dernières demandes, de la plus ancienne à la plus récente. */
export async function demandesRecentes(userId: string, genre: "texte" | "video"): Promise<string[]> {
  const l = await db.select({ demandes: reelsEdito.demandes }).from(reelsEdito)
    .where(and(eq(reelsEdito.userId, userId), gte(sql`jsonb_array_length(${reelsEdito.demandes})`, 1))).orderBy(desc(reelsEdito.updatedAt)).limit(40);
  return l.flatMap((x) => x.demandes).filter((x) => x.genre !== (genre === "texte" ? "video" : "texte"))
    .sort((a, b) => a.le.localeCompare(b.le)).map((x) => x.texte).slice(-DEMANDES_MAX);
}

// ─── Le montage ──────────────────────────────────────────────────────────────

export async function reserverReels(userId: string, ids: number[], jusqua: Date, maintenant: Date): Promise<number[]> {
  const libre = or(eq(reelsEdito.etat, "a_monter"), and(eq(reelsEdito.etat, "en_montage"), lte(reelsEdito.reserveJusqua, maintenant)));
  const l = await db.update(reelsEdito).set({ etat: "en_montage", reserveJusqua: jusqua, updatedAt: maintenant })
    .where(and(eq(reelsEdito.userId, userId), inArray(reelsEdito.id, ids), libre)).returning({ id: reelsEdito.id });
  return l.map((x) => x.id);
}

export async function urlMedia(id: number): Promise<string | null> {
  const [m] = await db.select({ url: mediaLibrary.url }).from(mediaLibrary).where(eq(mediaLibrary.id, id));
  return m?.url ?? null;
}

export async function rangerVideo(userId: string, projectId: number, f: { url: string; nom: string; type: string; taille: number; dureeS: number }): Promise<number> {
  const [deja] = await db.select({ id: mediaLibrary.id }).from(mediaLibrary).where(and(eq(mediaLibrary.userId, userId), eq(mediaLibrary.url, f.url)));
  if (deja) return deja.id;
  const [m] = await db.insert(mediaLibrary).values({
    userId, projectId, filename: f.nom, originalName: f.nom, mimeType: f.type, size: f.taille, url: f.url, duration: Math.round(f.dureeS), folder: "edito",
  }).returning({ id: mediaLibrary.id });
  return m.id;
}

/** La vidéo d'un Reel de L'édito ne se supprime pas de la médiathèque. */
export async function mediaDansUnReel(userId: string, mediaId: number): Promise<boolean> {
  return (await db.select({ id: reelsEdito.id }).from(reelsEdito).where(and(eq(reelsEdito.userId, userId), eq(reelsEdito.mediaId, mediaId))).limit(1)).length > 0;
}

// ─── L'écran et le départ ────────────────────────────────────────────────────

export const reelsDeSujets = (userId: string, sujetIds: number[]): Promise<ReelEdito[]> =>
  sujetIds.length ? db.select().from(reelsEdito).where(and(eq(reelsEdito.userId, userId), inArray(reelsEdito.sujetId, sujetIds))) : Promise.resolve([]);

/** Tous ceux qui ne sont ni publiés ni arrêtés, avec leur sujet ; un mois au plus. */
export async function reelsOuverts(userId: string): Promise<{ r: ReelEdito; s: SujetEdition }[]> {
  const depuis = new Date(Date.now() - 31 * 86_400_000);
  return db.select({ r: reelsEdito, s: sujetsEdition }).from(reelsEdito).innerJoin(sujetsEdition, eq(sujetsEdition.id, reelsEdito.sujetId))
    .where(and(eq(reelsEdito.userId, userId), gte(reelsEdito.updatedAt, depuis), sql`${reelsEdito.etat} not in ('publie', 'arrete')`)).orderBy(reelsEdito.jour, sujetsEdition.rang);
}

export async function urlsMedias(ids: number[]): Promise<Map<number, string>> {
  const l = ids.length ? await db.select({ id: mediaLibrary.id, url: mediaLibrary.url }).from(mediaLibrary).where(inArray(mediaLibrary.id, ids)) : [];
  return new Map(l.map((m) => [m.id, m.url]));
}

/** Les heures déjà prises sur l'Instagram du projet : ses Reels validés et ses posts validés, programmés ou publiés. */
export async function heuresPrises(userId: string, projectId: number, maintenant: Date): Promise<Date[]> {
  const depuis = new Date(maintenant.getTime() - 3_600_000);
  const [reels, posts] = await Promise.all([
    db.select({ le: reelsEdito.prevuLe }).from(reelsEdito).where(and(eq(reelsEdito.userId, userId), eq(reelsEdito.projectId, projectId), inArray(reelsEdito.etat, ["valide", "publie"]), gte(reelsEdito.prevuLe, depuis))),
    db.select({ le: content.scheduledFor }).from(content).where(and(
      eq(content.userId, userId), eq(content.projectId, projectId), sql`lower(${content.platform}) = 'instagram'`, isNull(content.supprimeLe), gte(content.scheduledFor, depuis),
      sql`(${content.contentStatus} = 'ready' or ${content.autoPost} or ${content.postStatus} = 'posted' or coalesce(${content.origine}, '') like 'metricool%')`,
    )),
  ]);
  return [...reels, ...posts].flatMap((x) => x.le ?? []);
}
