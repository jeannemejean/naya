// Les Reels de L'édito : la base. Un Reel par sujet, jamais supprimé.
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { db } from "../../../db";
import { editions, reelsEdito, sujetsEdition, type Edition, type ReelEdito, type SujetEdition } from "@shared/schema";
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

/** Écrit seulement si le Reel n'a pas bougé depuis sa lecture : même état, même texte, mêmes demandes. */
export async function majReel(r: ReelEdito, patch: Partial<ReelEdito>): Promise<boolean> {
  const l = await db.update(reelsEdito).set({ ...sain(patch), updatedAt: new Date() }).where(and(
    eq(reelsEdito.id, r.id), eq(reelsEdito.etat, r.etat), eq(reelsEdito.versionTexte, r.versionTexte), sql`jsonb_array_length(${reelsEdito.demandes}) = ${r.demandes.length}`,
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
