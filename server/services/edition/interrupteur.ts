// L'édito, activé par utilisatrice via EDITION_USERS (ids séparés par des virgules).
// Variable vide ou absente : rien ne change, aucun appel, aucun coût.
export function utilisatricesEdition(env: NodeJS.ProcessEnv = process.env): string[] {
  return Array.from(new Set((env.EDITION_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean)));
}

export function editionActivePour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return utilisatricesEdition(env).includes(userId);
}
