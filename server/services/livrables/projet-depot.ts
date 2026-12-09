// Projet d'un dépôt : celui de la tâche, sinon celui choisi sur la page « Déposer dans Naya »
// (lien du connecteur), sinon la marque active. L'appartenance est vérifiée par la route.
export function projetDuDepot(p: { projetTache: number | null; projetDemande: unknown; projetActif: number | null }): number | null {
  if (p.projetTache != null) return p.projetTache;
  const n = typeof p.projetDemande === "number" ? p.projetDemande : NaN;
  if (Number.isInteger(n) && n > 0) return n;
  return p.projetActif ?? null;
}
