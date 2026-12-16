// Les jalons à afficher dans le planning, lus en trois requêtes. La route en faisait une par
// projet puis une par jalon, toutes à la fois : avec une trentaine de jalons, le pool de
// connexions était plein et chaque écran ouvert en même temps attendait (3,6 à 6,9 s le 16 déc.).
import type { MilestoneCondition, ProjectMilestone } from "@shared/schema";

export interface LecturesJalons {
  getMilestonesDeProjets(projectIds: number[], userId: string): Promise<ProjectMilestone[]>;
  getConditionsDeJalons(milestoneIds: number[]): Promise<Map<number, MilestoneCondition[]>>;
  getMilestoneTaskStats(userId: string, milestoneIds: number[]): Promise<Record<number, StatsJalon>>;
}
export interface StatsJalon { dates: string[]; done: number; total: number }

/** Verrouillés et ignorés masqués. Une lecture annexe ratée n'enlève aucun jalon de l'écran. */
export async function chargerJalonsVisibles<P extends { id: number }>(
  projets: P[], userId: string, lectures: LecturesJalons,
): Promise<{ visibles: { project: P; m: ProjectMilestone }[]; conditions: Map<number, MilestoneCondition[]>; stats: Record<number, StatsJalon> }> {
  const rate = <T>(quoi: string, defaut: T) => (e: any): T => {
    console.error(`[planning] ${quoi} des jalons :`, e?.message ?? e);
    return defaut;
  };
  const jalons = await lectures.getMilestonesDeProjets(projets.map((p) => p.id), userId).catch(rate("lecture", [] as ProjectMilestone[]));
  const visibles = projets.flatMap((project) =>
    jalons.filter((m) => m.projectId === project.id && m.status !== "locked" && m.status !== "skipped").map((m) => ({ project, m })));
  if (visibles.length === 0) return { visibles, conditions: new Map(), stats: {} };
  const ids = visibles.map((v) => v.m.id);
  const [conditions, stats] = await Promise.all([
    lectures.getConditionsDeJalons(ids).catch(rate("conditions", new Map<number, MilestoneCondition[]>())),
    lectures.getMilestoneTaskStats(userId, ids).catch(rate("avancement", {} as Record<number, StatsJalon>)),
  ]);
  return { visibles, conditions, stats };
}
