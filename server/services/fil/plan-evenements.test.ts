import { describe, it, expect, vi } from "vitest";

vi.mock("./plan-evenements-deps", () => ({ depsEvenements: {} }));
vi.mock("./plan-placement-deps", () => ({ depsPlacementPlan: {} }));
vi.mock("../usage", () => ({ isAiBlocked: vi.fn() }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { fast: "f", smart: "s" } }));
vi.mock("../../db", () => ({ db: {} }));

import { phaseVisee, phasesAFranchir, traiterEvenements, reelRemarquable } from "./plan-evenements";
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

function deps(o: { active?: number; reponses?: { id: number }[]; evenements?: string[]; critiques?: number[]; reels?: any[] | null } = {}) {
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
    reels: vi.fn(async () => o.reels ?? null),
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

  it("phase active avec une tâche critique ouverte → rien ne bouge, la réponse reste à traiter", async () => {
    const d = deps({ critiques: [101] });
    await traiterEvenements("u", 9, MAINTENANT, d);
    expect(d.confirmer).not.toHaveBeenCalled();
    expect(d.notes).toEqual([]);
  });

  it("une erreur de lecture ne remonte pas", async () => {
    const d = deps();
    d.etapes = async () => { throw new Error("base"); };
    await expect(traiterEvenements("u", 9, MAINTENANT, d)).resolves.toBeUndefined();
  });
});

const NOW = new Date("2026-12-07T06:00:00Z");
const reel = (vues: number | null, joursAvant: number, url: string | null = `https://r/${vues}-${joursAvant}`) => ({
  reseau: "instagram_reels", publieLe: new Date(NOW.getTime() - joursAvant * 86_400_000).toISOString(),
  texte: `Réel ${vues}`, url, portee: null, vues, interactions: null, enregistrements: null, partages: null,
});
const habituels = [reel(1000, 20), reel(1000, 30), reel(900, 40), reel(1000, 50)];

describe("reelRemarquable", () => {
  it("moins de 5 réels mesurés : rien", () => expect(reelRemarquable(habituels, NOW, new Set())).toBeNull());
  it("médiane nulle : rien", () => expect(reelRemarquable([0, 0, 0, 0, 5].map((v, i) => reel(v, i + 1)), NOW, new Set())).toBeNull());
  it("2 300 vues pour une médiane de 1 000, publié il y a 2 jours : ratio 2,3", () => {
    expect(reelRemarquable([...habituels, reel(2300, 2)], NOW, new Set())).toEqual({ cle: "reel|https://r/2300-2", texte: "Réel 2300", ratio: 2.3 });
  });
  it("déjà vu : rien", () => expect(reelRemarquable([...habituels, reel(2300, 2)], NOW, new Set(["reel|https://r/2300-2"]))).toBeNull());
  it("publié il y a 10 jours : rien", () => expect(reelRemarquable([...habituels, reel(2300, 10)], NOW, new Set())).toBeNull());
  it("sans url : la clé prend la date de publication", () => {
    const r = reel(2300, 2, null);
    expect(reelRemarquable([...habituels, r], NOW, new Set())?.cle).toBe(`reel|${r.publieLe}`);
  });
});

describe("traiterEvenements : réel (jour non travaillé)", () => {
  it("refusé un jour non travaillé : posé au jour suivant", async () => {
    const d = deps({ reponses: [], reels: [...habituels, reel(2300, 2)] });
    d.creer = vi.fn(async (_u: string, x: any) => x.scheduledDate === AUJ
      ? { ok: false as const, status: 400, message: "Saturday is not one of your work days." }
      : { ok: true as const, tache: { id: 1 } as any });
    await traiterEvenements("u", 9, NOW, d);
    expect(d.creer).toHaveBeenCalledTimes(2);
    expect(d.creer.mock.calls[1][1].scheduledDate).toBe(jourPlus(AUJ, 1));
    expect(d.notes).toEqual(["reel|https://r/2300-2"]);
  });
});

