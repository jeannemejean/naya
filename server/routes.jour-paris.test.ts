// « Aujourd'hui » se calcule en heure de Paris : le serveur tourne en UTC, entre minuit et 1 h
// (2 h l'été) il vivait encore la veille, et une heure de moins toute la journée.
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
const p = vi.hoisted(() => ({ reprise: vi.fn(async () => ({ moved: 0 })), placer: vi.fn(async () => ({ placed: 0 })) }));
vi.mock("./services/auto-planner", async (o) => ({ ...(await o<any>()), rolloverStaleTasks: p.reprise, materializeRituals: vi.fn(async () => {}), materializeRelances: vi.fn(async () => {}) }));
vi.mock("./services/place-today-runner", async (o) => ({ ...(await o<any>()), runPlaceToday: p.placer }));
const storage = {
  fixOverlappingTasks: vi.fn(async () => 0),
  upsertUserPreferences: vi.fn(async (_u: string, x: any) => x),
};
vi.mock("./storage", () => ({ storage }));
const ranger = vi.hoisted(() => ({ rangerAVenir: vi.fn(async () => 0) }));
vi.mock("./services/rangement/deps", () => ranger);

const { registerRoutes } = await import("./routes");
let server: http.Server;
const poster = async (chemin: string) => {
  const r = await fetch(`http://127.0.0.1:${(server.address() as any).port}${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  expect(r.status).toBe(200);
};
beforeEach(async () => {
  vi.clearAllMocks();
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((r) => server.listen(0, r));
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T23:30:00Z") }); // mardi 15, 0 h 30 à Paris
});
afterEach(async () => { vi.useRealTimers(); await new Promise<void>((r) => server.close(() => r())); });

describe("à minuit et demi, aujourd'hui n'est plus hier", () => {
  it("reprise demandée à la main", async () => {
    await poster("/api/tasks/rollover");
    await poster("/api/tasks/generate");
    expect(p.reprise.mock.calls).toEqual([["user-1", "2026-12-15"], ["user-1", "2026-12-15"]]);
  });

  it("placer les tâches du jour : le jour et l'heure de Paris", async () => {
    await poster("/api/tasks/place-today");
    expect(p.placer).toHaveBeenCalledWith("user-1", "2026-12-15", 30);
  });

  it("repartir de zéro : rien de la veille n'est mis de côté", async () => {
    await poster("/api/planning/restart");
    expect(ranger.rangerAVenir).toHaveBeenCalledWith("user-1", "2026-12-15");
    await poster("/api/planning/resume");
    expect(storage.upsertUserPreferences).toHaveBeenLastCalledWith("user-1", expect.objectContaining({ planningStartDate: "2026-12-15" }));
  });
});
