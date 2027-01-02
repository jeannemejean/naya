// Règle d'accès unique à Naya. Réutilisée côté serveur (middleware) et exposée au client.

export type AccessUser = { role: string | null };
export type AccessSubscription = {
  status: string | null;
  currentPeriodEnd: Date | null;
} | null;

const ACTIVE_STATUSES = new Set(["trialing", "active"]);

/**
 * owner/comped passent toujours ; sinon abonnement actif (trialing/active),
 * avec tolérance past_due jusqu'à la fin de la période courante.
 */
export function hasNayaAccess(
  user: AccessUser,
  sub: AccessSubscription,
  now: Date = new Date(),
): boolean {
  if (user.role === "owner" || user.role === "comped") return true;
  if (!sub || !sub.status) return false;
  if (ACTIVE_STATUSES.has(sub.status)) return true;
  if (sub.status === "past_due" && sub.currentPeriodEnd && now < sub.currentPeriodEnd) {
    return true;
  }
  return false;
}

/**
 * Qui peut se connecter (2 janv. 2027) : la propriétaire seulement, tant que COMPTES_OUVERTS ne vaut
 * pas « true ». Fermé par défaut : un réglage oublié ne rouvre rien.
 */
export function comptesOuverts(env: NodeJS.ProcessEnv = process.env): boolean {
  return env.COMPTES_OUVERTS === "true";
}
export function peutEntrer(user: AccessUser | null | undefined, env: NodeJS.ProcessEnv = process.env): boolean {
  return !!user && (estProprietaire(user) || comptesOuverts(env));
}

/** Routes d'administration (lancer l'auto-planner de tout le monde…) : la propriétaire seulement. */
export function estProprietaire(user: AccessUser | null | undefined): boolean {
  return user?.role === "owner";
}
