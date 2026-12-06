// Règles de contenu en base (spec 2026-12-06). Tout filtre sur userId.
import { and, asc, eq, isNull, or } from "drizzle-orm";
import { reglesContenu } from "@shared/schema";
import { db } from "../../db";
import { normaliserTexte, type Regle, type Sens } from "./pur";

const versRegle = (l: typeof reglesContenu.$inferSelect): Regle => ({
  id: l.id, projectId: l.projectId ?? null, texte: l.texte, sens: l.sens === "eviter" ? "eviter" : "suivre", source: l.source,
});

const portee = (projectId: number | null) =>
  projectId == null ? isNull(reglesContenu.projectId) : eq(reglesContenu.projectId, projectId);

/** Les règles qui s'appliquent à un contenu du projet : les siennes et celles de toutes les marques. */
export async function reglesActives(userId: string, projectId: number | null): Promise<Regle[]> {
  const lignes = await db.select().from(reglesContenu).where(and(
    eq(reglesContenu.userId, userId), eq(reglesContenu.statut, "active"),
    projectId == null ? isNull(reglesContenu.projectId) : or(eq(reglesContenu.projectId, projectId), isNull(reglesContenu.projectId)),
  )).orderBy(asc(reglesContenu.id));
  return lignes.map(versRegle);
}

/** Les règles d'une portée exacte (un projet, ou « toutes mes marques »). */
export async function reglesDuProjet(userId: string, projectId: number | null): Promise<Regle[]> {
  const lignes = await db.select().from(reglesContenu)
    .where(and(eq(reglesContenu.userId, userId), eq(reglesContenu.statut, "active"), portee(projectId)))
    .orderBy(asc(reglesContenu.id));
  return lignes.map(versRegle);
}

export async function regleDe(userId: string, id: number): Promise<Regle | null> {
  const [l] = await db.select().from(reglesContenu)
    .where(and(eq(reglesContenu.id, id), eq(reglesContenu.userId, userId), eq(reglesContenu.statut, "active")));
  return l ? versRegle(l) : null;
}

export async function creerRegle(
  userId: string, r: { projectId: number | null; texte: string; sens: Sens; source: string; sourceRef?: string | null },
): Promise<Regle> {
  const [l] = await db.insert(reglesContenu).values({
    userId, projectId: r.projectId, texte: normaliserTexte(r.texte), sens: r.sens, source: r.source, sourceRef: r.sourceRef ?? null,
  }).returning();
  return versRegle(l);
}

export async function modifierRegle(userId: string, id: number, texte: string): Promise<boolean> {
  const l = await db.update(reglesContenu).set({ texte: normaliserTexte(texte), updatedAt: new Date() })
    .where(and(eq(reglesContenu.id, id), eq(reglesContenu.userId, userId), eq(reglesContenu.statut, "active"))).returning({ id: reglesContenu.id });
  return l.length > 0;
}

export async function retirerRegle(userId: string, id: number): Promise<boolean> {
  const l = await db.update(reglesContenu).set({ statut: "retiree", updatedAt: new Date() })
    .where(and(eq(reglesContenu.id, id), eq(reglesContenu.userId, userId), eq(reglesContenu.statut, "active"))).returning({ id: reglesContenu.id });
  return l.length > 0;
}

/** Toutes les règles actives de l'utilisatrice, toutes portées confondues (affichage). */
export async function toutesReglesActives(userId: string): Promise<Regle[]> {
  const lignes = await db.select().from(reglesContenu)
    .where(and(eq(reglesContenu.userId, userId), eq(reglesContenu.statut, "active"))).orderBy(asc(reglesContenu.id));
  return lignes.map(versRegle);
}
