import { describe, it, expect, vi } from "vitest";
vi.mock("../../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("../../storage", () => ({ storage: {} }));
vi.mock("../agent/depot", () => ({ depot: {} }));
const { apercuCouche, executerCouche, proposerCouchePour } = await import("./outil-couche");
import type { Couche } from "./couche";

const couche: Couche = { proposeeLe: "2026-12-08", campagnes: [
  { cle: "c6", origine: "existante", prospectionCampaignId: 6, nom: "Saisons", cible: null, offre: null, angle: null, marche: null, langue: null, raison: "Rattachée.", vagues: [{ date: "2027-01-11", nombre: 15 }] },
  { cle: "uk", origine: "nouvelle", prospectionCampaignId: null, nom: "UK", cible: "Mode UK", offre: "Concept de saison", angle: "Leur saison", marche: "GB", langue: "en", raison: "Saison anglaise.", vagues: [{ date: "2027-02-15", nombre: 18 }, { date: "2027-03-01", nombre: 18 }] },
  { cle: "be", origine: "piste", prospectionCampaignId: null, nom: "Belgique", cible: null, offre: null, angle: null, marche: null, langue: null, raison: "Marché voisin.", vagues: [] },
] };
const ctx = { userId: "u1", maintenant: new Date("2026-12-08T09:00:00Z") } as any;
const args = { objectifId: 7, planId: 1, couche };
const deps = (o: any = {}) => ({
  plan: vi.fn(async () => ({ id: 1, goalId: 7, statut: "valide" })),
  planValide: vi.fn(async () => ({ id: 1, goalId: 7, statut: "valide" })),
  projetDeLObjectif: vi.fn(async () => 15),
  enPause: vi.fn(async () => false),
  campagne: vi.fn(async (_u: string, id: number) => ({ id, status: "active", marche: null, langue: null, userId: "u1", projectId: 15 })),
  creerCampagne: vi.fn(async (d: any) => ({ id: 42, userId: "u1", projectId: 15, ...d })),
  majCampagne: vi.fn(async () => ({})),
  ensureRoutine: vi.fn(async () => ({})),
  ecrireCouche: vi.fn(async () => {}),
  placer: vi.fn(async () => ({ creees: 2 })),
  enAttente: vi.fn(async () => [] as any[]),
  preparer: vi.fn(async () => couche),
  proposer: vi.fn(async () => ({ id: 99 })),
  ...o,
});

describe("apercu de la couche", () => {
  it("une ligne par campagne, piste étiquetée « piste de Naya »", async () => {
    const a: any = await apercuCouche(ctx, args, deps());
    expect(a.changements).toHaveLength(3);
    expect(a.changements[0].libelle).toContain("rattachée");
    expect(a.changements[1].libelle).toContain("nouvelle campagne");
    expect(a.changements[2].libelle).toContain("piste de Naya");
    expect(a.changements[2].apres).toContain("recherche d'abord");
    expect(a.changements[1].apres).toContain("15 févr.");
  });
  it("plan remplacé → plan_absent", async () => {
    expect(await apercuCouche(ctx, args, deps({ plan: vi.fn(async () => ({ id: 1, goalId: 7, statut: "remplace" })) }))).toEqual({ erreur: "plan_absent" });
  });
});

describe("projet en pause", () => {
  it("aucune campagne ne se prépare ni ne se crée", async () => {
    const d = deps({ enPause: vi.fn(async () => true) });
    expect(await apercuCouche(ctx, args, d)).toEqual({ erreur: "projet_en_pause" });
    expect(await proposerCouchePour("u1", 7, ctx.maintenant, d)).toEqual({ erreur: "projet_en_pause" }); expect(d.preparer).not.toHaveBeenCalled();
    expect(await executerCouche(ctx, args, d)).toEqual({ reussis: [], echecs: ["Ce projet est en pause : reprends-le d'abord."] });
    for (const f of [d.creerCampagne, d.ecrireCouche, d.placer]) expect(f).not.toHaveBeenCalled();
  });
});

describe("exécution de la couche", () => {
  it("une nouvelle campagne est créée avec sa routine en pause", async () => {
    const d = deps();
    await executerCouche(ctx, args, d);
    expect(d.creerCampagne).toHaveBeenCalledWith(expect.objectContaining({ name: "UK", marche: "GB", langue: "en", status: "active", projectId: 15 }));
    expect(d.ensureRoutine).toHaveBeenCalledWith(expect.objectContaining({ actif: false, cible: { campaignId: 42 } }));
    const ecrite = d.ecrireCouche.mock.calls[0][2] as Couche;
    expect(ecrite.campagnes.find((c) => c.cle === "uk")!.prospectionCampaignId).toBe(42);
  });
  it("la stratégie en cours reçoit la campagne gardée ; si elle ne peut pas la noter, la validation passe quand même", async () => {
    const noterStrategie = vi.fn(async () => { throw new Error("panne"); }), d = deps({ noterStrategie });
    const b = await executerCouche(ctx, args, d);
    expect(noterStrategie).toHaveBeenCalledWith("u1", 1, d.ecrireCouche.mock.calls[0][2], ctx.maintenant); expect(b.echecs).toEqual([]); expect(d.placer).toHaveBeenCalled();
  });
  it("une existante mise en pause entre-temps est ignorée, le reste passe", async () => {
    const d = deps({ campagne: vi.fn(async (_u: string, id: number) => ({ id, status: "paused", userId: "u1" })) });
    const b = await executerCouche(ctx, args, d);
    expect(b.echecs.join(" ")).toContain("Saisons");
    expect((d.ecrireCouche.mock.calls[0][2] as Couche).campagnes.map((c) => c.cle)).toEqual(["uk", "be"]);
  });
  it("rien de gardé (tout échoue) : la couche précédente n'est pas écrasée", async () => {
    const d = deps({ campagne: vi.fn(async (_u: string, id: number) => ({ id, status: "paused", userId: "u1" })) });
    await executerCouche(ctx, { ...args, lignesRetenues: [0] }, d);
    expect(d.ecrireCouche).not.toHaveBeenCalled();
  });
  it("seules les lignes retenues", async () => {
    const d = deps();
    await executerCouche(ctx, { ...args, lignesRetenues: [2] }, d);
    expect(d.creerCampagne).not.toHaveBeenCalled();
    expect((d.ecrireCouche.mock.calls[0][2] as Couche).campagnes.map((c) => c.cle)).toEqual(["be"]);
  });
  it("une piste ne crée aucune campagne", async () => {
    const d = deps();
    await executerCouche(ctx, { ...args, couche: { ...couche, campagnes: [couche.campagnes[2]] } }, d);
    expect(d.creerCampagne).not.toHaveBeenCalled();
    expect(d.placer).toHaveBeenCalled();
  });
  it("une existante reçoit marché et langue seulement s'ils sont vides", async () => {
    const d = deps({ campagne: vi.fn(async (_u: string, id: number) => ({ id, status: "active", marche: "FR", langue: null, userId: "u1" })) });
    await executerCouche(ctx, { ...args, couche: { ...couche, campagnes: [{ ...couche.campagnes[0], marche: "GB", langue: "en" }] } }, d);
    expect(d.majCampagne).toHaveBeenCalledWith(6, "u1", { langue: "en" });
  });
});

describe("proposer-couche", () => {
  it("une proposition en attente → deja_en_attente", async () => {
    const d = deps({ enAttente: vi.fn(async () => [{ id: 3, arguments: { objectifId: 7 } }]) });
    expect(await proposerCouchePour("u1", 7, new Date(), d)).toEqual({ erreur: "deja_en_attente" });
    expect(d.preparer).not.toHaveBeenCalled();
  });
  it("sinon : prépare puis propose", async () => {
    const d = deps();
    expect(await proposerCouchePour("u1", 7, new Date(), d)).toEqual({ id: 99 });
    expect(d.proposer).toHaveBeenCalledWith("u1", 7, 1, couche, expect.any(Date));
  });
});

describe("validation réelle de la couche", () => {
  it("l'empreinte ne cite que des tables que validerProposition sait relire (sinon 409 expiree)", async () => {
    const { tableLisible } = await import("../agent/propositions");
    const a: any = await apercuCouche(ctx, args, deps());
    for (const e of a.empreinte) expect(tableLisible(e.table)).toBe(true);
  });
});

describe("proposer-couche : Refaire", () => {
  it("la proposition remplacée (ignorer) ne bloque pas la nouvelle", async () => {
    const d = deps({ enAttente: vi.fn(async () => [{ id: 3, arguments: { objectifId: 7 } }]) });
    expect(await proposerCouchePour("u1", 7, new Date(), d, { ignorer: 3 })).toEqual({ id: 99 });
  });
});
