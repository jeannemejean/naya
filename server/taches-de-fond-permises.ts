/**
 * Qui a le droit de faire tourner les tâches de fond (publication, prospection, planning, veille…).
 *
 * Une seule copie de Naya doit travailler sur la vraie base. L'environnement « dev » de Railway y est
 * branché lui aussi : jusqu'au 16 déc. 2026 il refaisait chaque travail en double, avec une clé d'IA
 * invalide et sans les réglages de la production (reprise du soir sans avis, prospects en échec).
 *
 * Rend la raison de ne PAS démarrer, ou null quand tout doit tourner. La production n'est jamais
 * arrêtée par NAYA_SANS_TACHES_DE_FOND, réservé à la vérification locale.
 */
export function raisonSansTachesDeFond(env: NodeJS.ProcessEnv = process.env): string | null {
  const environnement = (env.RAILWAY_ENVIRONMENT_NAME || env.RAILWAY_ENVIRONMENT || "").trim().toLowerCase();
  if (environnement && environnement !== "production") return `environnement « ${environnement} » : seule la production travaille`;
  if (env.NAYA_SANS_TACHES_DE_FOND === "1" && env.NODE_ENV !== "production") return "NAYA_SANS_TACHES_DE_FOND=1 (vérification locale)";
  return null;
}
