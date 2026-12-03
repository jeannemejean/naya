/**
 * Équilibre des leviers (spec 2026-12-02 §4, lot d) : aucun levier actif ne disparaît plusieurs
 * jours de suite. PUR. La seule chose corrigée est l'entassement : deux occurrences d'un même
 * levier le même jour (report d'un jour non travaillé, débordement…) alors qu'un jour de
 * l'horizon n'en a aucune. L'occurrence en trop va au jour libre le plus proche, après d'abord.
 * L'écart normal d'une cadence n'est jamais « corrigé » : sur une fenêtre glissante, il
 * ressemblerait à un trou (revue du 3 déc. 2026).
 *  - `mobiles` : les occurrences que le rangement peut déplacer ;
 *  - `fixes` : les dates des autres (faites, épinglées, liées) : elles occupent leur jour ;
 *  - `jours` : les jours ouvrés de l'horizon, dans l'ordre.
 */
export function equilibrerLevier(
  mobiles: { id: number; date: string }[], jours: string[], fixes: string[],
): { id: number; date: string }[] {
  const compte = new Map<string, number>();
  for (const d of [...fixes, ...mobiles.map((m) => m.date)]) compte.set(d, (compte.get(d) ?? 0) + 1);
  const deplacements: { id: number; date: string }[] = [];
  // Sur un jour sans occurrence fixe, la première (plus petit id) reste : les suivantes partent.
  const gardee = new Map<string, number>();
  for (const m of mobiles) if (!fixes.includes(m.date) && (gardee.get(m.date) ?? Infinity) > m.id) gardee.set(m.date, m.id);
  for (const m of [...mobiles].sort((a, b) => a.id - b.id)) {
    const i = jours.indexOf(m.date);
    if (i < 0 || (compte.get(m.date) ?? 0) < 2 || gardee.get(m.date) === m.id) continue;
    let cible: string | null = null;
    for (let k = 1; k < jours.length && !cible; k++) {
      for (const j of [i + k, i - k]) {
        if (j >= 0 && j < jours.length && !compte.get(jours[j])) { cible = jours[j]; break; }
      }
    }
    if (!cible) continue;
    compte.set(m.date, compte.get(m.date)! - 1);
    compte.set(cible, 1);
    deplacements.push({ id: m.id, date: cible });
  }
  return deplacements;
}
