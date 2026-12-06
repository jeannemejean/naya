// Atelier v2 (spec 2026-12-06-atelier-board, objectif 2) : la tuile « Contenus à produire »,
// sources de la semaine sur le plafond du budget. PUR.
import { budgetValide, plafondDeLaSemaine, sourcesDeLaSemaine } from "../campagne/budget/budget";

type PostBudget = { projectId: number | null; scheduledFor: Date | string | null; sourceId: number | null; platform: string | null };

/** null quand aucun projet filtré n'a de budget valide : la tuile est masquée. */
export function budgetDeLaSemaine(
  projets: { id: number; budget: unknown; essaiEnCours: boolean; enLancement?: boolean }[],
  posts: PostBudget[],
  lundi: string,
  projet: number | "tout",
): { sources: number; plafond: number } | null {
  const retenus = projets.filter((p) => (projet === "tout" || p.id === projet) && budgetValide(p.budget));
  if (retenus.length === 0) return null;
  let sources = 0, plafond = 0;
  for (const p of retenus) {
    sources += sourcesDeLaSemaine(posts.filter((x) => x.projectId === p.id), lundi);
    plafond += plafondDeLaSemaine(p.budget as { habituel: number; max: number }, { enLancement: p.enLancement === true, essaiEnCours: p.essaiEnCours });
  }
  return { sources, plafond };
}

type TacheLue = { id: number; contentId: number | null; title: string | null; completed: boolean | null };
type Video = { tourner: { id: number; completed: boolean } | null; monter: { id: number; completed: boolean } | null };

/** Les tâches « Tourner — … » / « Monter — … » de chaque post ; une tâche ouverte l'emporte sur une faite. */
export function tachesVideoParPost(taches: TacheLue[]): Map<number, Video> {
  const m = new Map<number, Video>();
  for (const t of taches) {
    if (t.contentId == null) continue;
    const titre = t.title ?? "";
    const cle = titre.startsWith("Tourner — ") ? "tourner" : titre.startsWith("Monter — ") ? "monter" : null;
    if (!cle) continue;
    const v = m.get(t.contentId) ?? { tourner: null, monter: null };
    const actuelle = v[cle];
    if (!actuelle || (actuelle.completed && !t.completed)) v[cle] = { id: t.id, completed: t.completed === true };
    m.set(t.contentId, v);
  }
  return m;
}
