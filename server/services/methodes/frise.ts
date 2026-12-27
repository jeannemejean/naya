/**
 * Frise à rebours (spec 2026-12-02, §2) : à partir d'une méthode adaptée et d'une échéance,
 * des phases datées d'aujourd'hui à l'échéance, la criticité, et les leviers actifs par phase.
 * Tout est PUR : la frise se recalcule à l'identique depuis le plan enregistré.
 */
import type { MethodeAdaptee } from "./adapter";
import type { Etape, Levier } from "./types";

export type Reglage = { id: string; actif: boolean; cadenceMin?: number };
export type EtapeFrise = Etape & { critique: boolean; dependants: number };
export type LevierFrise = Levier & { phaseDebut: number; dependants: number };
export type PhaseFrise = {
  numero: number; debut: string; fin: string; semaines: number;
  etapes: EtapeFrise[]; leviers: LevierFrise[]; critique: boolean;
};
export type Frise = {
  aujourdhui: string; echeance: string; serree: boolean; tropCourte: boolean; echeanceMinimale: string;
  phases: PhaseFrise[]; avertissements: string[]; ecartes: { id: string; raison: string }[];
};

/** Un levier dont au moins SEUIL_CRITIQUE nœuds dépendent bloque le reste : il est critique. */
export const SEUIL_CRITIQUE = 3;

const JOUR = 86_400_000;
const jourPlus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);
const ecartJours = (de: string, a: string) => Math.round((Date.parse(a + "T00:00:00Z") - Date.parse(de + "T00:00:00Z")) / JOUR);

/** PURE. Éteint des leviers et règle des cadences ; ne modifie pas `a`. */
export function appliquerReglages(a: MethodeAdaptee, r: Reglage[]): MethodeAdaptee {
  const eteints = new Set(r.filter((x) => !x.actif && a.leviers.some((l) => l.id === x.id)).map((x) => x.id));
  const avertissements = [...a.avertissements];
  for (const id of eteints) avertissements.push(`${id} éteint : ses liens sont retirés`);
  const sans = (ids: string[]) => ids.filter((d) => !eteints.has(d));
  const leviers = a.leviers.filter((l) => !eteints.has(l.id)).map((l) => {
    const reg = r.find((x) => x.id === l.id && x.actif && x.cadenceMin != null);
    const cadence = l.cadence && reg
      ? { ...l.cadence, min: reg.cadenceMin!, max: Math.max(l.cadence.max, reg.cadenceMin!) }
      : l.cadence;
    return { ...l, cadence, dependDe: sans(l.dependDe), declenche: l.declenche.filter((d) => !eteints.has(d.cible)) };
  });
  const etapes = a.etapes.map((e) => ({ ...e, dependDe: sans(e.dependDe) }));
  return { ...a, etapes, leviers, avertissements };
}

/** PURE. Retire des tâches de méthode de la frise. Les dates des phases, calculées avec elles, ne bougent pas. */
export function retirerEtapes(f: Frise, ids: readonly string[]): Frise {
  if (!ids.length) return f;
  const retirees = new Set(ids);
  return { ...f, phases: f.phases.map((p) => ({ ...p, etapes: p.etapes.filter((e) => !retirees.has(e.id)) })) };
}

/** PURE. Aujourd'hui + 7 × somme, par phase, de la plus longue durée max de ses étapes. */
export function echeanceProposee(a: MethodeAdaptee, aujourdhui: string): string {
  return jourPlus(aujourdhui, 7 * bornesDesPhases(a).reduce((s, p) => s + p.max, 0));
}

function bornesDesPhases(a: MethodeAdaptee): { numero: number; min: number; max: number }[] {
  const numeros = [...new Set(a.etapes.map((e) => e.phase))].sort((x, y) => x - y);
  return numeros.map((numero) => {
    const es = a.etapes.filter((e) => e.phase === numero);
    return { numero, min: Math.max(...es.map((e) => e.dureeSemaines.min)), max: Math.max(...es.map((e) => e.dureeSemaines.max)) };
  });
}

