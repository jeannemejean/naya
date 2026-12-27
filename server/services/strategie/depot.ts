// Le seul fichier qui lit et écrit la table `strategies`. Toute requête porte le userId.
import { and, desc, eq } from "drizzle-orm";
import { strategies, type InsertStrategie, type Strategie } from "@shared/schema";
import { db } from "../../db";

export type ChampsStrategie = Partial<Omit<InsertStrategie, "id" | "userId" | "projectId">>;

const du = (userId: string, projectId: number, statut: "brouillon" | "en_cours" | "conclue") =>
  and(eq(strategies.userId, userId), eq(strategies.projectId, projectId), eq(strategies.statut, statut));

export async function enCours(userId: string, projectId: number): Promise<Strategie | null> {
  return (await db.select().from(strategies).where(du(userId, projectId, "en_cours")))[0] ?? null;
}
export async function brouillon(userId: string, projectId: number): Promise<Strategie | null> {
  return (await db.select().from(strategies).where(du(userId, projectId, "brouillon")))[0] ?? null;
}
/** La plus récente d'abord. */
export const conclues = (userId: string, projectId: number): Promise<Strategie[]> =>
  db.select().from(strategies).where(du(userId, projectId, "conclue")).orderBy(desc(strategies.conclueLe), desc(strategies.id));
export const duProjet = (userId: string, projectId: number): Promise<Strategie[]> =>
  db.select().from(strategies).where(and(eq(strategies.userId, userId), eq(strategies.projectId, projectId))).orderBy(desc(strategies.conclueLe), desc(strategies.id));
export const duCompte = (userId: string): Promise<Strategie[]> => db.select().from(strategies).where(eq(strategies.userId, userId));
export async function lire(userId: string, id: number): Promise<Strategie | null> {
  return (await db.select().from(strategies).where(and(eq(strategies.id, id), eq(strategies.userId, userId))))[0] ?? null;
}

/** Vrai si la ligne a été écrite ; faux si le projet a déjà une stratégie (ou un brouillon) de ce statut. */
export async function inserer(s: InsertStrategie): Promise<Strategie | null> {
  return (await db.insert(strategies).values(s).onConflictDoNothing().returning())[0] ?? null;
}
/** Un brouillon devient la stratégie en cours. null : un autre geste l'a déjà posée. */
export async function passerEnCours(id: number, userId: string, champs: ChampsStrategie): Promise<Strategie | null> {
  return (await db.update(strategies).set({ ...champs, statut: "en_cours", updatedAt: new Date() })
    .where(and(eq(strategies.id, id), eq(strategies.userId, userId), eq(strategies.statut, "brouillon"))).returning())[0] ?? null;
}
/** null : un autre geste l'a déjà conclue. */
export async function conclure(id: number, userId: string, champs: ChampsStrategie): Promise<Strategie | null> {
  return (await db.update(strategies).set({ ...champs, statut: "conclue", updatedAt: new Date() })
    .where(and(eq(strategies.id, id), eq(strategies.userId, userId), eq(strategies.statut, "en_cours"))).returning())[0] ?? null;
}
export async function maj(id: number, userId: string, champs: ChampsStrategie): Promise<Strategie | null> {
  return (await db.update(strategies).set({ ...champs, updatedAt: new Date() })
    .where(and(eq(strategies.id, id), eq(strategies.userId, userId))).returning())[0] ?? null;
}
