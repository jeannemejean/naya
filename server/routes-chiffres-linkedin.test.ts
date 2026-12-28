import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const { registerChiffresLinkedinRoutes } = await import("./routes-chiffres-linkedin");

const stat = (id: string, jour: string, vues: number, texte: string) => ({ id, publieLe: `2026-12-${jour}T08:00:00.000Z`, texte, url: null, vues, personnes: null, reactions: null, commentaires: null, partages: null });
const POST_JEANNE = "On a enterré les influenceurs un peu vite.";
const deps = {
  actif: vi.fn(() => true),
  projets: vi.fn(async () => [{ id: 15, nom: "Agence JMD" }, { id: 16, nom: "Jeanne" }, { id: 17, nom: "Sans marque" }]),
  linkedin: vi.fn(async (_u: string, p: number): Promise<any> => (p === 17 ? null : [{ blogId: `b${p}`, nom: `marque ${p}`, statut: "ok", posts: [stat(`s${p}`, "09", p === 16 ? 268 : 4, p === 16 ? POST_JEANNE : "Les meilleures campagnes de la semaine")] }])),
  postsNaya: vi.fn(async (_u: string, p: number): Promise<any[]> => (p === 16 ? [{ id: 258, platform: "linkedin", postFormat: "text", pillar: null, essaiId: null, scheduledFor: "2026-12-09T08:00:00.000Z", body: POST_JEANNE }] : [])),
  maintenant: () => new Date("2026-12-28T10:00:00Z"),
};
let server: http.Server; let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  const app = express();
  registerChiffresLinkedinRoutes(app, deps);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address(); port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const lire = (projet: string) => fetch(`http://127.0.0.1:${port}/api/atelier-v2/chiffres-linkedin?projet=${projet}`);

describe("chiffres LinkedIn — route", () => {
  it("hors interrupteur : 403 ; projet d'un autre compte : 404", async () => {
    deps.actif.mockReturnValueOnce(false);
    expect((await lire("tout")).status).toBe(403);
    expect((await lire("99")).status).toBe(404);
    expect(deps.linkedin).not.toHaveBeenCalled();
  });
  it("« tout » : un compte par projet relié, sous le nom du projet, et les chiffres de chaque carte", async () => {
    const r: any = await (await lire("tout")).json();
    expect(r.comptes.map((c: any) => [c.projectId, c.nom, c.statut, c.posts[0].vues])).toEqual([[15, "Agence JMD", "ok", 4], [16, "Jeanne", "ok", 268]]);
    expect(r.parPost).toEqual({ 258: { vues: 268, personnes: null, moyenne: null } });
    expect(r.depuis).toBe("2026-07-01T10:00:00.000Z");
  });
  it("un projet sans marque reliée : ses posts ne sont même pas lus", async () => {
    await lire("tout");
    expect(deps.postsNaya.mock.calls.map((c) => c[1])).toEqual([15, 16]);
  });
  it("un projet : lui seul", async () => {
    const r: any = await (await lire("16")).json();
    expect(r.comptes.map((c: any) => c.projectId)).toEqual([16]);
    expect(deps.linkedin).toHaveBeenCalledTimes(1);
  });
  it("deux comptes sur un même projet : chacun sous le nom de sa marque", async () => {
    deps.linkedin.mockResolvedValueOnce([{ blogId: "a", nom: "Page", statut: "ok", posts: [] }, { blogId: "b", nom: "Profil", statut: "ok", posts: [] }]);
    const r: any = await (await lire("16")).json();
    expect(r.comptes.map((c: any) => c.nom)).toEqual(["Page", "Profil"]);
  });
  it("compte sans LinkedIn chez Metricool : montré seulement si le projet y publie", async () => {
    deps.linkedin.mockResolvedValueOnce([{ blogId: "a", nom: "x", statut: "absent", posts: [] }]);
    expect(((await (await lire("15")).json()) as any).comptes).toEqual([]);
    deps.linkedin.mockResolvedValueOnce([{ blogId: "a", nom: "x", statut: "absent", posts: [] }]);
    expect(((await (await lire("16")).json()) as any).comptes).toMatchObject([{ statut: "absent", nom: "Jeanne", posts: [], moyenne: null, nonDonnes: [] }]);
  });
  it("un projet en panne n'empêche pas l'autre ; les posts de Naya illisibles non plus", async () => {
    deps.linkedin.mockImplementationOnce(async () => { throw new Error("base"); });
    deps.postsNaya.mockImplementation(async () => { throw new Error("base"); });
    const r: any = await (await lire("tout")).json();
    expect(r.comptes.map((c: any) => [c.projectId, c.statut])).toEqual([[15, "illisible"], [16, "ok"]]);
    expect(r.parPost).toEqual({});
  });
});
