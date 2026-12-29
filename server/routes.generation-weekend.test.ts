// Générer sans choisir de projet laisse de côté un projet du week-end ; le demander marche comme avant.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({ projets: [] as any[], semaine: [] as any[] }));
vi.mock("./db", () => {
  const lignes = (t: any) => (t?.[Symbol.for("drizzle:Name")] === "projects" ? h.projets : []);
  const chaine = (l: any[]): any => { const c: any = { where: () => c, orderBy: () => c, limit: () => c, innerJoin: () => c, leftJoin: () => c, groupBy: () => c, then: (ok: any, ko: any) => Promise.resolve(l).then(ok, ko) }; return c; };
  return { db: { select: () => ({ from: (t: any) => chaine(lignes(t)) }) }, pool: { query: vi.fn(), on: vi.fn() } };
});
vi.mock("./auth", () => ({
  setupAuth: vi.fn(async () => {}),
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "u1"; next(); },
  hashPassword: vi.fn(), verifyPassword: vi.fn(), generateUserId: vi.fn(), generateJWT: vi.fn(),
}));
const ia = vi.hoisted(() => ({
  generateDailyTasks: vi.fn(async (_o: any) => ({ tasks: [], dependencies: [] })),
  generateMonthlyPlan: vi.fn(async (_o: any) => ({ tasks: [], dependencies: [], workflowSuggestions: [], monthlyRationale: "" })),
  generateWeeklyRefinement: vi.fn(async (_o: any) => ({ reschedules: [{ taskId: 2, newDate: "2027-01-13" }], newTasks: [], weeklyRationale: "" })),
}));
vi.mock("./services/openai", async (o) => ({ ...(await o<any>()), ...ia }));
vi.mock("./services/naya-context", async (o) => ({ ...(await o<any>()), buildNayaContext: vi.fn(async () => "") }));
vi.mock("./services/ritual-materialize", () => ({ materializeRituals: vi.fn(async () => 0) }));
vi.mock("./services/google-calendar", async (o) => ({ ...(await o<any>()), getCalendarEvents: async () => [], getCalendarBlockedRanges: async () => [] }));
const regles = vi.hoisted(() => vi.fn(async (..._a: any[]) => ({ regles: 0, taches: 0 })));
vi.mock("./services/quand-alors/declencher-deps", () => ({ verifierRegles: regles }));
const maj = vi.hoisted(() => vi.fn(async (_id: number, _p: any) => ({})));
const storage: any = vi.hoisted(() => new Proxy({} as any, {
  get: (_t, nom: string) => {
    if (nom === "then") return undefined;
    if (nom === "getBrandDna") return async () => ({ businessName: "JMD" });
    if (nom === "getProjects") return async () => h.projets;
    if (nom === "getProject") return async (id: number) => h.projets.find((p) => p.id === id);
    if (nom === "getUserPreferences") return async () => ({ activeProjectId: 8, workDays: "mon,tue,wed,thu,fri", workDayStart: "09:00", workDayEnd: "18:00" });
    if (nom === "getTasksInRange") return async () => h.semaine;
    if (nom === "updateTask") return maj;
    if (["getUserOperatingProfile", "getBrandDnaForProject", "getProjectStrategyProfile", "getDayAvailability", "fixOverlappingTasks"].includes(nom)) return async () => null;
    return async () => [];
  },
}));
vi.mock("./storage", () => ({ storage }));

const { registerRoutes } = await import("./routes");
let server: http.Server;
const poster = async (chemin: string, corps: any) => {
  const r = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/tasks/${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clientToday: "2027-01-11", clientTime: "08:00", ...corps }) });
  expect(r.status).toBe(200);
  return r.json();
};
const projet = (id: number, seFaitLeWeekend: boolean) => ({ id, userId: "u1", name: `P${id}`, projectStatus: "active", seFaitLeWeekend });
const servis = () => ia.generateDailyTasks.mock.calls.map((c) => c[0].projectContext?.projectId);
beforeEach(async () => {
  vi.clearAllMocks();
  h.projets = [projet(7, false), projet(8, true)];
  h.semaine = [];
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2027-01-11T07:00:00Z") });
});
afterEach(async () => { vi.useRealTimers(); await new Promise<void>((r) => server.close(() => r())); });

describe("générer sa journée", () => {
  it("sans projet, ou avec celui de la barre latérale par défaut : pas le projet du week-end", async () => {
    await poster("generate-daily", { projectId: null });
    expect(servis()).toEqual([7]);
    ia.generateDailyTasks.mockClear();
    await poster("generate-daily", {});
    expect(servis()).toEqual([7]);
  });
  it("demandé explicitement : comme avant", async () => {
    await poster("generate-daily", { projectId: 8 });
    expect(servis()).toEqual([8]);
    expect(regles).toHaveBeenCalledWith("u1", "48h", "2027-01-11", 8); // ses règles « quand… alors » aussi
  });
  it("tous le week-end : l'IA n'est pas appelée", async () => {
    h.projets = [projet(8, true)];
    await poster("generate-daily", { projectId: null });
    expect(ia.generateDailyTasks).not.toHaveBeenCalled();
  });
  it("repartir à neuf ne vide pas ce qu'elle a demandé pour le projet du week-end", async () => {
    const t = (id: number, projectId: number) => ({ id, projectId, title: "x", source: "generated", completed: false, scheduledDate: "2027-01-12" });
    h.semaine = [t(1, 7), t(2, 8)];
    await poster("generate-daily", { projectId: null, replaceExisting: true });
    expect(maj.mock.calls.map((c) => c[0])).toEqual([1]);
  });
});

describe("générer le mois, revoir la semaine", () => {
  it("sans projet : le projet du week-end n'est ni le sujet, ni déplacé", async () => {
    h.semaine = [{ id: 1, projectId: 7, title: "a" }, { id: 2, projectId: 8, title: "b" }];
    await poster("generate-monthly", {});
    expect(ia.generateMonthlyPlan.mock.calls[0][0].projectContext.projectId).toBeUndefined();
    await poster("generate-weekly", {});
    const vu = ia.generateWeeklyRefinement.mock.calls[0][0];
    expect(vu.projectContext.projectId).toBeUndefined();
    expect(vu.incompleteThisWeek.map((t: any) => t.id)).toEqual([1]);
    expect(maj).not.toHaveBeenCalled();
  });
  it("demandés pour ce projet : comme avant", async () => {
    await poster("generate-monthly", { projectId: 8 });
    await poster("generate-weekly", { projectId: 8 });
    expect(ia.generateMonthlyPlan.mock.calls[0][0].projectContext.projectId).toBe(8);
    expect(ia.generateWeeklyRefinement.mock.calls[0][0].projectContext.projectId).toBe(8);
  });
  it("tous le week-end : l'IA n'est pas appelée", async () => {
    h.projets = [projet(8, true)];
    expect(await poster("generate-monthly", {})).toEqual({ tasks: [], realismReports: {}, monthlyRationale: "" });
    expect(await poster("generate-weekly", {})).toEqual({ reschedules: [], newTasks: [], weeklyRationale: "" });
    expect(ia.generateMonthlyPlan).not.toHaveBeenCalled();
    expect(ia.generateWeeklyRefinement).not.toHaveBeenCalled();
  });
});
