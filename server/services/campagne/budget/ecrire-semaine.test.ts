import { describe, expect, it, vi } from "vitest";
import { campagnesPrioritaires, ecrireSemaine, ecrireSemainesCourantes, lundiAEcrire, lundiARattraper, placesRestantes, type DepsSemaine } from "./ecrire-semaine";
import type { PiecePlan } from "./pieces";

const piece = (o: Partial<PiecePlan>): PiecePlan => ({
  phase: 1, week: "Week 10", platform: "instagram", format: "Carousel", angle: "x", pillar: "p", goal: "g", copyDirections: "", ...o,
});

// Campagnes débutant le 8 oct. 2026 : la semaine du 7 déc. est leur semaine 10.
function deps(over: Partial<DepsSemaine> = {}, plans?: { a: PiecePlan[]; b: PiecePlan[] }) {
  const p = plans ?? {
    a: [piece({ angle: "A1" }), piece({ angle: "A2" })],
    b: [piece({ angle: "B1" }), piece({ angle: "DM", platform: "instagram-dm" })],
  };
  const camp = (id: number, plan: PiecePlan[]) => ({ id, projectId: 15, startDate: "2026-10-08", endDate: "2027-01-06", channels: [{ platform: "instagram" }, { platform: "linkedin" }], contentPlan: plan, phases: null });
  const d: DepsSemaine = {
    projetsAvecBudget: vi.fn(async () => [{ id: 15, budget: { habituel: 1, max: 2 } }]),
    campagnesActives: vi.fn(async () => [camp(1, p.a), camp(2, p.b)]),
    postsDeLaSemaine: vi.fn(async () => []),
    objectifPrioritaire: vi.fn(async () => ({ campaignIds: [2] })),
    titresPrevus: vi.fn(async () => new Set<string>()),
    placer: vi.fn(async (_u, _c, plan) => ({ ids: plan.map((_: unknown, i: number) => 500 + i) })),
    essaisDeLaSemaine: vi.fn(async () => []),
    placerEssai: vi.fn(async () => 900),
    marquerMaterialisees: vi.fn(async (campaignId: number, index: number[], lundi: string) => {
      const plan = campaignId === 1 ? p.a : p.b;
      for (const i of index) plan[i].materialisee = lundi;
    }),
    ...over,
  };
  return d;
}

describe("ecrireSemaine", () => {
  it("budget 1 : une source, celle de la campagne prioritaire, avec ses déclinaisons ; le message privé passe à part", async () => {
    const d = deps();
    const r = await ecrireSemaine("u", "2026-12-07", "2026-12-04", d);
    expect(r).toEqual({ sources: 1, declinaisons: 1 });
    const appels = (d.placer as any).mock.calls;
    expect(appels).toHaveLength(1);
    const [, campagne, plan, lundi, apartirDe] = appels[0];
    expect(campagne.id).toBe(2);
    expect(plan.map((x: any) => [x.angle, x.platform, x.declineDe ?? null])).toEqual([
      ["B1", "instagram", null], ["B1", "linkedin", 0], ["DM", "instagram-dm", null],
    ]);
    expect([lundi, apartirDe]).toEqual(["2026-12-07", "2026-12-05"]);
    expect(d.marquerMaterialisees).toHaveBeenCalledWith(2, [0, 1], "2026-12-07");
  });

  it("deuxième passage : rien de plus (pièce écrite, budget atteint)", async () => {
    const plans = { a: [piece({ angle: "A1" })], b: [piece({ angle: "B1" })] };
    const d = deps({}, plans);
    await ecrireSemaine("u", "2026-12-07", "2026-12-04", d);
    (d.postsDeLaSemaine as any).mockResolvedValue([{ scheduledFor: new Date("2026-12-08T09:00:00Z"), sourceId: null, platform: "instagram" }]);
    (d.placer as any).mockClear();
    const r = await ecrireSemaine("u", "2026-12-07", "2026-12-04", d);
    expect(r).toEqual({ sources: 0, declinaisons: 0 });
    expect(d.placer).not.toHaveBeenCalled();
  });

  it("une source déjà prévue (post manuel) remplit le budget", async () => {
    const d = deps({ postsDeLaSemaine: vi.fn(async () => [{ scheduledFor: new Date("2026-12-09T09:00:00Z"), sourceId: null, platform: "linkedin" }]) },
      { a: [piece({ angle: "A1" })], b: [piece({ angle: "B1" })] });
    expect(await ecrireSemaine("u", "2026-12-07", "2026-12-04", d)).toEqual({ sources: 0, declinaisons: 0 });
  });

  it("campagne en semaine 1 ou 2 : plafond max", async () => {
    const plans = { a: [piece({ week: "Week 1", angle: "A1" }), piece({ week: "Week 1", angle: "A2" })], b: [] };
    const d = deps({ campagnesActives: vi.fn(async () => [{ id: 1, projectId: 15, startDate: "2026-12-07", endDate: null, channels: [{ platform: "instagram" }], contentPlan: plans.a, phases: null }]) }, plans);
    expect((await ecrireSemaine("u", "2026-12-07", "2026-12-04", d)).sources).toBe(2);
  });

  it("`sauf` : ce projet n'est pas écrit", async () => {
    const d = deps();
    expect(await ecrireSemaine("u", "2026-12-07", "2026-12-04", d, { sauf: new Set([15]) })).toEqual({ sources: 0, declinaisons: 0 });
    expect(d.placer).not.toHaveBeenCalled();
    expect((await ecrireSemaine("u", "2026-12-07", "2026-12-04", d, { sauf: new Set([16]) })).sources).toBe(1);
  });

  it("aucun projet avec budget : rien n'est placé", async () => {
    const d = deps({ projetsAvecBudget: vi.fn(async () => []) });
    expect(await ecrireSemaine("u", "2026-12-07", "2026-12-04", d)).toEqual({ sources: 0, declinaisons: 0 });
    expect(d.placer).not.toHaveBeenCalled();
  });
});

