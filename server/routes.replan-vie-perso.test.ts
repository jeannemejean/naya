// « Replanifier » ne donne à l'IA aucun titre personnel, ni parmi les faites ni parmi les prévues.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi } from "vitest";

vi.mock("./db", () => ({ db: { select: vi.fn(() => ({ from: () => ({ where: () => Promise.resolve([]) }) })) }, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("./auth", () => ({
  setupAuth: vi.fn(async () => {}), isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); },
  hashPassword: vi.fn(), verifyPassword: vi.fn(), generateUserId: vi.fn(), generateJWT: vi.fn(),
}));
const tache = (id: number, title: string, source: string | null, completed: boolean) => ({ id, title, source, completed, type: "admin" });
const TACHES = [tache(1, "Gyoza avec Léa", "vie_perso", true), tache(2, "Devis signé", null, true), tache(3, "Voir Léo", "vie_perso", false), tache(4, "Relancer le client", null, false)];
const listes = new Set(["getTasksInRange", "getTasks", "getRecentTaskFeedback", "getRecentWorkspaceEntries", "getTaskDependenciesForUser", "getRecentScheduleEvents"]);
const mocks: Record<string, any> = {};
vi.mock("./storage", () => ({
  storage: new Proxy(mocks, { get: (m, nom: string) => (m[nom] ??= vi.fn(async () => (nom === "getTasks" || nom === "getTasksInRange" ? TACHES : listes.has(nom) ? [] : undefined))) }),
}));
const generer = vi.fn(async (_o: any) => ({ tasks: [], reasoning: "" }));
vi.mock("./services/openai", async (original) => ({ ...(await original<object>()), generateDailyTasks: generer }));
const { registerRoutes } = await import("./routes");

describe("POST /api/tasks/replan et la vie perso", () => {
  it("ni les faites ni les prévues ne portent un titre personnel", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const app = express(); app.use(express.json());
    const server: http.Server = await registerRoutes(app);
    await new Promise<void>((r) => server.listen(0, r));
    const res = await fetch(`http://127.0.0.1:${(server.address() as any).port}/api/tasks/replan`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    await new Promise<void>((r) => server.close(() => r()));
    expect(res.status).toBe(200);
    const vu = JSON.stringify(generer.mock.calls[0][0]);
    expect(vu).toContain("Devis signé");
    expect(vu).toContain("Relancer le client");
    expect(vu).not.toMatch(/Léa|Léo/);
  });
});
