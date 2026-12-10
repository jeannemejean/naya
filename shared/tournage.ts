// La séance de tournage (10 déc. 2026) : en ouvrant sa tâche « Tournage Reels », Jeanne voit les
// scripts des prochains Reels à tourner, 3 par séance. PUR.
// À tourner = un Reel de Naya (pas Metricool), pas publié, pas à la corbeille, avec un script, dont
// la tâche « Tourner — … » n'est pas cochée (ou n'existe pas encore). Le projet de la tâche d'abord,
// puis les autres ; dans chaque groupe, la date de sortie la plus proche d'abord.

export const REELS_PAR_SEANCE = 3;
export const PREFIXE_TOURNER = "Tourner — ";

export interface ReelLu { id: number; titre: string; projectId: number | null; scheduledFor: string | null; script: string }
export interface ReelATourner extends ReelLu { tacheTournerId: number | null }

export const estTacheDeTournage = (t: { title?: string | null; ritualId?: number | null }) =>
  t.ritualId != null && /tournage/i.test(t.title ?? "");

export function reelsATourner(
  reels: ReelLu[], tachesTourner: { id: number; contentId: number | null; completed: boolean }[],
  projetTache: number | null, max = REELS_PAR_SEANCE,
): ReelATourner[] {
  const parReel = new Map<number, { id: number; completed: boolean }[]>();
  for (const t of tachesTourner) if (t.contentId != null) parReel.set(t.contentId, [...(parReel.get(t.contentId) ?? []), t]);
  const quand = (r: ReelLu) => (r.scheduledFor ? Date.parse(r.scheduledFor) : Number.POSITIVE_INFINITY);
  return reels
    .filter((r) => r.script.trim() && !(parReel.get(r.id) ?? []).some((t) => t.completed))
    .sort((a, b) => Number(b.projectId === projetTache && projetTache != null) - Number(a.projectId === projetTache && projetTache != null)
      || quand(a) - quand(b) || a.id - b.id)
    .slice(0, max)
    .map((r) => ({ ...r, tacheTournerId: (parReel.get(r.id) ?? []).find((t) => !t.completed)?.id ?? null }));
}
