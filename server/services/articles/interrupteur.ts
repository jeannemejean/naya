// Chantier D (spec 2026-12-08-articles-reels) : l'article de la semaine, activé par utilisatrice
// via ARTICLES_USERS (ids séparés par des virgules). Variable vide ou absente : rien ne change.
export function articlesActifPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  const ids = (env.ARTICLES_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  return ids.includes(userId);
}
