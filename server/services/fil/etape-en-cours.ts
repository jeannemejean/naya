/**
 * PURE. L'étape en cours d'un objectif : la première, par ordre, active ou débloquée. Une étape
 * confirmée débloque la suivante (`unlocked`) sans la passer `active`.
 */
export function etapeEnCours(etapes: { id: number; status: string; order: number | null }[]): { id: number } | undefined {
  const e = [...etapes].sort((x, y) => (x.order ?? 0) - (y.order ?? 0)).find((x) => x.status === "active" || x.status === "unlocked");
  return e ? { id: e.id } : undefined;
}
