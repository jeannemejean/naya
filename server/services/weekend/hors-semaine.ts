// Les projets passés au week-end, vus par les automatismes de semaine (spec 2026-12-29).
import { and, eq, inArray } from "drizzle-orm";
import { projects, tasks } from "@shared/schema";
import { db } from "../../db";
import { prepareEnSemaine } from "./projet";

export async function projetsDuWeekend(userId: string): Promise<Set<number>> {
  return new Set((await db.select({ id: projects.id }).from(projects)
    .where(and(eq(projects.userId, userId), eq(projects.seFaitLeWeekend, true)))).map((p) => p.id));
}

/**
 * Une génération demandée : les projets du week-end à laisser de côté. Aucun quand elle demande un
 * projet précis. `rien` : aucun projet ne se prépare en semaine, l'IA n'a rien à écrire.
 */
export async function horsDeLaSemaine(userId: string, projetDemande: number | null | undefined): Promise<{ weekend: Set<number>; rien: boolean }> {
  if (projetDemande) return { weekend: new Set(), rien: false };
  const lignes = await db.select({ id: projects.id, projectStatus: projects.projectStatus, seFaitLeWeekend: projects.seFaitLeWeekend })
    .from(projects).where(eq(projects.userId, userId));
  const weekend = new Set(lignes.filter((p) => p.seFaitLeWeekend).map((p) => p.id));
  return { weekend, rien: weekend.size > 0 && !lignes.some(prepareEnSemaine) };
}

/**
 * Elle arrête ou relance elle-même un créneau rangé avec son projet : la mémoire n'en décide plus.
 * Arrêté, ses séances rangées en sortent aussi : éteindre ne les fera pas revenir.
 */
export async function oublierRituel(userId: string, ritualId: number, o: { arrete: boolean }): Promise<void> {
  await db.transaction(async (tx) => {
    const lignes = await tx.select({ id: projects.id, memoire: projects.weekendMemoire }).from(projects)
      .where(and(eq(projects.userId, userId), eq(projects.seFaitLeWeekend, true))).for("update");
    for (const { id, memoire: m } of lignes) {
      if (!m) continue;
      const seances = new Set(o.arrete && m.taches.length ? (await tx.select({ id: tasks.id }).from(tasks)
        .where(and(eq(tasks.userId, userId), eq(tasks.ritualId, ritualId), inArray(tasks.id, m.taches)))).map((t) => t.id) : []);
      if (seances.size === 0 && !m.rituels.includes(ritualId)) continue;
      await tx.update(projects).set({ weekendMemoire: { ...m, taches: m.taches.filter((t) => !seances.has(t)), rituels: m.rituels.filter((r) => r !== ritualId) } })
        .where(and(eq(projects.id, id), eq(projects.userId, userId)));
    }
  });
}
