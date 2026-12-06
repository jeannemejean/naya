// Atelier v2 (spec 2026-12-06-atelier-board) : lectures de la semaine enrichie. Tout porte le userId.
import { and, count, eq, gte, inArray, isNotNull, isNull, like, or } from "drizzle-orm";
import { db } from "../../db";
import { content, essais, projects, tasks } from "@shared/schema";
import { budgetValide } from "../campagne/budget/budget";
import { campagnesDeLaSemaine } from "../campagne/budget/ecrire-semaine";
import { depsSemaine } from "../campagne/budget/ecrire-semaine-deps";
import { semaineDeCampagne } from "../campagne/budget/pieces";
import { parisTodayString } from "../../utils/timezone";
import { budgetDeLaSemaine } from "./chiffres";

const JOUR = 86400000;
const plus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);

export async function tachesVideo(userId: string, contentIds: number[]) {
  if (contentIds.length === 0) return [];
  return db.select({ id: tasks.id, contentId: tasks.contentId, title: tasks.title, completed: tasks.completed }).from(tasks)
    .where(and(eq(tasks.userId, userId), inArray(tasks.contentId, contentIds), isNull(tasks.archivedAt),
      or(like(tasks.title, "Tourner — %"), like(tasks.title, "Monter — %"))));
}

/** Un essai en cours occupe la semaine `lundi` (3 semaines à partir de `lundiDebut`). */
const essaiCetteSemaine = (e: { lundiDebut: string | null; semaines: number }, lundi: string) =>
  !!e.lundiDebut && lundi >= e.lundiDebut && lundi < plus(e.lundiDebut, 7 * e.semaines);

type PostSemaine = { projectId: number | null; scheduledFor: Date | string | null; sourceId: number | null; platform: string | null };

export async function contexteV2(userId: string, semaine: string, posts: PostSemaine[]) {
  const debutMois = parisTodayString(new Date()).slice(0, 8) + "01";
  const [lesProjets, enCours, publies] = await Promise.all([
    db.select({ id: projects.id, nom: projects.name, budget: projects.budgetProduction }).from(projects).where(eq(projects.userId, userId)),
    db.select({ projectId: essais.projectId, lundiDebut: essais.lundiDebut, semaines: essais.semaines }).from(essais)
      .where(and(eq(essais.userId, userId), eq(essais.statut, "en_cours"))),
    db.select({ projectId: content.projectId, n: count() }).from(content)
      .where(and(eq(content.userId, userId), isNotNull(content.publishedAt), gte(content.publishedAt, new Date(`${debutMois}T00:00:00Z`))))
      .groupBy(content.projectId),
  ]);
  const avecPosts = new Set(posts.map((p) => p.projectId));
  const budgets: { projectId: number; sources: number; plafond: number }[] = [];
  for (const p of lesProjets) {
    if (!budgetValide(p.budget)) continue;
    const campagnes = campagnesDeLaSemaine(await depsSemaine.campagnesActives(userId, p.id), semaine);
    const enLancement = campagnes.some((c) => [1, 2].includes(semaineDeCampagne(c.startDate, semaine)));
    const essaiEnCours = enCours.some((e) => e.projectId === p.id && essaiCetteSemaine({ lundiDebut: e.lundiDebut ? String(e.lundiDebut) : null, semaines: e.semaines }, semaine));
    const b = budgetDeLaSemaine([{ id: p.id, budget: p.budget, essaiEnCours, enLancement }], posts, semaine, p.id);
    if (b) budgets.push({ projectId: p.id, ...b });
  }
  return {
    budgets,
    publiesParProjet: publies.map((r) => ({ projectId: r.projectId ?? null, n: Number(r.n) })),
    projets: lesProjets.filter((p) => avecPosts.has(p.id) || budgetValide(p.budget))
      .map((p) => ({ id: p.id, nom: p.nom, budget: budgetValide(p.budget) ? p.budget : null })),
  };
}
