// Chantier C (spec 2026-12-08) : l'engagement nourrit la prospection, activé par utilisatrice via
// ENGAGEMENT_USERS (ids séparés par des virgules). Variable vide ou absente : rien ne tourne.
export function engagementActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.ENGAGEMENT_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes(userId);
}
