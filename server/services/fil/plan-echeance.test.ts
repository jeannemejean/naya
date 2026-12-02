import { describe, it, expect, vi } from "vitest";

vi.mock("./plan-placement-deps", () => ({ depsPlacementPlan: {} }));
vi.mock("./plan-evenements-deps", () => ({ depsEvenements: {} }));
vi.mock("./plan-deps", () => ({ depsPlan: {} }));
vi.mock("../usage", () => ({ isAiBlocked: vi.fn() }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { fast: "f", smart: "s" } }));
vi.mock("../../db", () => ({ db: {} }));

import { trancherEcheance, type DepsEcheance } from "./plan-echeance";
import { friseDuPlan } from "../methodes/preparer";
import { jourPlus } from "./plan-placement";

const AUJ = "2026-12-07";
const PLAN = {
  methodeId: "premier-client-agence-creative", methodeVersion: 1, provisoire: false, methode: null,
  pointDeDepart: { reseau: false }, ajouts: [], reglages: [],
  echeance: jourPlus(AUJ, 26 * 7), echeanceProposee: false, aujourdhui: AUJ,
};
const jalons = friseDuPlan(PLAN as any).phases.map((p, i) => ({ phase: p.numero, milestoneId: 100 + i }));

function deps(suggeree: string | null): DepsEcheance & Record<string, any> {
  return {
    planValide: vi.fn(async () => ({ id: 9, userId: "u", goalId: 1, statut: "valide", jalons, echeanceSuggeree: suggeree, ...PLAN }) as any),
    majPlan: vi.fn(async () => {}), majObjectif: vi.fn(async () => {}), majEtape: vi.fn(async () => {}),
  };
}

describe("trancherEcheance", () => {
  const nouvelle = jourPlus(PLAN.echeance, 14);

  it("repousser : le plan, l'objectif et les dates des étapes suivent la nouvelle échéance", async () => {
    const d = deps(nouvelle);
    expect(await trancherEcheance("u", 1, true, d)).toEqual({ ok: true, echeance: nouvelle });
    expect(d.majPlan).toHaveBeenCalledWith(9, { echeance: nouvelle, echeanceSuggeree: null });
    expect(d.majObjectif).toHaveBeenCalledWith(1, { dueDate: new Date(`${nouvelle}T12:00:00Z`) });
    expect(d.majEtape).toHaveBeenCalledTimes(jalons.length);
    expect(d.majEtape.mock.calls.at(-1)).toEqual([jalons.at(-1)!.milestoneId, expect.objectContaining({ targetDate: nouvelle })]);
    expect(d.majEtape.mock.calls[0][1]).toMatchObject({ critique: true });
  });

  it("garder : seule la proposition disparaît", async () => {
    const d = deps(nouvelle);
    expect(await trancherEcheance("u", 1, false, d)).toEqual({ ok: true, echeance: PLAN.echeance });
    expect(d.majPlan).toHaveBeenCalledWith(9, { echeanceSuggeree: null });
    expect(d.majObjectif).not.toHaveBeenCalled();
    expect(d.majEtape).not.toHaveBeenCalled();
  });

  it("rien à trancher, ou pas de plan", async () => {
    expect(await trancherEcheance("u", 1, true, deps(null))).toEqual({ ok: false, erreur: "rien_a_trancher" });
    const d = deps(nouvelle);
    d.planValide = vi.fn(async () => undefined);
    expect(await trancherEcheance("u", 1, true, d)).toEqual({ ok: false, erreur: "introuvable" });
  });
});
