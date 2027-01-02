// Les routes du fil : la porte (à qui est la campagne, corps valides) et ce qui est rendu. Les règles
// sont testées dans services/prospection. `./auth`, `./storage` et les accès réels sont mockés.
import express from "express";
import http from "node:http";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const s = vi.hoisted(() => ({
  getProspectionCampaign: vi.fn(), getProspectionCampaigns: vi.fn(), getSequenceSteps: vi.fn(async () => []),
  getLeadsByCampaign: vi.fn(async () => []), getMessagesEcrits: vi.fn(async () => []), getEnvoisEtapes: vi.fn(async () => []), creerSalve: vi.fn(async () => ({ id: 1 })),
}));
vi.mock("./storage", () => ({ storage: s }));
const d = vi.hoisted(() => ({ lireFil: vi.fn(), prochainsDeparts: vi.fn(), depsProgrammer: {}, depsTri: {}, depsRajouter: {} }));
vi.mock("./services/prospection/fil-deps", () => d);
const regles = vi.hoisted(() => ({ programmer: vi.fn(), deprogrammer: vi.fn(), validerTri: vi.fn(), rajouter: vi.fn() }));
vi.mock("./services/prospection/programmer", () => ({ programmer: regles.programmer, deprogrammer: regles.deprogrammer }));
vi.mock("./services/prospection/trier", () => ({ validerTri: regles.validerTri }));
vi.mock("./services/prospection/rajouter", () => ({ rajouter: regles.rajouter }));

const { registerFilProspectionRoutes } = await import("./routes-prospection-fil");
const app = express();
app.use(express.json());
registerFilProspectionRoutes(app);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const base = `http://127.0.0.1:${(server.address() as any).port}`;
afterAll(() => { server.close(); });

