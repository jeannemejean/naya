// Routes du budget de production (spec 2026-12-04). `./storage` et `./auth` sont mockés.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

vi.mock("./auth", () => ({
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); },
}));
const storageMock = {
  getProject: vi.fn(async (id: number, u: string) => (id === 15 && u === "user-1" ? { id: 15, name: "Agence JMD", budgetProduction: null } : undefined)),
  getProjects: vi.fn(async () => [{ id: 15, name: "Agence JMD", budgetProduction: { habituel: 1, max: 2 } }, { id: 16, name: "Jeanne", budgetProduction: null }]),
  updateProject: vi.fn(async (id: number, _u: string, d: any) => ({ id, ...d })),
};
vi.mock("./storage", () => ({ storage: storageMock }));
const drapeau = vi.hoisted(() => ({ actif: true }));
vi.mock("./services/fil/interrupteur", () => ({ budgetProductionActifPour: () => drapeau.actif }));

const ecrire = vi.hoisted(() => vi.fn(async () => ({ sources: 1, declinaisons: 0 })));
vi.mock("./services/campagne/budget/ecrire-semaine-deps", () => ({ ecrireSemaineDuMoment: ecrire }));

const { registerBudgetProductionRoutes } = await import("./routes-budget-production");
const app = express();
app.use(express.json());
registerBudgetProductionRoutes(app, 60);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
afterAll(() => server.close());
const appel = (method: string, path: string, body?: unknown) =>
  fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

beforeEach(() => { vi.clearAllMocks(); drapeau.actif = true; });

describe("budget de production", () => {
  it("GET : les projets et leur budget sous drapeau ; hors drapeau, inactif", async () => {
    expect(await (await appel("GET", "/api/campagnes/budget")).json()).toEqual({
      actif: true, projets: [{ id: 15, nom: "Agence JMD", budget: { habituel: 1, max: 2 } }, { id: 16, nom: "Jeanne", budget: null }],
    });
    drapeau.actif = false;
    expect(await (await appel("GET", "/api/campagnes/budget")).json()).toEqual({ actif: false, projets: [] });
  });

  it("PUT : une valeur valide est écrite ; null l'efface", async () => {
    const r = await appel("PUT", "/api/projects/15/budget-production", { budget: { habituel: 1, max: 2 } });
    expect(r.status).toBe(200);
    expect(storageMock.updateProject).toHaveBeenCalledWith(15, "user-1", { budgetProduction: { habituel: 1, max: 2 } });
    await appel("PUT", "/api/projects/15/budget-production", { budget: null });
    expect(storageMock.updateProject).toHaveBeenLastCalledWith(15, "user-1", { budgetProduction: null });
  });

  it("PUT : un budget réglé écrit la semaine ; effacé ou à zéro, rien ; un échec d'écriture ne casse pas le réglage", async () => {
    ecrire.mockRejectedValueOnce(new Error("panne"));
    expect((await appel("PUT", "/api/projects/15/budget-production", { budget: { habituel: 1, max: 2 } })).status).toBe(200);
    await vi.waitFor(() => expect(ecrire).toHaveBeenCalledWith("user-1", { seulement: 15 }));
    await appel("PUT", "/api/projects/15/budget-production", { budget: null });
    await appel("PUT", "/api/projects/15/budget-production", { budget: { habituel: 0, max: 0 } });
    await new Promise((r) => setTimeout(r, 120));
    expect(ecrire).toHaveBeenCalledTimes(1);
  });

  it("PUT : plusieurs clics de suite n'écrivent qu'une fois ; revenir à zéro annule", async () => {
    for (const n of [2, 3, 4, 1]) await appel("PUT", "/api/projects/15/budget-production", { budget: { habituel: n, max: n } });
    await new Promise((r) => setTimeout(r, 150));
    expect(ecrire).toHaveBeenCalledTimes(1);
    await appel("PUT", "/api/projects/15/budget-production", { budget: { habituel: 1, max: 1 } });
    await appel("PUT", "/api/projects/15/budget-production", { budget: null });
    await new Promise((r) => setTimeout(r, 150));
    expect(ecrire).toHaveBeenCalledTimes(1);
  });

  it("PUT : valeur invalide → 400 ; projet d'une autre → 404 ; hors drapeau → 404", async () => {
    expect((await appel("PUT", "/api/projects/15/budget-production", { budget: { habituel: 3, max: 2 } })).status).toBe(400);
    expect((await appel("PUT", "/api/projects/99/budget-production", { budget: { habituel: 1, max: 1 } })).status).toBe(404);
    drapeau.actif = false;
    expect((await appel("PUT", "/api/projects/15/budget-production", { budget: { habituel: 1, max: 1 } })).status).toBe(404);
    expect(storageMock.updateProject).not.toHaveBeenCalled();
  });
});
