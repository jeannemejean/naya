// Cerveau : le marché d'une campagne est un code pays de 2 lettres (le serveur met tout le reste à null).
export function lireMarche(v: string): { ok: true; marche: string | null } | { ok: false } {
  const t = v.trim();
  if (!t) return { ok: true, marche: null };
  return /^[A-Za-z]{2}$/.test(t) ? { ok: true, marche: t.toUpperCase() } : { ok: false };
}
