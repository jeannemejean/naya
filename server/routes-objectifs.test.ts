// Un objectif porté par une stratégie en cours : sa cible, sa date et son statut se changent dans l'onglet
// Stratégie, jamais à côté. Et créer un objectif ne fait plus proposer un plan (spec 2026-12-27).
import express from "express";
import http from "node:http";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ db: { select: vi.fn(() => ({ from: () => ({ where: () => Promise.resolve([]) }) })) }, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("./auth", () => ({
  setupAuth: vi.fn(async () => {}), isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "moi"; next(); },
  hashPassword: vi.fn(), verifyPassword: vi.fn(), generateUserId: vi.fn(), generateJWT: vi.fn(),
}));
const s = vi.hoisted(() => ({ getProject: vi.fn(), getProjectGoal: vi.fn(), createProjectGoal: vi.fn(), updateProjectGoal: vi.fn(), deleteProjectGoal: vi.fn() }));
vi.mock("./storage", () => ({ storage: s }));
const depot = vi.hoisted(() => ({ enCours: vi.fn() }));
vi.mock("./services/strategie/depot", async (orig) => ({ ...(await orig<any>()), enCours: depot.enCours }));
const etapes = vi.hoisted(() => ({ proposerEtapesPour: vi.fn(async () => ({ erreur: "x" })) }));
vi.mock("./services/fil/etapes", async (orig) => ({ ...(await orig<any>()), proposerEtapesPour: etapes.proposerEtapesPour }));

const { registerRoutes } = await import("./routes");
const OBJECTIF = { id: 1, projectId: 10, title: "Signer 3 clients", targetValue: "3", dueDate: new Date("2027-03-31T10:00:00Z"), status: "active" };
let server: http.Server, port: number;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  port = (server.address() as any).port;
});
afterAll(() => new Promise<void>((ok) => server.close(() => ok())));
beforeEach(() => {
  vi.clearAllMocks();
  for (const v of ["FIL_CONDUCTEUR_USERS", "PLAN_REBOURS_USERS", "STRATEGIES_USERS"]) vi.stubEnv(v, "moi");
  s.getProject.mockImplementation(async (id: number, u: string) => (id === 10 && u === "moi" ? { id: 10, userId: "moi", name: "Agence" } : undefined));
  s.getProjectGoal.mockImplementation(async (id: number) => (id === 1 || id === 2 ? { ...OBJECTIF, id } : null));
  s.createProjectGoal.mockImplementation(async (d: any) => ({ id: 9, status: "active", ...d }));
  s.updateProjectGoal.mockImplementation(async (id: number, d: any) => ({ ...OBJECTIF, id, ...d }));
  s.deleteProjectGoal.mockResolvedValue(true);
  depot.enCours.mockResolvedValue({ goalId: 1 });
});
afterEach(() => vi.unstubAllEnvs());
const appel = async (methode: string, chemin: string, corps?: unknown) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/projects/10/goals${chemin}`, { method: methode, headers: { "Content-Type": "application/json" }, ...(corps ? { body: JSON.stringify(corps) } : {}) });
  return { statut: r.status, corps: await r.json() as any };
};

describe("objectif porté par une stratégie en cours", () => {
  it("cible, date, statut : 409, rien n'est écrit", async () => {
    for (const c of [{ targetValue: "5" }, { dueDate: "2027-06-30" }, { status: "completed" }]) {
      expect(await appel("PATCH", "/1", { title: "B", ...c })).toMatchObject({ statut: 409, corps: { message: "strategie_en_cours" } });
    }
    expect(s.updateProjectGoal).not.toHaveBeenCalled();
  });
  it("titre et description restent libres", async () => {
    expect((await appel("PATCH", "/1", { title: "B", description: "x", targetValue: "3", status: "active" })).statut).toBe(200);
    expect(s.updateProjectGoal).toHaveBeenCalledTimes(1);
  });
  it("ne se supprime pas", async () => {
    expect(await appel("DELETE", "/1")).toMatchObject({ statut: 409, corps: { message: "strategie_en_cours" } });
    expect(s.deleteProjectGoal).not.toHaveBeenCalled();
  });
  it("un autre objectif du projet se change et se supprime", async () => {
    expect((await appel("PATCH", "/2", { status: "paused" })).statut).toBe(200);
    expect((await appel("DELETE", "/2")).statut).toBe(200);
  });
  it("hors interrupteur : comme avant", async () => {
    vi.stubEnv("STRATEGIES_USERS", "");
    expect((await appel("PATCH", "/1", { status: "completed" })).statut).toBe(200);
    expect((await appel("DELETE", "/1")).statut).toBe(200);
    expect(depot.enCours).not.toHaveBeenCalled();
  });
});

describe("créer un objectif", () => {
  const nouveau = { title: "Lancer la formation", goalType: "quarterly", successMode: "revenue" };
  it("avec les stratégies : aucune proposition", async () => {
    expect((await appel("POST", "", nouveau)).statut).toBe(200);
    expect(etapes.proposerEtapesPour).not.toHaveBeenCalled();
  });
  it("hors interrupteur : Naya propose les étapes, comme avant", async () => {
    vi.stubEnv("STRATEGIES_USERS", "");
    await appel("POST", "", nouveau);
    expect(etapes.proposerEtapesPour).toHaveBeenCalledWith("moi", 9, expect.any(Date));
  });
});
