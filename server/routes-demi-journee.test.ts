// Régler une journée dans le Planning (« Demi-journée AM »…) : le travail en tient compte tout de suite,
// jour de vacances compris, et les rééquilibrages ne remplissent plus l'autre moitié.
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
const h = vi.hoisted(() => ({ taches: [] as any[], jours: new Map<string, any>(), ordre: [] as string[] }));
const storage = {
  getTasksInRange: vi.fn(async () => h.taches.map((t) => ({ ...t }))),
  getUserPreferences: vi.fn(async () => ({
    workDays: "mon,tue,wed,thu,fri", workDayStart: "10:00", workDayEnd: "18:00", bufferMin: 10,
    lunchBreakEnabled: true, lunchBreakStart: "12:30", lunchBreakEnd: "14:00",
  })),
  getDayAvailability: vi.fn(async (_u: string, j: string) => h.jours.get(j)),
  getDayAvailabilityRange: vi.fn(async () => [...h.jours.values()]),
  upsertDayAvailability: vi.fn(async (_u: string, date: string, x: any) => { const l = { ...h.jours.get(date), date, ...x }; h.jours.set(date, l); h.ordre.push(`regler ${l.dayType}`); return l; }),
  updateTask: vi.fn(async (id: number, p: any) => Object.assign(h.taches.find((x) => x.id === id)!, p)),
  fixOverlappingTasks: vi.fn(async (_u: string, _d: string) => { h.ordre.push("retasser"); return 0; }),
};
vi.mock("./storage", () => ({ storage }));
vi.mock("./services/vacances/deps", () => ({
  depsVacances: {
    aujourdhui: () => "2026-12-15",
    jours: async (_u: string, a: string, b: string) => [...h.jours.values()].filter((j) => j.date >= a && j.date <= b),
    ecrireJours: async (_u: string, poser: any[], vider: string[]) => { for (const j of poser) { h.jours.set(j.date, j); h.ordre.push(`rendre ${j.dayType}`); } for (const j of vider) h.jours.delete(j); },
    premierJourTravaille: async (_u: string, j: string) => j,
    marquees: async () => [], modifier: async () => {}, reposerRepetitions: async () => {}, joursDesPosts: async () => new Map(), posts: async () => 0,
    retasser: async () => { h.ordre.push("retasser"); },
    seul: async (_u: string, fn: any) => ({ valeur: await fn() }),
  },
}));

const { registerRoutes } = await import("./routes");
let server: http.Server;
let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  h.taches = []; h.jours = new Map(); h.ordre = [];
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((r) => server.listen(0, r));
  port = (server.address() as any).port;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T07:00:00Z") }); // mardi, 8 h à Paris
});
afterEach(async () => { vi.useRealTimers(); await new Promise<void>((r) => server.close(() => r())); });

const appel = async (method: string, url: string, body: unknown) => {
  const r = await fetch(`http://127.0.0.1:${port}${url}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, corps: await r.json() as any };
};
const tache = (id: number, jour: number, heure: string | null, x: any = {}) => ({
  id, userId: "user-1", title: `T${id}`, completed: false, priority: 2, estimatedDuration: 60, ritualId: null, schedulingMode: "flexible",
  contentId: null, scheduledDate: `2026-12-${jour}`, scheduledTime: heure, createdAt: new Date("2026-12-01T09:00:00Z"), ...x,
});
const heures = () => Object.fromEntries(h.taches.map((t) => [t.id, `${t.scheduledDate.slice(8)} ${t.scheduledTime}`]));

describe("PUT /api/availability/:date", () => {
  it("le travail est rangé juste après le réglage, à partir de ce jour", async () => {
    const r = await appel("PUT", "/api/availability/2026-12-16", { dayType: "half-am" });
    expect([r.status, r.corps.dayType]).toEqual([200, "half-am"]);
    expect(h.ordre).toEqual(["regler half-am", "retasser"]);
    expect(storage.fixOverlappingTasks).toHaveBeenCalledWith("user-1", "2026-12-16");
  });

  it("un rangement qui échoue ne fait pas perdre le réglage ; un jour passé ne range rien", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    storage.fixOverlappingTasks.mockRejectedValueOnce(new Error("base"));
    expect((await appel("PUT", "/api/availability/2026-12-16", { dayType: "half-pm" })).status).toBe(200);
    storage.fixOverlappingTasks.mockClear();
    expect((await appel("PUT", "/api/availability/2026-12-14", { dayType: "half-pm" })).status).toBe(200);
    expect(storage.fixOverlappingTasks).not.toHaveBeenCalled();
  });

  it("un jour de vacances travaillé le matin : la demi-journée est écrite avant que le travail revienne", async () => {
    h.jours.set("2026-12-16", { date: "2026-12-16", dayType: "off", notes: "vacances" });
    const r = await appel("PUT", "/api/availability/2026-12-16", { dayType: "half-am" });
    expect(r.status).toBe(200);
    expect(h.ordre.slice(0, 2)).toEqual(["rendre half-am", "retasser"]);
    expect(h.jours.get("2026-12-16")).toMatchObject({ dayType: "half-am", notes: null });
  });
});

describe("rééquilibrages : la moitié fermée reste vide", () => {
  it("le jour : rien après le déjeuner", async () => {
    h.jours.set("2026-12-16", { date: "2026-12-16", dayType: "half-am" });
    h.taches = [tache(1, 16, "15:00"), tache(2, 16, "16:00"), tache(3, 16, "17:00")];
    const r = await appel("POST", "/api/tasks/rebalance", { date: "2026-12-16" });
    expect([r.corps.rebalanced, heures()]).toEqual([2, { 1: "16 10:00", 2: "16 11:10", 3: "16 17:00" }]);
  });

  it("la semaine : mêmes heures que l'écran (déjeuner des réglages, pas midi)", async () => {
    h.jours.set("2026-12-16", { date: "2026-12-16", dayType: "half-am" });
    h.jours.set("2026-12-17", { date: "2026-12-17", dayType: "half-pm" });
    h.taches = [tache(1, 16, "15:00", { estimatedDuration: 150 }), tache(2, 17, "10:00")];
    await appel("POST", "/api/tasks/rebalance-week", { weekStart: "2026-12-14", clientToday: "2026-12-16", clientTime: "08:00" });
    expect(heures()).toEqual({ 1: "16 10:00", 2: "17 14:00" });
  });
});
