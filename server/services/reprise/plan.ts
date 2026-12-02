// Reprise des tâches du plan à rebours (spec 2026-12-02, §2 « Quand la réalité s'écarte du plan »).
// Une tâche critique ratée ne passe jamais par l'IA (décision 5) : elle revient en tête du jour
// ouvré suivant, et ce qui en dépend passe derrière elle. Une occurrence de levier ratée est un
// retard de cadence (étalé, voir l'étalement). Tout le reste suit la reprise ordinaire.

const RE_OCCURRENCE = /^[^|]+\|\d{4}-\d{2}-\d{2}$/;

export type GenrePlan = "critique" | { cadence: { planId: number; noeud: string } } | null;

/** PURE. */
export function genrePlan(t: { source?: string | null; critique?: boolean | null; actionData?: unknown }): GenrePlan {
  if (t.critique) return "critique";
  const a = t.actionData as { planId?: unknown; noeud?: unknown; cle?: unknown } | null | undefined;
  if (t.source === "plan_rebours" && typeof a?.cle === "string" && RE_OCCURRENCE.test(a.cle)
    && typeof a.planId === "number" && typeof a.noeud === "string") {
    return { cadence: { planId: a.planId, noeud: a.noeud } };
  }
  return null;
}

/**
 * PURE. Les tâches ouvertes qui dépendent (transitivement) d'un prérequis remis, et qui sont prévues
 * au plus tard le jour où il sera fait : elles passent après leur prérequis direct.
 */
export function dependantsAPousser(
  aretes: { taskId: number; dependsOnTaskId: number }[],
  prerequis: Map<number, string>,
  aVenir: { id: number; scheduledDate: string | null; completed?: boolean | null; archivedAt?: unknown }[],
  jourMax: Map<number, string>,
): { id: number; apres: string }[] {
  const parId = new Map(aVenir.map((t) => [t.id, t]));
  const cles = new Map(prerequis);
  const jours = new Map(jourMax);
  const res: { id: number; apres: string }[] = [];
  const file = [...prerequis.keys()];
  while (file.length) {
    const p = file.shift()!;
    for (const a of aretes) {
      if (a.dependsOnTaskId !== p || cles.has(a.taskId)) continue;
      const t = parId.get(a.taskId);
      const max = jours.get(p);
      if (!t || t.completed || t.archivedAt || !t.scheduledDate || !max || t.scheduledDate > max) continue;
      res.push({ id: t.id, apres: cles.get(p)! });
      cles.set(t.id, `t:${t.id}`);
      jours.set(t.id, max);
      file.push(t.id);
    }
  }
  return res;
}
