// Routes des stratégies (spec 2026-12-27). Tout est mocké.
import express from "express";
import http from "node:http";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const drapeau = vi.hoisted(() => ({ actif: true }));
vi.mock("./services/fil/interrupteur", () => ({ strategiesActivesPour: () => drapeau.actif }));
const m = vi.hoisted(() => ({
  adopterPlans: vi.fn(async () => 0), tableauProjets: vi.fn(async () => ({ projets: [] })), vueStrategie: vi.fn(async (_u: string, id: number) => (id === 1 ? { statut: "aucune" } : null)),
}));
const p = vi.hoisted(() => ({
  apercuPause: vi.fn(async (_u: string, id: number) => (id === 1 ? { ok: true, taches: 4, campagnes: [], posts: 0 } : { ok: false, status: 404, message: "Projet introuvable." })),
  mettreEnPause: vi.fn(async () => ({ ok: true, taches: 4, campagnes: 1, echecs: [] })), reprendreProjet: vi.fn(async () => ({ ok: true, taches: 4, campagnes: 0, echecs: [] })),
}));
vi.mock("./services/projets/pause", () => p);
vi.mock("./services/strategie/adopter", () => ({ adopterPlans: m.adopterPlans }));
vi.mock("./services/strategie/tableau", () => ({ tableauProjets: m.tableauProjets }));
vi.mock("./services/strategie/vue", () => ({ vueStrategie: m.vueStrategie }));

const { registerStrategiesRoutes } = await import("./routes-strategies");
const app = express();
app.use(express.json());
registerStrategiesRoutes(app);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
afterAll(() => { server.close(); });
const get = (chemin: string) => fetch(`http://127.0.0.1:${port}/api${chemin}`);

const poster = (chemin: string, corps: unknown = {}) => fetch(`http://127.0.0.1:${port}/api${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

beforeEach(() => { vi.clearAllMocks(); drapeau.actif = true; });

describe("routes des stratégies", () => {
  it("dit toujours si c'est allumé, sans rien lire", async () => {
    expect(await (await get("/strategies/actif")).json()).toEqual({ actif: true });
    drapeau.actif = false;
    const r = await get("/strategies/actif");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ actif: false });
  });
  it("éteint : 404, et aucune lecture", async () => {
    drapeau.actif = false;
    expect((await get("/strategies/tableau")).status).toBe(404);
    expect((await get("/projects/1/strategie")).status).toBe(404);
    expect(m.adopterPlans).not.toHaveBeenCalled();
    expect(m.tableauProjets).not.toHaveBeenCalled();
  });
  it("un plan existant est repris avant la lecture ; si la reprise échoue, la page s'ouvre quand même", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await get("/strategies/tableau")).status).toBe(200);
    expect(m.adopterPlans.mock.invocationCallOrder[0]).toBeLessThan(m.tableauProjets.mock.invocationCallOrder[0]);
    m.adopterPlans.mockRejectedValueOnce(new Error("panne"));
    expect((await get("/projects/1/strategie")).status).toBe(200);
  });
  it("mettre en pause : l'aperçu d'abord, puis le geste ; reprendre ne relance une campagne que si on le demande", async () => {
    expect(await (await get("/projects/1/pause/apercu")).json()).toMatchObject({ taches: 4, posts: 0 });
    expect(p.mettreEnPause).not.toHaveBeenCalled();
    expect(await (await poster("/projects/1/pause")).json()).toMatchObject({ taches: 4, campagnes: 1 });
    await poster("/projects/1/reprendre");
    expect(p.reprendreProjet).toHaveBeenLastCalledWith("user-1", 1, { campagnes: false }, expect.any(Date));
    await poster("/projects/1/reprendre", { campagnes: "oui" });
    expect(p.reprendreProjet).toHaveBeenLastCalledWith("user-1", 1, { campagnes: false }, expect.any(Date));
    await poster("/projects/1/reprendre", { campagnes: true });
    expect(p.reprendreProjet).toHaveBeenLastCalledWith("user-1", 1, { campagnes: true }, expect.any(Date));
  });
  it("pause : 404 pour un projet d'un autre compte, et rien quand c'est éteint", async () => {
    expect((await get("/projects/9/pause/apercu")).status).toBe(404);
    drapeau.actif = false;
    expect((await poster("/projects/1/pause")).status).toBe(404);
    expect(p.mettreEnPause).not.toHaveBeenCalled();
  });
  it("projet d'un autre compte, ou numéro illisible : 404", async () => {
    expect((await get("/projects/99/strategie")).status).toBe(404);
    expect((await get("/projects/abc/strategie")).status).toBe(404);
  });
});
