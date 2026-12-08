// Chantier B (spec 2026-12-08) : les relais sont activés par utilisatrice via RELAIS_USERS
// (ids séparés par des virgules). Variable vide ou absente : rien ne tourne.
export function relaisActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.RELAIS_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes(userId);
}