describe("sujets déjà en post", () => {
  it("une pièce dont un post programmé de la campagne porte le titre n'est pas réécrite", async () => {
    const d = deps({ titresPrevus: vi.fn(async (_u: string, campaignId: number) => new Set(campaignId === 2 ? ["B1"] : [])) },
      { a: [piece({ angle: "A1" })], b: [piece({ angle: "B1" })] });
    await ecrireSemaine("u", "2026-12-07", "2026-12-04", d);
    const [, campagne, plan] = (d.placer as any).mock.calls[0];
    expect(campagne.id).toBe(1);
    expect(plan[0].angle).toBe("A1");
  });
});

describe("ce qui n'a pas pu être placé", () => {
  it("une pièce non placée (plus de jour libre) n'est ni comptée ni marquée écrite", async () => {
    const plans = { a: [piece({ angle: "A1" })], b: [piece({ angle: "B1" })] };
    const d = deps({ placer: vi.fn(async (_u, _c, plan) => ({ ids: plan.map(() => null) })) }, plans);
    expect(await ecrireSemaine("u", "2026-12-07", "2026-12-04", d)).toEqual({ sources: 0, declinaisons: 0 });
    expect(d.marquerMaterialisees).toHaveBeenCalledWith(2, [], "2026-12-07");
  });
  it("une relance en message privé déjà programmée n'est pas réécrite", async () => {
    const d = deps({ titresPrevus: vi.fn(async () => new Set(["DM"])) });
    await ecrireSemaine("u", "2026-12-07", "2026-12-04", d);
    const [, , plan] = (d.placer as any).mock.calls[0];
    expect(plan.map((x: any) => x.angle)).not.toContain("DM");
  });
});

describe("écritures simultanées (matin + lancement)", () => {
  it("deux appels en même temps : le second voit le budget atteint, rien en double", async () => {
    const plans = { a: [piece({ angle: "A1" })], b: [piece({ angle: "B1" }), piece({ angle: "B2" })] };
    const poses: any[] = [];
    const d = deps({
      postsDeLaSemaine: vi.fn(async () => poses.map(() => ({ scheduledFor: new Date("2026-12-08T09:00:00Z"), sourceId: null, platform: "instagram" }))),
      placer: vi.fn(async (_u, _c, plan) => { await new Promise((r) => setTimeout(r, 5)); poses.push(plan[0]); return { ids: plan.map((_: unknown, i: number) => 900 + i) }; }),
    }, plans);
    const [r1, r2] = await Promise.all([ecrireSemaine("u", "2026-12-07", "2026-12-04", d), ecrireSemaine("u", "2026-12-07", "2026-12-04", d)]);
    expect(r1.sources + r2.sources).toBe(1);
  });
});

