/**
 * Équilibre des leviers (spec 2026-12-02 §4, lot d) : aucun levier actif ne disparaît plusieurs
 * jours de suite. PUR. `jours` : les jours ouvrés de l'horizon, dans l'ordre.
 * On ne répartit que si un jour porte deux occurrences alors qu'il y a assez de jours, ou si un
 * trou (y compris avant la première) atteint ceil(L / n) + 1 jours. Rend les déplacements seuls.
 */
export function equilibrerLevier(occ: { id: number; date: string }[], jours: string[]): { id: number; date: string }[] {
  const n = occ.length, L = jours.length;
  if (n === 0 || L === 0) return [];
  const triees = [...occ].sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id);
  const idx = triees.map((o) => jours.indexOf(o.date));
  if (idx.some((i) => i < 0)) return [];
  const seuil = Math.ceil(L / n) + 1;
  const doublon = n <= L && new Set(idx).size < n;
  const trou = idx[0] >= seuil || idx.some((i, k) => k > 0 && i - idx[k - 1] >= seuil);
  if (!doublon && !trou) return [];
  return triees
    .map((o, k) => ({ id: o.id, date: jours[Math.floor((k * L) / n)] }))
    .filter((o, k) => o.date !== triees[k].date);
}