const lire = (chemin: string) => fetch(base + chemin);
const poster = (chemin: string, corps: unknown) =>
  fetch(base + chemin, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

const CAMPAGNE = { id: 5, userId: "user-1", name: "Angleterre", status: "active" };
const personne = (id: number, o: any = {}) => ({ id, campagneId: 5, nom: `P${id}`, etape: "a_toi", motif: "relire", canal: null, le: null, email: null, linkedin: true, valide: false, raison: null, avis: null, poste: null, entreprise: null, ...o });
const DEPART = { parJour: 5, creneaux: ["2027-01-04T08:00:00.000Z"] };

beforeEach(() => {
  vi.clearAllMocks();
  s.getProspectionCampaign.mockImplementation(async (id: number) => (id === 5 ? CAMPAGNE : id === 9 ? { id: 9, userId: "autre" } : undefined));
  s.getProspectionCampaigns.mockResolvedValue([CAMPAGNE, { id: 9, userId: "autre" }]);
  d.lireFil.mockResolvedValue({ comptes: { 5: { a_toi: 2 } }, personnes: [personne(1), personne(2, { motif: "trier" }), personne(3, { etape: "en_route", motif: "programme" })] });
  d.prochainsDeparts.mockResolvedValue(DEPART);
});

describe("GET /api/prospection/fil", () => {
  it("l'accueil : les comptes de ses campagnes, sans la liste des personnes", async () => {
    const r = await (await lire("/api/prospection/fil")).json();
    expect(d.lireFil).toHaveBeenCalledWith("user-1", [CAMPAGNE], undefined);
    expect(r).toEqual({ comptes: { 5: { a_toi: 2 } }, personnes: [] });
  });
  it("une campagne : ses personnes et les prochains départs, autant que de messages à relire", async () => {
    const r = await (await lire("/api/prospection/fil?campagneId=5")).json();
    expect(d.lireFil).toHaveBeenCalledWith("user-1", [CAMPAGNE], 5);
    expect(r.personnes).toHaveLength(3);
    expect(d.prochainsDeparts).toHaveBeenCalledWith("user-1", 5, 1);
    expect(r.depart).toEqual(DEPART);
  });
  it("la campagne d'une autre : introuvable", async () => {
    expect((await lire("/api/prospection/fil?campagneId=9")).status).toBe(404);
    expect((await lire("/api/prospection/fil?campagneId=abc")).status).toBe(404);
    expect(d.lireFil).not.toHaveBeenCalled();
  });
});

describe("GET /api/prospection/campaigns/:id/relire", () => {
  it("les personnes à relire seulement, et ce qui leur est déjà parti", async () => {
    d.lireFil.mockResolvedValue({ comptes: {}, personnes: [personne(1), personne(2, { motif: "trier" }), personne(4, { le: "2026-12-30T09:00:00.000Z" })] });
    s.getLeadsByCampaign.mockResolvedValue([{ id: 1 }, { id: 2 }, { id: 4 }] as any);
    const r = await (await lire("/api/prospection/campaigns/5/relire")).json();
    expect(r.personnes.map((p: any) => p.id)).toEqual([1, 4]);
    expect(r.depart).toEqual(DEPART);
    expect(s.getMessagesEcrits).toHaveBeenCalledWith([1, 4]);
    expect(s.getEnvoisEtapes).toHaveBeenCalledWith([1, 4], 5);
  });
  it("404 chez une autre", async () => {
    expect((await lire("/api/prospection/campaigns/9/relire")).status).toBe(404);
  });
});

describe("programmer, annuler", () => {
  it("rend le bilan", async () => {
    regles.programmer.mockResolvedValue({ ok: true, programmes: [{ leadId: 1, le: "2027-01-04T08:00:00.000Z" }], refus: [] });
    const res = await poster("/api/prospection/campaigns/5/programmer", { leadIds: [1], accepter: ["a_revoir", "desinscrit", 3] });
    expect(await res.json()).toEqual({ programmes: [{ leadId: 1, le: "2027-01-04T08:00:00.000Z" }], refus: [] });
    expect(regles.programmer).toHaveBeenCalledWith("user-1", CAMPAGNE, [1], { accepter: ["a_revoir"] }, d.depsProgrammer);
    await poster("/api/prospection/campaigns/5/programmer", { leadIds: [1], accepter: "tout" });
    expect(regles.programmer.mock.calls[1][3]).toEqual({ accepter: [] });
  });
  it("campagne en pause, sans séquence ou sans jour de travail : un refus qui dit pourquoi", async () => {
    regles.programmer.mockResolvedValue({ ok: false, raison: "campagne_en_pause" });
    const res = await poster("/api/prospection/campaigns/5/programmer", { leadIds: [1] });
    expect(res.status).toBe(409);
    expect((await res.json()).message).toBe("campagne_en_pause");
  });
  it("des ids absents, vides ou faux : rien n'est programmé", async () => {
    for (const corps of [{}, { leadIds: [] }, { leadIds: ["1"] }, { leadIds: [0] }, { leadIds: Array.from({ length: 501 }, (_, i) => i + 1) }]) {
      expect((await poster("/api/prospection/campaigns/5/programmer", corps)).status).toBe(400);
    }
    expect((await poster("/api/prospection/campaigns/9/programmer", { leadIds: [1] })).status).toBe(404);
    expect(regles.programmer).not.toHaveBeenCalled();
  });
  it("annuler rend qui revient et qui est déjà parti", async () => {
    regles.deprogrammer.mockResolvedValue({ retires: [1], partis: [2] });
    const res = await poster("/api/prospection/campaigns/5/deprogrammer", { leadIds: [1, 2] });
    expect(await res.json()).toEqual({ retires: [1], partis: [2] });
    expect((await poster("/api/prospection/campaigns/9/deprogrammer", { leadIds: [1] })).status).toBe(404);
  });
});

describe("tri, rythme, rajouter", () => {
  it("valide le tri en une fois ; une liste peut être vide, pas les deux", async () => {
    regles.validerTri.mockResolvedValue({ gardes: [1], ecartes: [] });
    expect(await (await poster("/api/prospection/campaigns/5/tri", { garder: [1], ecarter: [] })).json()).toEqual({ gardes: [1], ecartes: [] });
    expect(regles.validerTri).toHaveBeenCalledWith("user-1", CAMPAGNE, { garder: [1], ecarter: [] }, d.depsTri);
    expect((await poster("/api/prospection/campaigns/5/tri", { garder: [], ecarter: [] })).status).toBe(400);
    expect((await poster("/api/prospection/campaigns/5/tri", { garder: [1] })).status).toBe(400);
    expect((await poster("/api/prospection/campaigns/9/tri", { garder: [1], ecarter: [] })).status).toBe(404);
  });
  it("le rythme choisi vaut pour les prochains départs", async () => {
    expect((await poster("/api/prospection/campaigns/5/rythme", { parJour: 8 })).status).toBe(200);
    expect(s.creerSalve).toHaveBeenCalledWith("user-1", 5, 8);
    for (const parJour of [0, 2.5, 500, "8", null]) expect((await poster("/api/prospection/campaigns/5/rythme", { parJour })).status).toBe(400);
    expect((await poster("/api/prospection/campaigns/9/rythme", { parJour: 8 })).status).toBe(404);
    expect(s.creerSalve).toHaveBeenCalledTimes(1);
  });
  it("rajouter, avec ou sans raison", async () => {
    regles.rajouter.mockResolvedValue({ ok: true, etape: "prepare" });
    expect(await (await poster("/api/leads/7/rajouter", {})).json()).toEqual({ etape: "prepare" });
    await poster("/api/leads/7/rajouter", { raison: "Croisée à Londres", email: "a@b.co" });
    expect(regles.rajouter.mock.calls.map((c: any[]) => c.slice(0, 3))).toEqual([
      ["user-1", 7, { raison: null, email: null }], ["user-1", 7, { raison: "Croisée à Londres", email: "a@b.co" }],
    ]);
  });
  it("un refus de rajouter dit pourquoi", async () => {
    regles.rajouter.mockResolvedValue({ ok: false, raison: "desinscrit" });
    const res = await poster("/api/leads/7/rajouter", {});
    expect([res.status, (await res.json()).message]).toEqual([409, "desinscrit"]);
    regles.rajouter.mockResolvedValue({ ok: false, raison: "introuvable" });
    expect((await poster("/api/leads/7/rajouter", {})).status).toBe(404);
    regles.rajouter.mockResolvedValue({ ok: false, raison: "email_invalide" });
    expect((await poster("/api/leads/7/rajouter", { email: "x" })).status).toBe(400);
  });
});
