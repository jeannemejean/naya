// PUR. Le temps qu'un plan demande par semaine, et comment le faire tenir dans les heures choisies.
import type { Frise, LevierFrise, Reglage } from "../methodes/frise";

/** Durée d'une tâche posée par le plan (plan-placement.ts). */
export const MINUTES_TACHE = 45;
/** Estimations, annoncées « environ » à l'écran : relire et envoyer un message, préparer un post. */
export const MINUTES_PAR_UNITE: Record<string, number> = { prospection: 4, envois: 3, campagnes: 45 };
const PERIODES_PAR_SEMAINE: Record<string, number> = { jour: 7, semaine: 1, deux_semaines: 1 / 2, mois: 7 / 30 };

type Rythmes = ReadonlyMap<string, number>;

function minutesDuGeste(l: LevierFrise, rythmes: Rythmes): number {
  if (!l.cadence) return 0;
  const unite = l.module ? MINUTES_PAR_UNITE[l.module] ?? 0 : MINUTES_TACHE;
  return (rythmes.get(l.id) ?? l.cadence.min) * PERIODES_PAR_SEMAINE[l.cadence.par] * unite;
}

function minutes(frise: Frise, rythmes: Rythmes): number {
  return Math.round(Math.max(0, ...frise.phases.map((p) =>
    (p.etapes.length * MINUTES_TACHE) / Math.max(1, p.semaines) + p.leviers.reduce((s, l) => s + minutesDuGeste(l, rythmes), 0))));
}

/** Les minutes par semaine de l'étape la plus chargée. */
export const minutesParSemaine = (frise: Frise): number => minutes(frise, new Map());

/** Baisse les rythmes dont rien ne dépend, le plus lourd d'abord, jamais sous un par période. */
export function reglagesPourTemps(frise: Frise, heures: number, deja: Reglage[] = []): { reglages: Reglage[]; minutes: number; depasse: boolean } {
  const gestes = [...new Map(frise.phases.flatMap((p) => p.leviers).map((l) => [l.id, l])).values()];
  const rythmes = new Map<string, number>();
  const rythme = (l: LevierFrise) => rythmes.get(l.id) ?? l.cadence!.min;
  let total = minutes(frise, rythmes);
  while (total > heures * 60) {
    const l = gestes.filter((x) => x.cadence && !x.critique && rythme(x) > 1 && minutesDuGeste(x, rythmes) > 0)
      .sort((a, b) => minutesDuGeste(b, rythmes) - minutesDuGeste(a, rythmes))[0];
    if (!l) break;
    rythmes.set(l.id, rythme(l) - 1);
    total = minutes(frise, rythmes);
  }
  const reglages = deja.map((r) => (rythmes.has(r.id) ? { ...r, cadenceMin: rythmes.get(r.id)! } : r));
  for (const [id, cadenceMin] of rythmes) if (!deja.some((r) => r.id === id)) reglages.push({ id, actif: true, cadenceMin });
  return { reglages, minutes: total, depasse: total > heures * 60 };
}

/** Le temps vraiment libre par semaine, en heures : la médiane des semaines passées (en minutes). */
export function heuresLibres(semaines: { capacite: number; occupe: number }[]): number | null {
  if (!semaines.length) return null;
  const l = semaines.map((s) => Math.max(0, s.capacite - s.occupe)).sort((a, b) => a - b);
  const m = l.length >> 1;
  return Math.round(((l.length % 2 ? l[m] : (l[m - 1] + l[m]) / 2) / 60) * 2) / 2;
}

/** Les trois choix de l'écran. */
export const CHOIX_HEURES = [3, 5, 8] as const;
export const heuresConseillees = (libres: number | null): number => (libres === null ? 5 : CHOIX_HEURES.filter((h) => h <= libres).at(-1) ?? CHOIX_HEURES[0]);
