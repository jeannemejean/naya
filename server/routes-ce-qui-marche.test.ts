import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const { registerCeQuiMarcheRoutes, texteDuConstat } = await import("./routes-ce-qui-marche");

const stat = (type: "reel" | "post", interactions: number) => ({ reseau: "instagram", type, publieLe: "2026-12-02T10:00:00.000Z", texte: "x", url: null, portee: 100, vues: null, interactions, enregistrements: null, partages: null });
const statsBonnes = [stat("reel", 7), stat("reel", 7), stat("reel", 7), stat("post", 2), stat("post", 2), stat("post", 2)];
const deps = {
  actif: vi.fn(() => true),
  projets: vi.fn(async () => [{ id: 15, nom: "Agence JMD" }, { id: 16, nom: "Jeanne" }]),
  stats: vi.fn(async (): Promise<any> => statsBonnes),
  postsNaya: vi.fn(async () => [] as any[]),
  masques: vi.fn(async () => ({})),
  masquer: vi.fn(async () => {}),
  proposerRegle: vi.fn(async () => ({ id: 77 }) as any),
  aujourdhui: () => "2026-12-20",
};

let server: http.Server; let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  deps.stats.mockImplementation(async () => statsBonnes);
  const app = express(); app.use(express.json());
  registerCeQuiMarcheRoutes(app, deps);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address(); port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const req = (method: string, path: string, body?: any) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("ce qui marche — routes", () => {
  it("hors interrupteur : 403", async () => {
    deps.actif.mockReturnValueOnce(false);
    expect((await req("GET", "/api/atelier-v2/ce-qui-marche?projet=tout")).status).toBe(403);
  });
  it("projet d'un autre compte : 404", async () => {
    expect((await req("GET", "/api/atelier-v2/ce-qui-marche?projet=99")).status).toBe(404);
  });
  it("sans connexion : bloc « non connecté », aucun constat", async () => {
    deps.stats.mockImplementation(async () => "non_connecte");
    const r: any = await (await req("GET", "/api/atelier-v2/ce-qui-marche?projet=15")).json();
    expect(r.blocs).toEqual([{ projectId: 15, nom: "Agence JMD", etat: { statut: "non_connecte" }, linkedin: false }]);
  });
  it("« tout » : un bloc par projet lisible ou publié, pas les autres", async () => {
    deps.stats.mockImplementation(async (_u: string, p: number) => (p === 15 ? statsBonnes : "non_connecte"));
    const r: any = await (await req("GET", "/api/atelier-v2/ce-qui-marche?projet=tout")).json();
    expect(r.blocs.map((b: any) => b.projectId)).toEqual([15]);
    expect(r.blocs[0].etat.statut).toBe("ok");
  });
  it("retenir un constat inconnu : 404, rien proposé", async () => {
    expect((await req("POST", "/api/atelier-v2/constats/retenir", { projetId: 15, cle: "format:story:suivre" })).status).toBe(404);
    expect(deps.proposerRegle).not.toHaveBeenCalled();
  });
  it("retenir un constat : la règle est recalculée côté serveur et proposée avec son sens", async () => {
    const r: any = await (await req("POST", "/api/atelier-v2/constats/retenir", { projetId: 15, cle: "format:reel:suivre" })).json();
    expect(deps.proposerRegle).toHaveBeenCalledWith("user-1", { projetId: 15, sens: "suivre", texte: "Faire plus de reels : 7 % d'engagement contre 4,5 % en moyenne." });
    expect(r).toEqual({ id: 77 });
  });
  it("masquer : 30 jours, pour ce projet seulement", async () => {
    expect((await req("POST", "/api/atelier-v2/constats/masquer", { projetId: 15, cle: "format:reel:suivre" })).status).toBe(200);
    expect(deps.masquer).toHaveBeenCalledWith("user-1", "15:format:reel:suivre", "2027-01-19");
  });
  it("un constat masqué dans un projet reste visible dans un autre", async () => {
    deps.masques.mockResolvedValueOnce({ "16:format:reel:suivre": "2027-01-19" } as any);
    const r: any = await (await req("GET", "/api/atelier-v2/ce-qui-marche?projet=15")).json();
    expect(r.blocs[0].etat.constats.map((c: any) => c.cle)).toContain("format:reel:suivre");
    deps.masques.mockResolvedValueOnce({ "15:format:reel:suivre": "2027-01-19" } as any);
    const r2: any = await (await req("GET", "/api/atelier-v2/ce-qui-marche?projet=15")).json();
    expect((r2.blocs[0].etat.constats ?? []).map((c: any) => c.cle)).not.toContain("format:reel:suivre");
  });
});

describe("texteDuConstat", () => {
  it("pilier et sens éviter", () => {
    expect(texteDuConstat({ cle: "pilier:Coulisses:eviter", sens: "eviter", groupe: { dimension: "pilier", valeur: "Coulisses" }, n: 3, engagement: 0.012, moyenne: 0.031, comparaison: null }))
      .toBe("Faire moins de posts du pilier « Coulisses » : 1,2 % d'engagement contre 3,1 % en moyenne.");
  });
});
