// Un cran de plus ou de moins sur le budget de production, sans jamais mettre le max sous l'habituel.
export type Budget = { habituel: number; max: number };
export const BUDGET_MAX = 7;

export function pasBudget(b: Budget, champ: keyof Budget, delta: number): Budget {
  const v = Math.min(BUDGET_MAX, Math.max(0, b[champ] + delta));
  const suivant = { ...b, [champ]: v };
  if (champ === "habituel" && suivant.max < v) suivant.max = v;
  if (champ === "max" && suivant.habituel > v) suivant.habituel = v;
  return suivant;
}

// Résumé d'une ligne quand le réglage est replié : « Agence JMD 2 · Jeanne 1 (3) ».
export function resumeBudgets(projets: { nom: string; budget: Budget | null }[]): string {
  return projets
    .filter((p) => p.budget)
    .map((p) => `${p.nom} ${p.budget!.habituel}${p.budget!.max !== p.budget!.habituel ? ` (${p.budget!.max})` : ""}`)
    .join(" · ");
}
