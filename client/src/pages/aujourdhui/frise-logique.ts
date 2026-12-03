// Logique pure de la frise à rebours (plan, lot b) : libellés de cadence, réglages des leviers
// modifiés par l'utilisatrice, phase du jour. Les types reprennent la frise renvoyée par le serveur.

export type CadenceVue = { min: number; max: number; par: "jour" | "semaine" | "deux_semaines" | "mois"; unite: string } | null;
export type LevierVue = {
  id: string; nom: string; cadence: CadenceVue; critique: boolean; phaseDebut: number;
  module?: string; nonSource?: boolean; dependants?: number;
};
export type EtapeVue = { id: string; titre: string; critique: boolean; nonSource?: boolean; dureeNonSourcee?: boolean };
export type PhaseVue = { numero: number; debut: string; fin: string; semaines: number; etapes: EtapeVue[]; leviers: LevierVue[]; critique: boolean };
export type FriseVue = {
  aujourdhui: string; echeance: string; serree: boolean; tropCourte: boolean; echeanceMinimale: string;
  phases: PhaseVue[]; avertissements: string[]; ecartes: { id: string; raison: string }[];
};
export type Reglage = { id: string; actif: boolean; cadenceMin?: number };
export type EtatLevier = { actif: boolean; cadenceMin?: number };

type T = (cle: string, options?: Record<string, unknown>) => string;

export function libelleCadence(c: CadenceVue, t: T): string {
  if (!c) return t("plan.cadence.libre");
  const par = t(`plan.periode.${c.par}`);
  return c.min === c.max
    ? t("plan.cadence.unique", { n: c.min, unite: c.unite, par })
    : t("plan.cadence.fourchette", { min: c.min, max: c.max, unite: c.unite, par });
}

/** Les réglages qui changent quelque chose par rapport aux leviers proposés. */
export function reglagesDepuis(leviers: Pick<LevierVue, "id" | "cadence">[], etat: Record<string, EtatLevier>): Reglage[] {
  const r: Reglage[] = [];
  for (const l of leviers) {
    const e = etat[l.id];
    if (!e) continue;
    if (!e.actif) { r.push({ id: l.id, actif: false }); continue; }
    if (e.cadenceMin != null && l.cadence && e.cadenceMin !== l.cadence.min) r.push({ id: l.id, actif: true, cadenceMin: e.cadenceMin });
  }
  return r;
}

export function phaseDuJour(f: Pick<FriseVue, "phases">, jour: string): number | null {
  return f.phases.find((p) => p.debut <= jour && jour <= p.fin)?.numero ?? null;
}

/** Les leviers distincts de la frise (un levier apparaît dans chaque phase où il est actif). */
export function leviersDeLaFrise(f: Pick<FriseVue, "phases">): LevierVue[] {
  const vus = new Map<string, LevierVue>();
  for (const p of f.phases) for (const l of p.leviers) if (!vus.has(l.id)) vus.set(l.id, l);
  return [...vus.values()];
}

/** « 7 déc. 2026 » : une date de la frise (YYYY-MM-DD) dans la langue de l'interface. */
export function dateCourte(jour: string, langue: string): string {
  const d = new Date(jour + "T12:00:00Z");
  if (Number.isNaN(d.getTime())) return jour;
  return new Intl.DateTimeFormat(langue, { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(d);
}

/** La phase en cours d'un plan validé (à confirmer à la main), ou null. PURE. */
export function phaseAConfirmer(
  jalons: { phase: number; milestoneId?: number; status: string | null }[] | undefined,
): { phase: number; milestoneId: number } | null {
  const j = [...(jalons ?? [])].sort((a, b) => a.phase - b.phase)
    .find((x) => (x.status === "active" || x.status === "unlocked") && typeof x.milestoneId === "number");
  return j ? { phase: j.phase, milestoneId: j.milestoneId! } : null;
}
