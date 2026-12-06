// Les essais (« Tes envies ») en base. Toute lecture et écriture porte le userId.
import { and, count, desc, eq, inArray, isNull, ne, or } from "drizzle-orm";
import { db } from "../../db";
import { content, essais, projectStrategyProfiles, projects, socialAccounts, type Essai, type InsertEssai } from "@shared/schema";

/** Les essais (sauf annulés), chacun avec le nombre de posts que l'écriture de la semaine lui a posés. */
export async function essaisDe(userId: string, projectId: number | null): Promise<(Essai & { postsPlaces: number })[]> {
  const liste = await db.select().from(essais).where(and(
    eq(essais.userId, userId), ne(essais.statut, "annule"),
    ...(projectId != null ? [eq(essais.projectId, projectId)] : []),
  )).orderBy(desc(essais.createdAt));
  if (liste.length === 0) return [];
  const places = await db.select({ essaiId: content.essaiId, n: count() }).from(content)
    .where(and(eq(content.userId, userId), inArray(content.essaiId, liste.map((e) => e.id)))).groupBy(content.essaiId);
  const parEssai = new Map(places.map((p) => [p.essaiId, Number(p.n)]));
  return liste.map((e) => ({ ...e, postsPlaces: parEssai.get(e.id) ?? 0 }));
}

export async function essaiDe(userId: string, id: number): Promise<Essai | null> {
  const [e] = await db.select().from(essais).where(and(eq(essais.userId, userId), eq(essais.id, id)));
  return e ?? null;
}

export async function creerEssai(e: InsertEssai): Promise<Essai> {
  const [cree] = await db.insert(essais).values(e).returning();
  return cree;
}

/** Ne modifie que si l'essai est encore au statut attendu ; vrai si écrit. */
export async function majEssai(userId: string, id: number, attendu: string, patch: Partial<InsertEssai>): Promise<boolean> {
  const r = await db.update(essais).set({ ...patch, updatedAt: new Date() })
    .where(and(eq(essais.userId, userId), eq(essais.id, id), eq(essais.statut, attendu))).returning({ id: essais.id });
  return r.length > 0;
}

export async function essaisAuStatut(userId: string, statuts: string[]): Promise<Essai[]> {
  return db.select().from(essais).where(and(eq(essais.userId, userId), inArray(essais.statut, statuts)));
}

export async function projetDe(userId: string, projectId: number): Promise<{ id: number; nom: string; budget: unknown } | null> {
  const [p] = await db.select({ id: projects.id, nom: projects.name, budget: projects.budgetProduction }).from(projects)
    .where(and(eq(projects.userId, userId), eq(projects.id, projectId)));
  return p ?? null;
}

export async function piliersDe(projectId: number): Promise<string[]> {
  const [s] = await db.select({ p: projectStrategyProfiles.contentPillars }).from(projectStrategyProfiles)
    .where(eq(projectStrategyProfiles.projectId, projectId));
  return (s?.p ?? []).filter((x): x is string => typeof x === "string" && x.trim().length > 0);
}

/** Les réseaux des comptes du projet, et ceux des comptes sans projet (communs à ses marques). */
export async function reseauxDe(userId: string, projectId: number): Promise<string[]> {
  const lignes = await db.select({ platform: socialAccounts.platform }).from(socialAccounts)
    .where(and(eq(socialAccounts.userId, userId), eq(socialAccounts.isActive, true),
      or(eq(socialAccounts.projectId, projectId), isNull(socialAccounts.projectId))));
  return Array.from(new Set(lignes.map((l) => l.platform.toLowerCase())));
}
