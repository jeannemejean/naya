// Reprendre ou redéployer une campagne : ce qui reste à placer de son plan. PUR.

const cle = (titre: unknown) => String(titre ?? "").trim().toLowerCase();

/**
 * Les tâches du plan qui ne sont pas déjà dans l'agenda de la campagne, faites ou non : une tâche
 * cochée avant la pause ne revient pas. Compté par titre (deux « Bilan » au plan, un seul fait :
 * l'autre reste à placer).
 */
export function resteAPlacer<T extends { title?: unknown }>(plan: unknown, existantes: Array<{ title?: unknown }>): T[] {
  const dejaLa = new Map<string, number>();
  for (const t of existantes) dejaLa.set(cle(t.title), (dejaLa.get(cle(t.title)) ?? 0) + 1);
  return (Array.isArray(plan) ? (plan as T[]) : []).filter((t) => {
    const n = dejaLa.get(cle(t?.title)) ?? 0;
    if (n > 0) dejaLa.set(cle(t?.title), n - 1);
    return n === 0;
  });
}

/** La liste de tâches réécrite par l'IA (tableau nu ou objet `tasks`, avec ou sans balises) ; null si illisible. */
export function lireTachesReecrites(brut: string): any[] | null {
  const texte = (brut ?? "").replace(/```(?:json)?/gi, "").trim();
  for (const [o, f] of [["[", "]"], ["{", "}"]] as const) {
    const debut = texte.indexOf(o), fin = texte.lastIndexOf(f);
    if (debut === -1 || fin <= debut) continue;
    try {
      const v = JSON.parse(texte.slice(debut, fin + 1));
      const liste = Array.isArray(v) ? v : v?.tasks;
      if (Array.isArray(liste) && liste.every((t) => t && typeof t === "object")) return liste;
    } catch { /* l'autre forme */ }
  }
  return null;
}
