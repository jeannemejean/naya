/**
 * Apprendre le profil de journée (spec 2026-12-02 §4 et §5 niveau 1, lot e). PUR.
 * Ce qui compte : l'heure où une tâche est cochée LE JOUR PRÉVU, pendant la journée de travail.
 * Une coche de rattrapage (le lendemain, ou sur une tâche que la reprise a ramenée à ce jour) ou du
 * soir ne dit rien du moment où le travail a été fait.
 * Une proposition n'est faite que sur une tendance nette : assez de cochages, et la plupart du
 * même côté de la journée.
 */
import { NATURES, natureDe, type Nature, type ProfilJournee } from "@shared/profil-journee";
import { localWallClock, parisTodayString } from "../../utils/timezone";

export const FENETRE_JOURS = 60;
export const MIN_COCHAGES = 8;
export const PART_MIN = 0.75;

export interface Cochee {
  scheduledDate: string | null; completedAt: Date | string | null; contentId?: number | null;
  type?: string | null; taskEnergyType?: string | null; source?: string | null;
  /** Ramenée sur son jour actuel par le rattrapage : la coche dit souvent « faite hier ». */
  rattrapee?: boolean;
}
export interface Observation { nature: Nature; matin: number; apresMidi: number }
export interface PropositionProfil { nature: Nature; moment: "matin" | "apres_midi"; n: number; total: number }

export function observerMoments(
  taches: Cochee[], j: { debut: number; fin: number; dejeunerDebut: number; dejeunerFin: number; dejeuner: boolean },
): Observation[] {
  const obs = new Map<Nature, Observation>();
  const debutAprem = j.dejeuner ? j.dejeunerFin : j.dejeunerDebut;
  for (const t of taches) {
    if (t.contentId != null || t.rattrapee || !t.scheduledDate || !t.completedAt) continue;
    const nature = natureDe(t);
    if (!nature) continue;
    const quand = t.completedAt instanceof Date ? t.completedAt : new Date(t.completedAt);
    if (Number.isNaN(quand.getTime()) || parisTodayString(quand) !== t.scheduledDate.slice(0, 10)) continue;
    const m = localWallClock("Europe/Paris", quand).minuteOfDay;
    if (m < j.debut || m >= j.fin) continue;
    const o = obs.get(nature) ?? { nature, matin: 0, apresMidi: 0 };
    if (m < j.dejeunerDebut) o.matin++;
    else if (m >= debutAprem) o.apresMidi++;
    else continue;
    obs.set(nature, o);
  }
  return NATURES.flatMap((n) => (obs.has(n) ? [obs.get(n)!] : []));
}

export function propositionsDeProfil(obs: Observation[], profil: ProfilJournee): PropositionProfil[] {
  const res: PropositionProfil[] = [];
  for (const o of obs) {
    const total = o.matin + o.apresMidi;
    if (total < MIN_COCHAGES) continue;
    const moment = o.matin >= o.apresMidi ? "matin" : "apres_midi";
    const n = Math.max(o.matin, o.apresMidi);
    if (n / total < PART_MIN || profil[o.nature] === moment) continue;
    res.push({ nature: o.nature, moment, n, total });
  }
  return res.sort((a, b) => b.total - a.total);
}