describe("rattrapage", () => {
  it("lundiARattraper : du lundi au mercredi seulement", () => {
    expect(["2026-12-14", "2026-12-16", "2026-12-17", "2026-12-20"].map(lundiARattraper)).toEqual(["2026-12-14", "2026-12-14", null, null]);
  });
  it("siVide : un projet qui a déjà un contenu cette semaine n'est pas touché", async () => {
    const d = deps({ projetsAvecBudget: vi.fn(async () => [{ id: 15, budget: { habituel: 2, max: 2 } }]),
      postsDeLaSemaine: vi.fn(async () => [{ scheduledFor: new Date("2026-12-07T09:00:00Z"), sourceId: null, platform: "linkedin" }]) });
    expect(await ecrireSemaine("u", "2026-12-07", "2026-12-08", d, { siVide: true })).toEqual({ sources: 0, declinaisons: 0 });
    expect(d.placer).not.toHaveBeenCalled();
  });
  it("siVide : des posts jetés à la corbeille comptent, une semaine vidée exprès n'est pas réécrite", async () => {
    const d = deps({ projetsAvecBudget: vi.fn(async () => [{ id: 15, budget: { habituel: 2, max: 2 } }]),
      postsDeLaSemaine: vi.fn(async (_u: string, _p: number, _l: string, avecCorbeille?: boolean) => (avecCorbeille ? [{ scheduledFor: new Date("2026-12-07T09:00:00Z"), sourceId: null, platform: "linkedin" }] : [])) });
    expect(await ecrireSemaine("u", "2026-12-07", "2026-12-08", d, { siVide: true })).toEqual({ sources: 0, declinaisons: 0 });
    expect(d.placer).not.toHaveBeenCalled();
  });
  it("seulement : les autres projets ne sont pas touchés", async () => {
    const d = deps({ projetsAvecBudget: vi.fn(async () => [{ id: 15, budget: { habituel: 2, max: 2 } }, { id: 16, budget: { habituel: 2, max: 2 } }]) });
    await ecrireSemaine("u", "2026-12-07", "2026-12-08", d, { seulement: 16 });
    expect((d.campagnesActives as any).mock.calls.map((c: any[]) => c[1])).toEqual([16]);
  });
  it("siVide : une semaine vide reçoit d'abord ses sujets, puis celui de la semaine d'avant", async () => {
    const plans = { a: [piece({ week: "Week 9", angle: "Retard" }), piece({ angle: "Semaine" })], b: [] };
    const d = deps({ projetsAvecBudget: vi.fn(async () => [{ id: 15, budget: { habituel: 2, max: 2 } }]), objectifPrioritaire: vi.fn(async () => ({ campaignIds: [] })) }, plans);
    await ecrireSemaine("u", "2026-12-07", "2026-12-08", d, { siVide: true });
    const plan = (d.placer as any).mock.calls[0][2];
    expect(plan.filter((x: any) => x.declineDe == null).map((x: any) => x.angle)).toEqual(["Semaine", "Retard"]);
    expect((d.placer as any).mock.calls[0][4]).toBe("2026-12-09");
  });
});

describe("lundiAEcrire", () => {
  it("du jeudi au dimanche : le lundi suivant ; sinon rien", () => {
    expect(lundiAEcrire("2026-12-10")).toBe("2026-12-14");
    expect(lundiAEcrire("2026-12-13")).toBe("2026-12-14");
    expect(lundiAEcrire("2026-12-08")).toBeNull();
  });
});

describe("campagnesPrioritaires", () => {
  const cs = [
    { id: 7, campaignType: "lead_generation", linkedProspectionCampaignId: null },
    { id: 8, campaignType: "visibility", linkedProspectionCampaignId: null },
    { id: 9, campaignType: "visibility", linkedProspectionCampaignId: 3 },
  ];
  it("avec un plan validé : celles qui visent des clients", () => {
    expect(campagnesPrioritaires(cs, true)).toEqual([7, 9]);
  });
  it("sans plan validé : aucune", () => {
    expect(campagnesPrioritaires(cs, false)).toEqual([]);
  });
});

describe("placesRestantes", () => {
  const c = (startDate: string) => ({ id: 1, projectId: 15, startDate, endDate: null, channels: null, contentPlan: [], phases: null });
  it("plafond moins les sources déjà prévues, jamais négatif", () => {
    const post = { scheduledFor: new Date("2026-12-08T09:00:00Z"), sourceId: null, platform: "instagram" };
    expect(placesRestantes({ habituel: 1, max: 2 }, [c("2026-10-08")], [], "2026-12-07")).toBe(1);
    expect(placesRestantes({ habituel: 1, max: 2 }, [c("2026-12-03")], [post], "2026-12-07")).toBe(1); // semaine 2 : lancement
    expect(placesRestantes({ habituel: 1, max: 2 }, [c("2026-10-08")], [post, post], "2026-12-07")).toBe(0);
  });
});

describe("ecrireSemainesCourantes", () => {
  it("un mardi : la semaine courante seulement ; un jeudi : aussi la suivante", async () => {
    const d = deps({ projetsAvecBudget: vi.fn(async () => []) });
    await ecrireSemainesCourantes("u", "2026-12-08", d);
    expect((d.projetsAvecBudget as any).mock.calls.length).toBe(1);
    await ecrireSemainesCourantes("u", "2026-12-10", d);
    expect((d.projetsAvecBudget as any).mock.calls.length).toBe(3);
  });
});

