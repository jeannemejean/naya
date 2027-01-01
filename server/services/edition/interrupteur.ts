// L'édito, activé par utilisatrice via EDITION_USERS (ids séparés par des virgules).
// Variable vide ou absente : rien ne change, aucun appel, aucun coût.
export function utilisatricesEdition(env: NodeJS.ProcessEnv = process.env): string[] {
  return Array.from(new Set((env.EDITION_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean)));
}

export function editionActivePour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return utilisatricesEdition(env).includes(userId);
}

// Les Reels du matin (spec 2027-01-01), en plus de L'édito : EDITO_REELS_USERS. Vide : L'édito reste comme avant.
export function utilisatricesReels(env: NodeJS.ProcessEnv = process.env): string[] {
  const reels = new Set((env.EDITO_REELS_USERS ?? "").split(",").map((s) => s.trim()).filter(Boolean));
  return utilisatricesEdition(env).filter((u) => reels.has(u));
}

export function reelsActifsPour(userId: string, env: NodeJS.ProcessEnv = process.env): boolean {
  return utilisatricesReels(env).includes(userId);
}

/** EDITO_REELS_ENVOI : tout autre mot que « direct » laisse les Reels validés en brouillon dans Metricool. */
export function reelsEnDirect(env: NodeJS.ProcessEnv = process.env): boolean {
  return (env.EDITO_REELS_ENVOI ?? "").trim() === "direct";
}