describe("traiterEvenements : réel", () => {
  it("pas de relevé : aucune tâche", async () => {
    const d = deps({ reponses: [], reels: null });
    await traiterEvenements("u", 9, NOW, d);
    expect(d.creer).not.toHaveBeenCalled();
  });
  it("un réel à 2× la médiane : une tâche dans l'étape en cours, clé notée, ligne declenche", async () => {
    const d = deps({ reponses: [], reels: [...habituels, reel(2300, 2)] });
    await traiterEvenements("u", 9, NOW, d);
    expect(d.creer).toHaveBeenCalledTimes(1);
    expect(d.creer.mock.calls[0][1]).toMatchObject({
      title: "Prolonger le réel « Réel 2300 » : article Substack ou réel dérivé",
      pourquoi: "Il fait 2,3 fois ta médiane de vues.", source: "plan_rebours", scheduledDate: AUJ,
      estimatedDuration: 45, milestoneId: 101, projectId: 15, goalId: 1,
      actionData: { planId: 9, cle: "reel|https://r/2300-2", noeud: "reel" },
    });
    expect(d.notes).toEqual(["reel|https://r/2300-2"]);
    const { insertTaskSchema } = await import("@shared/schema");
    expect(() => insertTaskSchema.parse({ ...d.creer.mock.calls[0][1], userId: "u" })).not.toThrow();
    expect(d.lignes[0]).toMatchObject({ action: "declenche", taskId: 1 });
  });
});

describe("traiterEvenements : réel, articles actifs (chantier D)", () => {
  it("article actif : plus de tâche Prolonger le réel", async () => {
    const avant = process.env.ARTICLES_USERS;
    process.env.ARTICLES_USERS = "u";
    try {
      const d = deps({ reponses: [], reels: [...habituels, reel(2300, 2)] });
      await traiterEvenements("u", 9, NOW, d);
      expect(d.creer).not.toHaveBeenCalled();
    } finally {
      if (avant === undefined) delete process.env.ARTICLES_USERS; else process.env.ARTICLES_USERS = avant;
    }
  });
});

describe("traiterEvenements : toutes les étapes de la phase faites (3 déc. 2026)", () => {
  const MAINTENANT = new Date("2026-12-07T06:00:00Z");
  const etapesP1 = frise.phases[0].etapes.map((e) => `${e.id}|etape`);
  const avec = (faites: string[], o: Parameters<typeof deps>[0] = {}) => {
    const d = deps({ active: 1, reponses: [], ...o });
    d.etapesPlacees = vi.fn(async () => new Map(etapesP1.map((c) => [c, { completed: faites.includes(c) }])));
    return d;
  };

  it("les trois fondations cochées : la phase 1 se termine, ligne annulable, clé notée", async () => {
    const d = avec(etapesP1);
    await traiterEvenements("u", 9, MAINTENANT, d);
    expect(d.confirmer).toHaveBeenCalledWith(100);
    expect(d.lignes).toHaveLength(1);
    expect(d.lignes[0]).toMatchObject({ action: "phase_avancee", raison: "Toutes les étapes de cette phase sont faites : la frise passe à la suivante.", avant: { title: "Phase 1" }, apres: { title: "Phase 2" } });
    expect(d.notes).toContain("fin|100");
  });
  it("une fondation encore ouverte : rien", async () => {
    const d = avec(etapesP1.slice(0, 2));
    await traiterEvenements("u", 9, MAINTENANT, d);
    expect(d.confirmer).not.toHaveBeenCalled();
  });
  it("déjà terminée une fois (puis annulée) : pas de nouvelle fin automatique", async () => {
    const d = avec(etapesP1, { evenements: ["fin|100"] });
    await traiterEvenements("u", 9, MAINTENANT, d);
    expect(d.confirmer).not.toHaveBeenCalled();
  });
});
