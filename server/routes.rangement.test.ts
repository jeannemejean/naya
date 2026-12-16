// « Mettre en pause », « Reprendre » et « Redémarrer » : les routes rangent et rendent, elles ne suppriment plus.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("./db", () => ({
  db: { select: vi.fn(() => ({ from: () => ({ where: () => Promise.resolve([]) }) })) },
  pool: { query: vi.fn(), on: vi.fn() },
}));
vi.mock("./auth", () => ({
  setupAuth: vi.fn(async () => {}),
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); },
  hashPassword: vi.fn(), verifyPassword: vi.fn(), generateUserId: vi.fn(), generateJWT: vi.fn(),
}));
vi.mock("./services/auto-planner", async (o) => ({
  ...(await o<any>()), rolloverStaleTasks: vi.fn(async () => ({ moved: 4 })), materializeRituals: vi.fn(async () => {}), materializeRelances: vi.fn(async () => {}),
}));
const r = vi.hoisted(() => ({
  mettreCampagneEnPause: vi.fn(), rangerAVenir: vi.fn(), rangementsOuverts: vi.fn(), remettreRangees: vi.fn(), fermerRangement: vi.fn(),
}));
vi.mock("./services/rangement/deps", () => r);
const storage = {
  getCampaign: vi.fn(async () => ({ id: 3, status: "active" }) as any),
  fixOverlappingTasks: vi.fn(async () => 0),
  upsertUserPreferences: vi.fn(async (_u: string, x: any) => x),
};
vi.mock("./storage", () => ({ storage }));

const { registerRoutes } = await import("./routes");
let server: http.Server;
const appel = async (methode: string, chemin: string, corps?: unknown) => {
  const rep = await fetch(`http://127.0.0.1:${(server.address() as any).port}${chemin}`, {
    method: methode, headers: { "Content-Type": "application/json" }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
  });
  return { statut: rep.status, corps: await rep.json() };
};
beforeEach(async () => {
  vi.clearAllMocks();
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((ok) => server.listen(0, ok));
});
afterEach(async () => { await new Promise<void>((ok) => server.close(() => ok())); });

describe("mettre une campagne en pause", () => {
  it("range, et rend le nombre de posts et de tâches mis de côté", async () => {
    r.mettreCampagneEnPause.mockResolvedValue({ campaign: { id: 3, status: "paused" }, posts: 5, taches: 9 });
    expect(await appel("POST", "/api/campaigns/3/pause", { pauseNote: "  moins de bilans " })).toEqual({
      statut: 200, corps: { campaign: { id: 3, status: "paused" }, tasksRemoved: 9, contentRemoved: 5 },
    });
    expect(r.mettreCampagneEnPause).toHaveBeenCalledWith("user-1", 3, "moins de bilans");
  });
  it("deux clics d'affilée : le second est refusé, rien n'est rangé deux fois", async () => {
    r.mettreCampagneEnPause.mockResolvedValue(null);
    expect((await appel("POST", "/api/campaigns/3/pause", {})).statut).toBe(400);
  });
});

describe("redémarrer la planification", () => {
  it("range le plan à venir et dit combien", async () => {
    r.rangerAVenir.mockResolvedValue(12);
    const { corps } = await appel("POST", "/api/planning/restart", {});
    expect(corps).toMatchObject({ tachesRangees: 12, tasksRescheduled: 4 });
  });
  it("les rangements se lisent, se remettent en entier ou une tâche à la fois, puis se re-tassent", async () => {
    r.rangementsOuverts.mockResolvedValue([{ id: 7, le: "x", taches: [] }]);
    expect((await appel("GET", "/api/planning/rangements")).corps).toEqual([{ id: 7, le: "x", taches: [] }]);
    r.remettreRangees.mockResolvedValue(2);
    expect((await appel("POST", "/api/planning/rangements/7/remettre", {})).corps).toEqual({ remises: 2 });
    expect(r.remettreRangees).toHaveBeenLastCalledWith("user-1", 7, null);
    await appel("POST", "/api/planning/rangements/7/remettre", { ids: [41] });
    expect(r.remettreRangees).toHaveBeenLastCalledWith("user-1", 7, [41]);
    expect(storage.fixOverlappingTasks).toHaveBeenCalledTimes(2);
  });
  it("une liste mal formée ne remet jamais tout par erreur", async () => {
    for (const ids of [[], "41", ["41"], null]) {
      expect((await appel("POST", "/api/planning/rangements/7/remettre", { ids })).statut, JSON.stringify(ids)).toBe(400);
    }
    expect(r.remettreRangees).not.toHaveBeenCalled();
  });
  it("le rangement d'une autre, ou déjà clos : 404", async () => {
    r.remettreRangees.mockResolvedValue(null);
    r.fermerRangement.mockResolvedValue(false);
    expect((await appel("POST", "/api/planning/rangements/7/remettre", {})).statut).toBe(404);
    expect((await appel("POST", "/api/planning/rangements/7/fermer", {})).statut).toBe(404);
    expect(storage.fixOverlappingTasks).not.toHaveBeenCalled();
  });
});
