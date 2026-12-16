import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("./storage", () => ({ storage: {} }));
vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "u1"; next(); } }));

const { registerRechercheRoutes, REQUETE_MAX } = await import("./routes-recherche");

describe("GET /api/recherche", () => {
  const chercher = vi.fn(async (_u: string, _q: string): Promise<any[]> => [{ type: "tache", id: 3 }]);
  let serveur: http.Server, base = "";
  beforeEach(async () => {
    chercher.mockClear();
    const app = express();
    registerRechercheRoutes(app, chercher);
    serveur = http.createServer(app);
    await new Promise<void>((ok) => serveur.listen(0, "127.0.0.1", ok));
    base = `http://127.0.0.1:${(serveur.address() as any).port}`;
  });
  afterEach(() => new Promise<void>((ok) => { serveur.close(() => ok()); }));

  it("cherche pour la personne connectée, et elle seule", async () => {
    const r = await fetch(`${base}/api/recherche?q=${encodeURIComponent(" galerie ")}&userId=u2`);
    expect(await r.json()).toEqual({ resultats: [{ type: "tache", id: 3 }] });
    expect(chercher).toHaveBeenCalledWith("u1", "galerie");
  });
  it("champ vide, répété ou interminable : jamais une erreur", async () => {
    expect(await (await fetch(`${base}/api/recherche`)).json()).toEqual({ resultats: [] });
    expect(await (await fetch(`${base}/api/recherche?q=a&q=b`)).json()).toEqual({ resultats: [] });
    expect(chercher).not.toHaveBeenCalled();
    await fetch(`${base}/api/recherche?q=${"a".repeat(900)}`);
    expect(chercher.mock.calls[0][1]).toHaveLength(REQUETE_MAX);
  });
  it("en panne : une erreur nette, sans détail technique", async () => {
    chercher.mockRejectedValueOnce(new Error("boom params: secret"));
    const r = await fetch(`${base}/api/recherche?q=x1`);
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ message: "recherche_indisponible" });
  });
});
