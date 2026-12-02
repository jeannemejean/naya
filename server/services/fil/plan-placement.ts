// Placement glissant du plan à rebours (spec 2026-12-02, décision 10) : seules les 2 prochaines
// semaines sont dans le calendrier. À chaque passage (validation, puis auto-planner du matin),
// la fenêtre avance ; `placeJusqua` et la clé de chaque occurrence empêchent tout doublon.
// Les leviers pilotés par un outil existant (`module`) ne créent aucune tâche.
import { friseDuPlan, type PlanPrepare } from "../methodes/preparer";
import type { Frise, LevierFrise, PhaseFrise } from "../methodes/frise";
import type { PlanObjectif } from "@shared/schema";
import { depsPlacementPlan, type DepsPlacementPlan } from "./plan-placement-deps";

export const FENETRE_JOURS = 14;
const DUREE_TACHE = 45;
const PERIODE: Record<string, number> = { jour: 1, semaine: 7, deux_semaines: 14, mois: 30 };

const JOUR = 86_400_000;
export const jourPlus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);

export type TachePrevue = {
  titre: string; date: string; milestoneId: number; critique: boolean;
  echeanceDure: string | null; noeud: string; cle: string; pourquoi: string;
  /** Un jour non travaillé reporte l'occurrence au jour suivant, sauf pour un rythme quotidien. */
  deplacable: boolean;
};

/**
 * PURE. L'étape en cours d'un objectif : la première, par ordre, active ou débloquée. Une étape
 * confirmée débloque la suivante (`unlocked`) sans la passer `active`.
 */
export function etapeEnCours(etapes: { id: number; status: string; order: number | null }[]): { id: number } | undefined {
  const e = [...etapes].sort((x, y) => (x.order ?? 0) - (y.order ?? 0)).find((x) => x.status === "active" || x.status === "unlocked");
  return e ? { id: e.id } : undefined;
}

/** PURE. Dates d'occurrence d'un levier dans [de, a] (aucune s'il a un module ou pas de cadence). */
export function occurrences(l: LevierFrise, phases: PhaseFrise[], de: string, a: string, ancre?: string): string[] {
  if (l.module || !l.cadence || l.cadence.min <= 0) return [];
  const depart = ancre ?? phases.find((p) => p.numero === l.phaseDebut)?.debut ?? phases[0]?.debut;
  if (!depart) return [];
  const pas = PERIODE[l.cadence.par] / l.cadence.min;
  const dates: string[] = [];
  for (let k = 0; ; k++) {
    const d = jourPlus(depart, Math.floor(k * pas));
    if (d > a) break;
    if (d >= de && dates.at(-1) !== d) dates.push(d);
  }
  return dates;
}

/** Début réel d'un levier : sa phase prévue, ou plus tôt si cette phase est devenue active en avance. */
function ancreDuLevier(l: LevierFrise, frise: Frise, phaseActive: number, phaseDepuis: string | null): string | undefined {
  const prevu = frise.phases.find((p) => p.numero === l.phaseDebut)?.debut;
  if (l.phaseDebut === phaseActive && phaseDepuis && prevu && phaseDepuis < prevu) return phaseDepuis;
  return prevu;
}

/**
 * PURE. Les tâches de la fenêtre [de, a] pour la phase active. Les étapes de la phase active se
 * font maintenant, quelle que soit la date prévue (en avance comme en retard) ; leur échéance
 * dure n'est jamais dans le passé.
 */
export function tachesDeLaFenetre(
  frise: Frise, jalons: { phase: number; milestoneId: number }[], phaseActive: number, de: string, a: string,
  phaseDepuis: string | null = null,
): TachePrevue[] {
  const phase = frise.phases.find((p) => p.numero === phaseActive);
  const milestoneId = jalons.find((j) => j.phase === phaseActive)?.milestoneId;
  if (!phase || milestoneId == null || de > a) return [];
  const prevues: TachePrevue[] = [];
  for (const e of phase.etapes) {
    prevues.push({
      titre: e.titre, date: de, milestoneId, critique: e.critique,
      echeanceDure: e.critique ? (phase.fin > de ? phase.fin : de) : null, noeud: e.id, cle: `${e.id}|etape`,
      pourquoi: e.critique ? "Critique : tout le reste du plan en dépend." : `Étape du plan : ${e.titre}`,
      deplacable: true,
    });
  }
  for (const l of phase.leviers) {
    const ancre = ancreDuLevier(l, frise, phaseActive, phaseDepuis) ?? phase.debut;
    const dates = occurrences(l, frise.phases, de, a, ancre);
    const n = l.cadence?.min ?? 1;
    const pas = l.cadence ? PERIODE[l.cadence.par] / n : 1;
    for (const d of dates) {
      const k = Math.floor((Date.parse(d + "T00:00:00Z") - Date.parse(ancre + "T00:00:00Z")) / JOUR / pas + 1e-9);
      prevues.push({
        titre: n === 1 ? l.nom : `${l.nom} (${(k % n) + 1}/${n})`, date: d, milestoneId,
        critique: l.critique, echeanceDure: null, noeud: l.id, cle: `${l.id}|${d}`,
        pourquoi: l.critique ? `Critique : « ${l.nom} » bloque d'autres leviers.` : `Levier du plan : ${l.nom}`,
        deplacable: l.cadence?.par !== "jour",
      });
    }
  }
  return prevues.sort((x, y) => x.date.localeCompare(y.date));
}

