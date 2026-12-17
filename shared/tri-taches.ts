// Le tri des tâches qui traînent : une ligne par décision proposée (serveur et écran).
export type DecisionTri = "garder" | "regrouper" | "ranger";

export interface LigneTri {
  decision: DecisionTri;
  /** La tâche ; pour « regrouper », celle qui reste. */
  id: number;
  /** Son titre au moment de la proposition : s'il a changé depuis, on n'y touche plus. */
  titre: string;
  /** « regrouper » : celles qui rejoignent la tâche. */
  avec: { id: number; titre: string }[];
  nouveauTitre: string | null;
  description: string | null;
  duree: number | null;
  /** L'objectif auquel la tâche serait reliée. */
  objectif: { id: number; titre: string } | null;
  raison: string;
}

const DECISIONS: ReadonlySet<string> = new Set(["garder", "regrouper", "ranger"]);

/** Les lignes d'une proposition enregistrée, ou null si elle est illisible. */
export function lireTri(args: unknown): LigneTri[] | null {
  const lignes = (args as { lignes?: unknown } | null)?.lignes;
  if (!Array.isArray(lignes) || lignes.length === 0) return null;
  const ok = lignes.every((l) => l && typeof l === "object" && Number.isInteger(l.id) && typeof l.titre === "string" && DECISIONS.has(l.decision) && Array.isArray(l.avec));
  return ok ? (lignes as LigneTri[]) : null;
}
