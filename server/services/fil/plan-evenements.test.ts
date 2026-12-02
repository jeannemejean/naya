import { describe, it, expect, vi } from "vitest";

vi.mock("./plan-evenements-deps", () => ({ depsEvenements: {} }));
vi.mock("./plan-placement-deps", () => ({ depsPlacementPlan: {} }));
vi.mock("../usage", () => ({ isAiBlocked: vi.fn() }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { fast: "f", smart: "s" } }));
vi.mock("../../db", () => ({ db: {} }));

import { phaseVisee, phasesAFranchir, traiterEvenements } from "./plan-evenements";
import type { DepsEvenements } from "./plan-evenements-deps";
import { friseDuPlan } from "../methodes/preparer";
import { jourPlus } from "./plan-placement";

const AUJ = "2026-12-07";
const PLAN = {
  methodeId: "premier-client-agence-creative", methodeVersion: 1, provisoire: false, methode: null,
  pointDeDepart: { reseau: false }, ajouts: [], reglages: [],
  echeance: jourPlus(AUJ, 26 * 7), echeanceProposee: false, aujourdhui: AUJ,
};
const frise = friseDuPlan(PLAN as any);
const jalons = frise.phases.map((p, i) => ({ phase: p.numero, milestoneId: 100 + i }));
const VALIDE = new Date("2026-12-01T10:00:00Z");

describe("phaseVisee / phasesAFranchir", () => {
  it("la prospection vise les contacts chauds (phase 3)", () => expect(phaseVisee(frise)).toBe(3));
  it("franchit jusqu'à la phase visée, jamais par-dessus une critique ouverte", () => {
    expect(phasesAFranchir(2, 3, new Set())).toEqual([2]);
    expect(phasesAFranchir(1, 3, new Set([1]))).toEqual([]);
    expect(phasesAFranchir(1, 3, new Set([2]))).toEqual([1]);
    expect(phasesAFranchir(3, 3, new Set())).toEqual([]);
  });
});

function deps(o: { active?: number; reponses?: { id: number }[]; evenements?: string[]; critiques?: number[] } = {}) {
  const active = o.active ?? 2;
  const ligne: any = { id: 9, userId: "u", goalId: 1, statut: "valide", jalons, evenements: o.evenements ?? [], createdAt: VALIDE, ...PLAN };
  const etapes = jalons.map((j) => ({
    id: j.milestoneId, title: `Phase ${j.phase}`, order: j.phase,
    status: j.phase < active ? "completed" : j.phase === active ? "unlocked" : "locked",
    completedAt: j.phase < active ? new Date("2026-12-03T10:00:00Z") : null, activatedAt: null,
  }));
  const d: DepsEvenements & { notes: string[]; lignes: any[] } = {
    notes: [], lignes: [],
    lirePlan: async () => ligne,
    projetDe: async () => 15,
    etapes: async () => etapes,
    critiquesOuvertes: async (_u, ids) => new Set(ids.filter((id) => (o.critiques ?? []).includes(id))),
    reponsesPositives: vi.fn(async () => o.reponses ?? [{ id: 55 }]),
    confirmer: vi.fn(async () => ({})),
    noterEvenements: vi.fn(async (_p, cles) => { d.notes.push(...cles); }),
    journal: vi.fn(async (l: any[]) => { d.lignes.push(...l); }),
    reels: async () => null,
    creer: vi.fn(async () => ({ ok: true as const, tache: { id: 1 } as any })),
    aujourdhui: () => AUJ,
  };
  return d as any;
}

describe("traiterEvenements : réponse positive", () => {
  const MAINTENANT = new Date("2026-12-07T06:00:00Z");

  it("réponse positive en phase 2 → étape 2 confirmée, ligne phase_avancee, clé notée", async () => {
    const d = deps();
    await traiterEvenements("u", 9, MAINTENANT, d);
    expect(d.confirmer).toHaveBeenCalledTimes(1);
    expect(d.confirmer).toHaveBeenCalledWith(101);
    expect(d.lignes).toHaveLength(1);
    expect(d.lignes[0]).toMatchObject({
      userId: "u", action: "phase_avancee", taskId: null, contentId: null,
      raison: "Un prospect a répondu positivement : la frise avance.",
      avant: { title: "Phase 2" }, apres: { title: "Phase 3", scheduledDate: AUJ },
    });
    expect(d.lignes[0].avant.etapes).toContainEqual({ id: 101, status: "unlocked", completedAt: null, activatedAt: null });
    expect(d.notes).toEqual(["rep|55"]);
  });

  it("réponse antérieure à la validation → rien : la lecture part de la validation du plan", async () => {
    const d = deps({ reponses: [] });
    await traiterEvenements("u", 9, MAINTENANT, d);
    expect(d.reponsesPositives).toHaveBeenCalledWith("u", 15, VALIDE);
    expect(d.confirmer).not.toHaveBeenCalled();
  });

  it("clé déjà notée (avance annulée) → rien", async () => {
    const d = deps({ evenements: ["rep|55"] });
    await traiterEvenements("u", 9, MAINTENANT, d);
    expect(d.confirmer).not.toHaveBeenCalled();
    expect(d.notes).toEqual([]);
  });

  it("déjà en phase 3 → aucune confirmation, clé notée", async () => {
    const d = deps({ active: 3 });
    await traiterEvenements("u", 9, MAINTENANT, d);
    expect(d.confirmer).not.toHaveBeenCalled();
    expect(d.notes).toEqual(["rep|55"]);
  });

  it("phase active avec une tâche critique ouverte → rien ne bouge, clé notée", async () => {
    const d = deps({ critiques: [101] });
    await traiterEvenements("u", 9, MAINTENANT, d);
    expect(d.confirmer).not.toHaveBeenCalled();
    expect(d.notes).toEqual(["rep|55"]);
  });

  it("une erreur de lecture ne remonte pas", async () => {
    const d = deps();
    d.etapes = async () => { throw new Error("base"); };
    await expect(traiterEvenements("u", 9, MAINTENANT, d)).resolves.toBeUndefined();
  });
});