function planPrepareDe(l: PlanObjectif): PlanPrepare {
  return {
    methodeId: l.methodeId, methodeVersion: l.methodeVersion, provisoire: l.provisoire, methode: (l.methode as any) ?? null,
    pointDeDepart: (l.pointDeDepart as any) ?? {}, ajouts: (l.ajouts as any) ?? [], reglages: (l.reglages as any) ?? [],
    echeance: String(l.echeance), echeanceProposee: false, aujourdhui: String(l.aujourdhui),
  };
}

const estJourNonTravaille = (r: { ok: false; message?: string }) => /work days|jour (non )?travaill/i.test(r.message ?? "");

export async function placerFenetre(
  userId: string, planId: number, maintenant: Date, deps: DepsPlacementPlan = depsPlacementPlan,
): Promise<{ creees: number }> {
  const ligne = await deps.lirePlan(userId, planId);
  if (!ligne || ligne.statut !== "valide") return { creees: 0 };
  const aujourdhui = deps.aujourdhui(maintenant);
  const a = jourPlus(aujourdhui, FENETRE_JOURS - 1);
  const jalons = (ligne.jalons as { phase: number; milestoneId: number }[]) ?? [];
  const active = await deps.etapeActive(userId, ligne.goalId);
  const phaseActive = jalons.find((j) => j.milestoneId === active?.id)?.phase;
  if (phaseActive == null) return { creees: 0 };
  // Nouvelle phase active (ou premier placement) : la fenêtre repart d'aujourd'hui.
  const changement = ligne.phasePlacee !== phaseActive;
  const phaseDepuis = changement ? aujourdhui : (ligne.phaseDepuis ? String(ligne.phaseDepuis) : aujourdhui);
  const suite = ligne.placeJusqua ? jourPlus(String(ligne.placeJusqua), 1) : aujourdhui;
  const de = changement || suite < aujourdhui ? aujourdhui : suite;
  if (de > a) return { creees: 0 };
  const projectId = await deps.projetDe(userId, ligne.goalId);
  if (projectId == null) return { creees: 0 };

  const frise = friseDuPlan(planPrepareDe(ligne));
  const deja = await deps.clesPlacees(userId, planId);
  let creees = 0;
  let bloque: string | null = null;
  for (const t of tachesDeLaFenetre(frise, jalons, phaseActive, de, a, phaseDepuis)) {
    if (deja.has(t.cle)) continue;
    let date = t.date;
    for (;;) {
      const r = await deps.creer(userId, {
        title: t.titre, projectId, goalId: ligne.goalId, milestoneId: t.milestoneId, scheduledDate: date,
        estimatedDuration: DUREE_TACHE, source: "plan_rebours", critique: t.critique, pourquoi: t.pourquoi,
        actionData: { planId, noeud: t.noeud, cle: t.cle, ...(t.echeanceDure ? { echeanceDure: t.echeanceDure } : {}) },
      });
      if (r.ok) { creees++; deja.add(t.cle); break; }
      if (estJourNonTravaille(r) && !t.deplacable) break; // rythme quotidien : ce jour-là n'en a pas
      if (estJourNonTravaille(r) && jourPlus(date, 1) <= a) { date = jourPlus(date, 1); continue; }
      if (estJourNonTravaille(r)) { if (!bloque || t.date < bloque) bloque = t.date; }
      else console.warn(`[fil/plan] tâche « ${t.titre} » refusée : ${r.message ?? r.status}`);
      break;
    }
  }
  await deps.majPlacement(planId, { placeJusqua: bloque ? jourPlus(bloque, -1) : a, phasePlacee: phaseActive, phaseDepuis });
  return { creees };
}

/** Tous les plans valides de l'utilisatrice (auto-planner du matin). Un échec n'arrête rien. */
export async function placerFenetresActives(userId: string, maintenant: Date, deps: DepsPlacementPlan = depsPlacementPlan): Promise<void> {
  for (const id of await deps.plansValides(userId)) {
    try { await placerFenetre(userId, id, maintenant, deps); }
    catch (e: any) { console.error(`[fil/plan] placement du plan ${id} :`, e?.message ?? e); }
  }
}
