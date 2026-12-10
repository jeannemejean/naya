// Posts programmés hors de Naya (spec 2026-12-10-posts-metricool) : le suivi Metricool est activé
// par utilisatrice via METRICOOL_SUIVI_USERS (ids séparés par des virgules), relue à chaque appel.
// Variable vide ou absente : rien ne tourne.
export function utilisatricesSuiviMetricool(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.METRICOOL_SUIVI_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
}

export function suiviMetricoolActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return utilisatricesSuiviMetricool(env).includes(userId);
}
