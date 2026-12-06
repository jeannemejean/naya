import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const { registerEssaisRoutes } = await import("./routes-essais");

const essai = (o: any = {}) => ({ id: 3, userId: "user-1", projectId: 15, titre: "Carrousels décryptage", consigne: "c", reseau: "instagram", format: "carrousel", pilier: null, envie: "e", statut: "propose", lundiDebut: null, semaines: 3, reprendDe: null, bilan: null, ...o });
const deps = {
  actif: vi.fn(() => true),
  liste: vi.fn(async () => [] as any[]),
  lire: vi.fn(async () => essai() as any),
  proposer: vi.fn(async () => ({ essai: essai(), mesurable: true }) as any),
  maj: vi.fn(async () => true),
  creer: vi.fn(async (e: any) => ({ id: 4, ...e })),
  proposerRegle: vi.fn(async () => ({ id: 77 }) as any),
  aujourdhui: () => "2026-12-08",
};

let server: http.Server; let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  deps.actif.mockReturnValue(true);
  const app = express(); app.use(express.json());
  registerEssaisRoutes(app, deps);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address(); port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const req = (method: string, path: string, body?: any) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("routes des essais", () => {
  it("hors interrupteur : 403", async () => {
    deps.actif.mockReturnValue(false);
    expect((await req("GET", "/api/essais")).status).toBe(403);
  });
  it("essai d'un autre compte : 404", async () => {
    deps.lire.mockResolvedValueOnce(null);
    expect((await req("POST", "/api/essais/3/lancer")).status).toBe(404);
  });
  it("PATCH sur un essai en cours : 409", async () => {
    deps.lire.mockResolvedValueOnce(essai({ statut: "en_cours" }));
    expect((await req("PATCH", "/api/essais/3", { titre: "x" })).status).toBe(409);
  });
  it("lancer : en cours à partir du lundi suivant", async () => {
    expect((await req("POST", "/api/essais/3/lancer")).status).toBe(200);
    expect(deps.maj).toHaveBeenCalledWith("user-1", 3, "propose", { statut: "en_cours", lundiDebut: "2026-12-14" });
  });
  it("un autre essai déjà en cours sur ce projet : lancement refusé (409), rien n'est écrit", async () => {
    deps.liste.mockResolvedValueOnce([essai({ id: 8, statut: "en_cours", lundiDebut: "2026-12-07" })]);
    const r = await req("POST", "/api/essais/3/lancer");
    expect(r.status).toBe(409);
    expect(((await r.json()) as any).message).toBe("essai_en_cours");
    expect(deps.maj).not.toHaveBeenCalled();
  });
  it("envie vide : 400", async () => {
    expect((await req("POST", "/api/essais", { projectId: 15, envie: "  " })).status).toBe(400);
  });
  it("bilan « adapter » sans consigne : 400", async () => {
    expect((await req("POST", "/api/essais/3/bilan", { choix: "adapter" })).status).toBe(400);
  });
  it("bilan « adapter » : l'essai s'arrête, un nouveau reprend avec la consigne donnée", async () => {
    deps.lire.mockResolvedValueOnce(essai({ statut: "bilan" }));
    expect((await req("POST", "/api/essais/3/bilan", { choix: "adapter", consigne: "Plus court" })).status).toBe(200);
    expect(deps.maj).toHaveBeenCalledWith("user-1", 3, "bilan", { statut: "arrete" });
    expect(deps.creer).toHaveBeenCalledWith(expect.objectContaining({ reprendDe: 3, consigne: "Plus court", statut: "en_cours", lundiDebut: "2026-12-14", projectId: 15 }));
  });
  it("bilan « garder » : propose une règle à suivre, avec accord", async () => {
    deps.lire.mockResolvedValueOnce(essai({ statut: "bilan" }));
    const r: any = await (await req("POST", "/api/essais/3/bilan", { choix: "garder" })).json();
    expect(deps.proposerRegle).toHaveBeenCalledWith("user-1", expect.objectContaining({ projetId: 15, sens: "suivre" }));
    expect(r.proposition).toEqual({ id: 77 });
  });
  it("bilan sur un essai pas en bilan : 409", async () => {
    expect((await req("POST", "/api/essais/3/bilan", { choix: "arreter" })).status).toBe(409);
  });
});
