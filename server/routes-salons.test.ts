// Les routes du suivi des salons : derrière l'interrupteur, corps vérifié, refus clairs.
import express from "express";
import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
let actif = true;
vi.mock("./services/fil/interrupteur", () => ({ salonsActifsPour: () => actif }));
const { registerSalonsRoutes } = await import("./routes-salons");

const ok = async (): Promise<any> => ({ ok: true });
const s = {
  liste: vi.fn(async (): Promise<any> => [{ id: 1 }]), vue: vi.fn(async (_u: string, id: number): Promise<any> => (id === 1 ? { id: 1 } : null)), lancer: vi.fn(async () => true),
  valider: vi.fn(ok), jours: vi.fn(async (): Promise<any> => ({ ok: true, messages: 3 })), annuler: vi.fn(ok), revenir: vi.fn(ok),
  voir: vi.fn(async (): Promise<any> => ({ ok: true, id: 5 })), rencontre: vi.fn(ok), notes: vi.fn(ok), envoyee: vi.fn(ok),
};
let server: http.Server; let base = "";
beforeAll(async () => {
  const app = express(); app.use(express.json());
  registerSalonsRoutes(app, s as any);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
beforeEach(() => { vi.clearAllMocks(); actif = true; });
const appel = (m: string, p: string, corps?: unknown) => fetch(base + p, { method: m, ...(m === "GET" ? {} : { headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps ?? {}) }) });

const TOUTES: [string, string][] = [
  ["GET", "/api/salons"], ["GET", "/api/salons/1"], ["POST", "/api/salons/1/valider"], ["POST", "/api/salons/1/jours"], ["POST", "/api/salons/1/annuler"], ["POST", "/api/salons/1/revenir"],
  ["POST", "/api/salons/1/preparer"], ["POST", "/api/salons/1/rencontres"], ["PATCH", "/api/salons/1/rencontres/5"], ["POST", "/api/salons/1/rencontres/5/envoyee"], ["PATCH", "/api/salons/1/notes"],
];

describe("routes des salons", () => {
  it("interrupteur éteint : liste vide, 404 ailleurs, aucun service appelé", async () => {
    actif = false;
    const r = await Promise.all(TOUTES.map(([m, p]) => appel(m, p)));
    expect(r.map((x) => x.status)).toEqual([200, ...Array(TOUTES.length - 1).fill(404)]);
    expect(await r[0].json()).toEqual({ salons: [] });
    for (const f of Object.values(s)) expect(f).not.toHaveBeenCalled();
  });
  it("la page : 404 pour une fiche inconnue ou un numéro illisible", async () => {
    expect((await appel("GET", "/api/salons/1")).status).toBe(200);
    expect((await appel("GET", "/api/salons/2")).status).toBe(404);
    expect((await appel("GET", "/api/salons/abc")).status).toBe(404);
  });
  it("valider : les clés gardées, et rien d'autre ; la page mise à jour revient", async () => {
    expect((await appel("POST", "/api/salons/1/valider", { gardees: "tout" })).status).toBe(400);
    expect(s.valider).not.toHaveBeenCalled();
    const r = await appel("POST", "/api/salons/1/valider", { gardees: ["a", "b"] });
    expect(await r.json()).toEqual({ ok: true, salon: { id: 1 } });
    expect(s.valider).toHaveBeenCalledWith("user-1", 1, ["a", "b"]);
  });
  it("changer de jour sur une proposition relance la préparation", async () => {
    expect(await (await appel("POST", "/api/salons/1/jours", { jours: ["2027-01-17"] })).json()).toMatchObject({ messages: 3 });
    expect(s.jours).toHaveBeenCalledWith("user-1", 1, ["2027-01-17"]);
    expect(s.lancer).toHaveBeenCalledWith("user-1", 1);
  });
  it("chaque refus a son code", async () => {
    for (const [raison, code] of [["introuvable", 404], ["dates", 400], ["invalide", 400], ["pas_prete", 409], ["occupe", 409]] as const) {
      s.annuler.mockResolvedValueOnce({ ok: false, raison });
      const r = await appel("POST", "/api/salons/1/annuler");
      expect([raison, r.status, (await r.json()).message]).toEqual([raison, code, raison]);
    }
  });
  it("une panne ne dit rien de la base", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    s.vue.mockRejectedValueOnce(new Error("select x params: secret"));
    const r = await appel("GET", "/api/salons/1");
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("secret");
  });
});
