// POST /api/tasks/rebalance-week part tout seul à chaque tâche cochée : il ne doit toucher ni à ce
// dont l'heure est passée, ni aux créneaux réguliers, ni perdre une tâche qu'il ne sait pas caser.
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
const h = { taches: [] as any[] };
const storage = {
  getTasksInRange: vi.fn(async () => h.taches.map((t) => ({ ...t }))),
  getUserPreferences: vi.fn(async () => ({
    workDays: "mon,tue,wed,thu,fri", workDayStart: "10:00", workDayEnd: "18:00", bufferMin: 10,
    lunchBreakEnabled: true, lunchBreakStart: "12:00", lunchBreakEnd: "14:00",
  })),
  getDayAvailabilityRange: vi.fn(async () => []),
  updateTask: vi.fn(async (id: number, p: any) => {
    const t = h.taches.find((x) => x.id === id)!;
    const n = { ...t, ...p };
    if (n.ritualId != null && h.taches.some((x) => x.id !== id && x.ritualId === n.ritualId && x.scheduledDate === n.scheduledDate)) {
      throw new Error('duplicate key value violates unique constraint "tasks_ritual_date_uq"');
    }
    return Object.assign(t, p);
  }),
  fixOverlappingTasks: vi.fn(async () => 0),
};
vi.mock("./storage", () => ({ storage }));

const { registerRoutes } = await import("./routes");
let server: http.Server;
let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((r) => server.listen(0, r));
  port = (server.address() as any).port;
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T11:27:00Z") }); // mardi, 12 h 27 à Paris
});
afterEach(async () => { vi.useRealTimers(); await new Promise<void>((r) => server.close(() => r())); });

const tache = (id: number, jour: number, heure: string | null, x: any = {}) => ({
  id, userId: "user-1", title: `T${id}`, completed: false, priority: 2, estimatedDuration: 30, ritualId: null, schedulingMode: "flexible",
  contentId: null, scheduledDate: `2026-12-${jour}`, scheduledTime: heure, createdAt: new Date("2026-12-01T09:00:00Z"), ...x,
});
const reequilibrer = async () => {
  const r = await fetch(`http://127.0.0.1:${port}/api/tasks/rebalance-week`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ weekStart: "2026-12-14", clientToday: "2026-12-15", clientTime: "12:27" }),
  });
  return { status: r.status, places: Object.fromEntries(h.taches.map((t) => [t.id, `${t.scheduledDate?.slice(8)} ${t.scheduledTime}`])) };
};

describe("rééquilibrage automatique de la semaine", () => {
  it("11 déc. 2026 : un créneau régulier n'est jamais déplacé (sa place du lendemain existe déjà)", async () => {
    h.taches = [tache(1, 15, "14:00", { ritualId: 5 }), tache(2, 16, "14:00", { ritualId: 5 }), tache(3, 14, "10:00", { ritualId: 5 }),
      tache(4, 16, "11:00", { schedulingMode: "fixed" })];
    const r = await reequilibrer();
    expect(r.status).toBe(200);
    expect(r.places).toEqual({ 1: "15 14:00", 2: "16 14:00", 3: "14 10:00", 4: "16 11:00" });
  });

  it("cocher une tâche ne déplace ni celles du jour dont l'heure est passée, ni celles d'hier", async () => {
    h.taches = [tache(1, 15, "10:10"), tache(2, 15, "10:50", { completed: true }), tache(3, 14, "11:00")];
    expect((await reequilibrer()).places).toEqual({ 1: "15 10:10", 2: "15 10:50", 3: "14 11:00" });
    expect(storage.updateTask).not.toHaveBeenCalled();
  });

  it("un créneau gardé en fin de journée ne ferme pas la journée : les autres se placent avant", async () => {
    h.taches = [tache(1, 15, "17:00", { ritualId: 5, estimatedDuration: 60 }), tache(2, 15, "15:00"), tache(3, 15, "16:00", { completed: true })];
    expect((await reequilibrer()).places[2]).toBe("15 14:00");
  });

  it("une tâche trop longue pour une demi-journée reste où elle est, au lieu de partir deux semaines plus loin", async () => {
    h.taches = [tache(1, 17, "10:00", { estimatedDuration: 300 })];
    expect((await reequilibrer()).places[1]).toBe("17 10:00");
  });

  it("aucune place dans les semaines qui viennent : la tâche garde sa date", async () => {
    storage.getUserPreferences.mockResolvedValueOnce({ workDays: "", workDayStart: "10:00", workDayEnd: "18:00" } as any);
    storage.getDayAvailabilityRange.mockResolvedValueOnce(Array.from({ length: 6 }, (_, i) => ({ date: `2026-12-${15 + i}`, dayType: "off" })) as any);
    h.taches = Array.from({ length: 60 }, (_, i) => tache(i + 1, 17, "10:00"));
    const { places } = await reequilibrer();
    expect(Object.values(places).filter((p) => p.startsWith("undefined"))).toEqual([]);
  });

  it("une écriture refusée ne fait pas tomber le rééquilibrage", async () => {
    h.taches = [tache(1, 16, "15:00"), tache(2, 16, "16:00")];
    storage.updateTask.mockRejectedValueOnce(new Error("base lente"));
    const r = await reequilibrer();
    expect(r.status).toBe(200);
    expect(storage.fixOverlappingTasks).toHaveBeenCalled();
  });
});
