// Les signaux du plan à rebours (spec 2026-12-02, §2 et décision 6), lus au passage du matin avant
// le placement : une réponse positive à la prospection fait avancer la frise ; un réel qui marche
// propose un prolongement. Chaque signal traité est noté sur le plan (`evenements`) : une avance
// annulée ne revient pas le lendemain. Tout passe par le journal de la reprise (annulable).
import { randomUUID } from "crypto";
import { friseDuPlan } from "../methodes/preparer";
import type { Frise } from "../methodes/frise";
import { etapeEnCours, planPrepareDe } from "./plan-placement";
import { depsEvenements, type DepsEvenements } from "./plan-evenements-deps";

/** Leviers dont le module voit les réponses des prospects. */
const MODULES_REPONSE = new Set(["prospection", "envois"]);

/**
 * PURE. La phase qu'une réponse positive fait atteindre : la plus petite phase d'une étape visée,
 * par un `declenche` sans délai, par un levier de prospection ou d'envois.
 */
export function phaseVisee(frise: Frise): number | null {
  const phaseEtape = new Map<string, number>();
  for (const p of frise.phases) for (const e of p.etapes) phaseEtape.set(e.id, p.numero);
  let visee: number | null = null;
  for (const p of frise.phases) for (const l of p.leviers) {
    if (!l.module || !MODULES_REPONSE.has(l.module)) continue;
    for (const d of l.declenche) {
      const ph = phaseEtape.get(d.cible);
      if (ph != null && !d.delaisJours?.length && (visee == null || ph < visee)) visee = ph;
    }
  }
  return visee;
}

/** PURE. Les phases à confirmer, de la phase active jusqu'à la visée (exclue), jamais par-dessus une critique ouverte. */
export function phasesAFranchir(active: number, visee: number, critiquesOuvertes: Set<number>): number[] {
  const res: number[] = [];
  for (let p = active; p < visee; p++) {
    if (critiquesOuvertes.has(p)) break;
    res.push(p);
  }
  return res;
}

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

async function reponsePositive(
  userId: string, planId: number, ligne: { goalId: number; jalons: unknown; createdAt: Date | null }, frise: Frise,
  projectId: number, vus: Set<string>, aujourdhui: string, deps: DepsEvenements,
): Promise<void> {
  const reponses = (await deps.reponsesPositives(userId, projectId, ligne.createdAt ?? new Date(0)))
    .filter((r) => !vus.has(`rep|${r.id}`));
  if (!reponses.length) return;
  const visee = phaseVisee(frise);
  const jalons = (ligne.jalons as { phase: number; milestoneId: number }[]) ?? [];
  const etapes = await deps.etapes(userId, ligne.goalId);
  const active = jalons.find((j) => j.milestoneId === etapeEnCours(etapes)?.id)?.phase;
  if (visee != null && active != null && active < visee) {
    const entre = jalons.filter((j) => j.phase >= active && j.phase < visee);
    const ouvertes = await deps.critiquesOuvertes(userId, entre.map((j) => j.milestoneId));
    const phasesCritiques = new Set(entre.filter((j) => ouvertes.has(j.milestoneId)).map((j) => j.phase));
    const aFranchir = phasesAFranchir(active, visee, phasesCritiques);
    if (aFranchir.length) {
      const titre = (phase: number) => etapes.find((e) => e.id === jalons.find((j) => j.phase === phase)?.milestoneId)?.title ?? "";
      const avant = etapes.map((e) => ({ id: e.id, status: e.status, completedAt: iso(e.completedAt), activatedAt: iso(e.activatedAt) }));
      for (const p of aFranchir) await deps.confirmer(jalons.find((j) => j.phase === p)!.milestoneId);
      await deps.journal([{
        userId, lot: randomUUID(), taskId: null, contentId: null, action: "phase_avancee",
        raison: "Un prospect a répondu positivement : la frise avance.",
        avant: { title: titre(active), etapes: avant },
        apres: { title: titre(aFranchir.at(-1)! + 1), scheduledDate: aujourdhui },
      }]);
    }
  }
  await deps.noterEvenements(planId, reponses.map((r) => `rep|${r.id}`));
}

/** Lit les signaux d'un plan et agit. Ne lève jamais. */
export async function traiterEvenements(userId: string, planId: number, maintenant: Date, deps: DepsEvenements = depsEvenements): Promise<void> {
  try {
    const ligne = await deps.lirePlan(userId, planId);
    if (!ligne || ligne.statut !== "valide") return;
    const projectId = await deps.projetDe(userId, ligne.goalId);
    if (projectId == null) return;
    const frise = friseDuPlan(planPrepareDe(ligne));
    const vus = new Set((ligne.evenements as string[] | null) ?? []);
    const aujourdhui = deps.aujourdhui(maintenant);
    await reponsePositive(userId, planId, ligne, frise, projectId, vus, aujourdhui, deps);
  } catch (e: any) {
    console.error(`[fil/plan] signaux du plan ${planId} :`, e?.message ?? e);
  }
}
