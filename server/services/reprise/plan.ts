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

const JOUR = 86_400_000;
const lundiDe = (j: string) => {
  const d = new Date(j + "T00:00:00Z");
  return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * JOUR).toISOString().slice(0, 10);
};
/** Semaines de rattrapage au plus (« jamais tout d'un coup »). */
export const SEMAINES_RATTRAPAGE = 3;

/**
 * PURE. Étale `n` occurrences manquées sur les 3 semaines calendaires à partir de `cible`, au plus
 * `max(1, round(parSemaine))` par semaine (jamais plus du double du rythme normal). Deux
 * rattrapages d'une même semaine reçoivent des jours distincts. Le reste est le surplus.
 */
export function etalerRetard(
  n: number, parSemaine: number, jours: string[], cible: string,
): { fenetres: { jourMin: string; jourMax: string }[]; surplus: number } {
  const capacite = Math.max(1, Math.round(parSemaine));
  const semaines: string[][] = [];
  for (const j of jours) {
    if (j < cible) continue;
    const derniere = semaines.at(-1);
    if (derniere && lundiDe(derniere[0]) === lundiDe(j)) derniere.push(j);
    else if (semaines.length < SEMAINES_RATTRAPAGE) semaines.push([j]);
    else break;
  }
  const places = Math.min(n, semaines.reduce((s, w) => s + Math.min(capacite, w.length), 0));
  if (places === 0) return { fenetres: [], surplus: n };
  const S = Math.min(semaines.length, places <= 2 ? 2 : SEMAINES_RATTRAPAGE);
  const parS = new Map<number, number>();
  for (let i = 0; i < places; i++) { const s = Math.floor((i * S) / places); parS.set(s, (parS.get(s) ?? 0) + 1); }
  // Une semaine plus courte que sa part (peu de jours ouvrés) cède son excédent aux suivantes.
  for (let s = 0; s < semaines.length; s++) {
    const max = Math.min(capacite, semaines[s].length);
    const exces = (parS.get(s) ?? 0) - max;
    if (exces > 0) { parS.set(s, max); parS.set(s + 1, (parS.get(s + 1) ?? 0) + exces); }
  }
  const fenetres: { jourMin: string; jourMax: string }[] = [];
  let poses = 0;
  for (let s = 0; s < semaines.length; s++) {
    const w = semaines[s];
    const q = parS.get(s) ?? 0;
    for (let k = 0; k < q; k++) {
      fenetres.push({ jourMin: w[Math.floor((k * w.length) / q)], jourMax: w[Math.floor(((k + 1) * w.length) / q) - 1] });
      poses++;
    }
  }
  return { fenetres, surplus: n - poses };
}

/** PURE. L'échéance repoussée d'autant de semaines qu'il en faut pour absorber le surplus. */
export function echeanceRepoussee(echeance: string, surplus: number, parSemaine: number): string {
  const semaines = Math.ceil(surplus / Math.max(1, Math.round(parSemaine)));
  return new Date(Date.parse(echeance + "T00:00:00Z") + 7 * semaines * JOUR).toISOString().slice(0, 10);
}
