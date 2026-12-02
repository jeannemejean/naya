import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./plan-placement-deps", () => ({ depsPlacementPlan: {} }));
vi.mock("../usage", () => ({ isAiBlocked: vi.fn() }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { fast: "f", smart: "s" } }));
vi.mock("../../db", () => ({ db: {} }));

import { occurrences, placerFenetre, tachesDeLaFenetre, jourPlus } from "./plan-placement";
import { friseDuPlan } from "../methodes/preparer";
import type { DepsPlacementPlan } from "./plan-placement-deps";

const AUJ = "2026-12-07"; // lundi
const PLAN = {
  methodeId: "premier-client-agence-creative", methodeVersion: 1, provisoire: false, methode: null,
  pointDeDepart: { reseau: false }, ajouts: [], reglages: [],
  echeance: jourPlus(AUJ, 26 * 7), echeanceProposee: false, aujourdhui: AUJ,
};
const frise = friseDuPlan(PLAN as any);
const jalons = frise.phases.map((p, i) => ({ phase: p.numero, milestoneId: 100 + i }));
const fin = jourPlus(AUJ, 13);

describe("occurrences", () => {
  const levier = (id: string) => frise.phases.flatMap((p) => p.leviers).find((l) => l.id === id)!;
  it("1 par semaine sur 14 jours : 2 dates espacées de 7 jours", () => {
    const l = { ...levier("contenu-createurs") };
    expect(occurrences(l, frise.phases, AUJ, fin)).toEqual([AUJ, jourPlus(AUJ, 7)]);
  });
  it("levier piloté par un module ou sans cadence : aucune occurrence", () => {
    expect(occurrences(levier("prospection-froid"), frise.phases, AUJ, fin)).toEqual([]);
    expect(occurrences(levier("prise-de-parole"), frise.phases, AUJ, fin)).toEqual([]);
  });
});

describe("tachesDeLaFenetre", () => {
  it("phase 1 : 3 tâches d'étape critiques avec échéance dure à la fin de la phase, rien de la phase 2", () => {
    const t = tachesDeLaFenetre(frise, jalons, 1, AUJ, fin);
    const etapes = t.filter((x) => x.cle.endsWith("|etape"));
    expect(etapes).toHaveLength(3);
    expect(etapes.every((x) => x.critique && x.echeanceDure === frise.phases[0].fin && x.milestoneId === 100)).toBe(true);
    expect(t.some((x) => x.noeud === "presse")).toBe(false);
    expect(t.some((x) => x.noeud === "prospection-froid")).toBe(false);
  });
});

function deps(o: { placeJusqua?: string | null; refuser?: (d: any) => boolean } = {}) {
  const creees: any[] = [];
  const ligne: any = { id: 9, userId: "u", goalId: 1, statut: "valide", jalons, placeJusqua: o.placeJusqua ?? null, ...PLAN };
  const d: DepsPlacementPlan & { creees: any[]; ligne: any } = {
    creees, ligne,
    lirePlan: async () => ligne,
    plansValides: async () => [9],
    etapeActive: async () => ({ id: 100 }),
    projetDe: async () => 15,
    clesPlacees: async () => new Set(creees.map((c) => c.actionData.cle)),
    creer: vi.fn(async (_u: string, donnees: any) => {
      if (o.refuser?.(donnees)) return { ok: false as const, status: 400, message: "Saturday is not one of your work days." };
      creees.push(donnees);
      return { ok: true as const, tache: { id: creees.length } as any };
    }),
    majPlaceJusqua: vi.fn(async (_id: number, jour: string) => { ligne.placeJusqua = jour; }),
    aujourdhui: () => AUJ,
  };
  return d;
}

describe("placerFenetre", () => {
  const MAINTENANT = new Date("2026-12-07T08:00:00Z");
  beforeEach(() => vi.clearAllMocks());

  it("place la fenêtre, puis un second passage le même jour ne crée aucun doublon", async () => {
    const d = deps();
    const r1 = await placerFenetre("u", 9, MAINTENANT, d);
    expect(r1.creees).toBeGreaterThan(3);
    expect(d.creees.find((c) => c.title === frise.phases[0].etapes[0].titre)).toMatchObject({
      source: "plan_rebours", critique: true, milestoneId: 100, projectId: 15, goalId: 1,
      actionData: { planId: 9, echeanceDure: frise.phases[0].fin },
    });
    expect(d.ligne.placeJusqua).toBe(fin);
    const r2 = await placerFenetre("u", 9, MAINTENANT, d);
    expect(r2.creees).toBe(0);
  });

  it("le lendemain, seule la nouvelle journée de la fenêtre est examinée", async () => {
    const d = deps();
    await placerFenetre("u", 9, MAINTENANT, d);
    const avant = d.creees.length;
    d.aujourdhui = () => jourPlus(AUJ, 1);
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.creees.slice(avant).every((c) => c.scheduledDate === jourPlus(AUJ, 14))).toBe(true);
  });

  it("une occurrence un jour non travaillé passe au jour travaillé suivant", async () => {
    const ferie = jourPlus(AUJ, 7);
    const d = deps({ refuser: (x) => x.scheduledDate === ferie });
    const t = tachesDeLaFenetre(frise, jalons, 1, AUJ, fin).filter((x) => x.date === ferie);
    expect(t.length).toBeGreaterThan(0);
    await placerFenetre("u", 9, MAINTENANT, d);
    for (const x of t) expect(d.creees.find((c) => c.actionData.cle === x.cle)?.scheduledDate).toBe(jourPlus(AUJ, 8));
  });

  it("un refus en fin de fenêtre laisse placeJusqua à la veille de l'occurrence (rien de perdu)", async () => {
    const d = deps({ refuser: (x) => x.scheduledDate >= jourPlus(AUJ, 7) });
    await placerFenetre("u", 9, MAINTENANT, d);
    expect(d.ligne.placeJusqua).toBe(jourPlus(AUJ, 6));
  });

  it("plan remplacé : rien n'est placé", async () => {
    const d = deps();
    d.ligne.statut = "remplace";
    expect(await placerFenetre("u", 9, MAINTENANT, d)).toEqual({ creees: 0 });
  });
});
