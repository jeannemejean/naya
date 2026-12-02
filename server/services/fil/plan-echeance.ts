// Repousser ou garder l'échéance proposée (spec 2026-12-02, §2) : un retard de cadence qui ne tient
// pas en 3 semaines fait proposer une échéance plus lointaine (`echeance_suggeree`). L'utilisatrice
// tranche : repousser met à jour le plan, l'objectif et les dates des étapes ; garder efface la
// proposition.
import type { PlanObjectif } from "@shared/schema";
import { friseDuPlan } from "../methodes/preparer";
import { planPrepareDe } from "./plan-placement";

export interface DepsEcheance {
  planValide: (userId: string, goalId: number) => Promise<PlanObjectif | undefined>;
  majPlan: (planId: number, champs: { echeance?: string; echeanceSuggeree: null }) => Promise<unknown>;
  majObjectif: (goalId: number, champs: { dueDate: Date }) => Promise<unknown>;
  majEtape: (id: number, champs: { targetDate: string; critique: boolean }) => Promise<unknown>;
}

export async function trancherEcheance(
  userId: string, goalId: number, accepter: boolean, deps: DepsEcheance,
): Promise<{ ok: true; echeance: string } | { ok: false; erreur: "introuvable" | "rien_a_trancher" }> {
  const ligne = await deps.planValide(userId, goalId);
  if (!ligne) return { ok: false, erreur: "introuvable" };
  const suggeree = ligne.echeanceSuggeree ? String(ligne.echeanceSuggeree) : null;
  if (!suggeree) return { ok: false, erreur: "rien_a_trancher" };
  if (!accepter) {
    await deps.majPlan(ligne.id, { echeanceSuggeree: null });
    return { ok: true, echeance: String(ligne.echeance) };
  }
  const frise = friseDuPlan({ ...planPrepareDe(ligne), echeance: suggeree });
  await deps.majPlan(ligne.id, { echeance: suggeree, echeanceSuggeree: null });
  // Midi UTC : le jour reste le même à Paris.
  await deps.majObjectif(goalId, { dueDate: new Date(`${suggeree}T12:00:00Z`) });
  for (const j of (ligne.jalons as { phase: number; milestoneId: number }[]) ?? []) {
    const p = frise.phases.find((x) => x.numero === j.phase);
    if (p) await deps.majEtape(j.milestoneId, { targetDate: p.fin, critique: p.critique });
  }
  return { ok: true, echeance: suggeree };
}