/** Répartit `total` au prorata de `poids` (méthode du plus fort reste). */
function prorata(total: number, poids: number[]): number[] {
  const somme = poids.reduce((s, p) => s + p, 0);
  if (somme === 0 || total <= 0) return poids.map(() => 0);
  const bruts = poids.map((p) => (p * total) / somme);
  const parts = bruts.map(Math.floor);
  let reste = total - parts.reduce((s, p) => s + p, 0);
  const ordre = bruts.map((b, i) => ({ i, r: b - Math.floor(b) })).sort((x, y) => y.r - x.r);
  for (const { i } of ordre) { if (reste <= 0) break; parts[i]++; reste--; }
  return parts;
}

/** Nombre de nœuds qui dépendent transitivement de chaque nœud (par `dependDe`). */
function compterDependants(noeuds: { id: string; dependDe: string[] }[]): Map<string, number> {
  const inverse = new Map<string, string[]>();
  for (const n of noeuds) for (const d of n.dependDe) inverse.set(d, [...(inverse.get(d) ?? []), n.id]);
  const res = new Map<string, number>();
  for (const n of noeuds) {
    const vus = new Set<string>();
    const pile = [...(inverse.get(n.id) ?? [])];
    while (pile.length) {
      const x = pile.pop()!;
      if (vus.has(x)) continue;
      vus.add(x);
      pile.push(...(inverse.get(x) ?? []));
    }
    res.set(n.id, vus.size);
  }
  return res;
}

/** PURE. */
export function construireFrise(a: MethodeAdaptee, echeance: string, aujourdhui: string): Frise {
  const bornes = bornesDesPhases(a);
  const sMin = bornes.reduce((s, p) => s + p.min, 0);
  const sMax = bornes.reduce((s, p) => s + p.max, 0);
  const W = Math.floor(Math.max(0, ecartJours(aujourdhui, echeance)) / 7);
  const tropCourte = W < sMin;
  const serree = !tropCourte && W < sMax;
  const semaines = tropCourte
    ? bornes.map((p) => p.min)
    : serree
      ? prorata(W - sMin, bornes.map((p) => p.max - p.min)).map((x, i) => x + bornes[i].min)
      : prorata(W, bornes.map((p) => p.max));

  const noeuds = [...a.etapes, ...a.leviers];
  const dependants = compterDependants(noeuds);
  const phaseEtape = new Map(a.etapes.map((e) => [e.id, e.phase]));
  const leviersParId = new Map(a.leviers.map((l) => [l.id, l]));
  const derniere = bornes.at(-1)?.numero ?? 1;
  const phaseDebut = (l: Levier, vus = new Set<string>()): number => {
    if (vus.has(l.id)) return 1;
    vus.add(l.id);
    let p = 1;
    for (const d of l.dependDe) {
      const pe = phaseEtape.get(d);
      // La phase d'après, même si son numéro ne suit pas.
      if (pe != null) p = Math.max(p, bornes.find((b) => b.numero > pe)?.numero ?? derniere);
      const ld = leviersParId.get(d);
      if (ld) p = Math.max(p, phaseDebut(ld, vus));
    }
    return p;
  };
  const leviers: LevierFrise[] = a.leviers.map((l) => {
    const n = dependants.get(l.id) ?? 0;
    return { ...l, phaseDebut: phaseDebut(l), dependants: n, critique: l.critique || n >= SEUIL_CRITIQUE };
  });

  let debut = aujourdhui;
  const phases: PhaseFrise[] = bornes.map((b, i) => {
    const derniereIci = i === bornes.length - 1;
    let fin = jourPlus(debut, Math.max(1, 7 * semaines[i]) - 1);
    if (derniereIci && !tropCourte && echeance >= debut) fin = echeance;
    const etapes: EtapeFrise[] = a.etapes.filter((e) => e.phase === b.numero)
      .map((e) => ({ ...e, critique: e.critique, dependants: dependants.get(e.id) ?? 0 }));
    const actifs = leviers.filter((l) => l.phaseDebut <= b.numero);
    const phase: PhaseFrise = {
      numero: b.numero, debut, fin, semaines: semaines[i], etapes, leviers: actifs,
      critique: etapes.some((e) => e.critique) || actifs.some((l) => l.critique && l.phaseDebut === b.numero),
    };
    debut = jourPlus(fin, 1);
    return phase;
  });

  return {
    aujourdhui, echeance, serree, tropCourte, echeanceMinimale: jourPlus(aujourdhui, 7 * sMin),
    phases, avertissements: [...a.avertissements], ecartes: [...a.ecartes],
  };
}
