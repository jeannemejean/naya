// Éditeur de post : un réglage (switch, choix) change tout de suite à l'écran. La valeur demandée
// reste affichée le temps que Naya l'enregistre et relise la semaine ; un échec rend celle du serveur.
// (Avant le 21 déc. 2026, le switch attendait l'enregistrement PUIS la relecture de toute la semaine.)

export type EnAttente = { postId: number; champs: Readonly<Record<string, unknown>> } | null;

/** Les valeurs demandées pour ce post ; rien pour un autre (on a changé de post entre-temps). */
export function champsEnAttente(e: EnAttente, postId: number): Readonly<Record<string, unknown>> {
  return e && e.postId === postId ? e.champs : {};
}

export function poserEnAttente(e: EnAttente, postId: number, patch: Record<string, unknown>): EnAttente {
  return { postId, champs: { ...champsEnAttente(e, postId), ...patch } };
}

/** Enregistré ou refusé : la main revient au serveur, sauf pour un champ redemandé depuis avec une autre valeur. */
export function retirerEnAttente(e: EnAttente, postId: number, patch: Record<string, unknown>): EnAttente {
  if (!e || e.postId !== postId) return e;
  const champs = { ...e.champs };
  for (const [k, v] of Object.entries(patch)) if (Object.is(champs[k], v)) delete champs[k];
  return Object.keys(champs).length ? { postId, champs } : null;
}