describe("essais (atelier v2, « Tes envies »)", () => {
  const essai = { id: 3, titre: "Carrousels décryptage", consigne: "Décrypter une campagne réelle.", format: "carrousel", reseau: "instagram", pilier: null, dejaPlace: false };

  it("agence {1,2} : un essai et une campagne → l'essai d'abord, 2 sources en tout", async () => {
    const d = deps({ essaisDeLaSemaine: vi.fn(async () => [essai]) });
    const r = await ecrireSemaine("u", "2026-12-07", "2026-12-04", d);
    expect(d.placerEssai).toHaveBeenCalledWith("u", 15, essai, "2026-12-07", "2026-12-05");
    expect(r.sources).toBe(2);
    expect((d.placer as any).mock.calls.flatMap((c: any[]) => c[2]).filter((x: any) => x.declineDe == null && x.platform !== "instagram-dm")).toHaveLength(1);
  });

  it("projet sans campagne active : le post d'essai est quand même placé", async () => {
    const d = deps({ campagnesActives: vi.fn(async () => []), essaisDeLaSemaine: vi.fn(async () => [essai]) });
    const r = await ecrireSemaine("u", "2026-12-07", "2026-12-04", d);
    expect(d.placerEssai).toHaveBeenCalledTimes(1);
    expect(r.sources).toBe(1);
  });

  it("essai déjà placé ce lundi : pas de second post, mais le plafond reste au max", async () => {
    const d = deps({
      essaisDeLaSemaine: vi.fn(async () => [{ ...essai, dejaPlace: true }]),
      postsDeLaSemaine: vi.fn(async () => [{ scheduledFor: new Date("2026-12-08T09:00:00Z"), sourceId: null, platform: "instagram" }]),
    });
    const r = await ecrireSemaine("u", "2026-12-07", "2026-12-04", d);
    expect(d.placerEssai).not.toHaveBeenCalled();
    expect(r.sources).toBe(1);
  });

  it("sans essai : plafond habituel inchangé", async () => {
    const d = deps();
    expect((await ecrireSemaine("u", "2026-12-07", "2026-12-04", d)).sources).toBe(1);
  });
});

describe("ecrireSemaine avec relecture (lot 2)", () => {
  it("relit chaque campagne avant de choisir, seulement pour une semaine à venir, et place la pièce relue", async () => {
    const d = deps();
    const relire = vi.fn(async (c: any) => (c.id === 2 ? { ...c, contentPlan: c.contentPlan.map((p: PiecePlan, i: number) => (i === 0 ? { ...p, angle: "B1 relue" } : p)) } : c));
    await ecrireSemaine("u", "2026-12-07", "2026-12-04", d, { relire });
    expect(relire).toHaveBeenCalledTimes(2);
    expect(relire.mock.calls[0][1]).toBe("2026-12-07");
    const placees = (d.placer as any).mock.calls.flatMap((c: any[]) => c[2].map((p: PiecePlan) => p.angle));
    expect(placees).toContain("B1 relue");
  });

  it("ne relit pas la semaine en cours", async () => {
    const d = deps();
    const relire = vi.fn(async (c: any) => c);
    await ecrireSemaine("u", "2026-12-07", "2026-12-08", d, { relire });
    expect(relire).not.toHaveBeenCalled();
  });

  it("une relecture en échec garde la campagne telle quelle", async () => {
    const d = deps();
    const relire = vi.fn(async () => { throw new Error("IA en panne"); });
    const r = await ecrireSemaine("u", "2026-12-07", "2026-12-04", d, { relire });
    expect(r).toEqual({ sources: 1, declinaisons: 1 });
  });
});

describe("ecrireSemaine avec relecture : pas d'IA pour rien", () => {
  it("budget déjà plein : aucune relecture", async () => {
    const plein = [0, 1].map(() => ({ scheduledFor: "2026-12-08T09:00:00Z", sourceId: null, platform: "instagram" }));
    const d = deps({ postsDeLaSemaine: vi.fn(async () => plein) });
    const relire = vi.fn(async (c: any) => c);
    await ecrireSemaine("u", "2026-12-07", "2026-12-04", d, { relire });
    expect(relire).not.toHaveBeenCalled();
  });
  it("campagne sans sujet à écrire (déjà posté) : pas relue", async () => {
    const d = deps({ titresPrevus: vi.fn(async (_u: string, cid: number) => new Set(cid === 1 ? ["A1", "A2"] : [])) });
    const relire = vi.fn(async (c: any) => c);
    await ecrireSemaine("u", "2026-12-07", "2026-12-04", d, { relire });
    expect(relire.mock.calls.map((c: any[]) => c[0].id)).toEqual([2]);
  });
});
