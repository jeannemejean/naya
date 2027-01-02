import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "u1"; next(); } }));
const { registerAValiderRoutes } = await import("./routes-a-valider");

const maintenant = new Date("2027-01-05T08:10:00+01:00");
const post = { id: 5, title: "Carrousel", body: "Texte", platform: "linkedin", postFormat: "document", projet: "Agence JMD", scheduledFor: new Date("2027-01-07T07:30:00Z"), etat: "brouillon", manques: [], externe: false, medias: [], couvertureUrl: null, erreurPublication: null, compteConnecte: true, metricool: null, finirSurTelephone: false };
const d = { edition: vi.fn(async () => null as any), posts: vi.fn(async () => [post] as any), prospects: vi.fn(async () => [] as any), now: () => maintenant };
let server: http.Server, port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  const app = express(); registerAValiderRoutes(app, d);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  port = (server.address() as any).port;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const lire = async () => { const r = await fetch(`http://127.0.0.1:${port}/api/a-valider`); return { status: r.status, corps: await r.json() }; };

describe("GET /api/a-valider", () => {
  it("lit l'édition du jour à Paris et les posts des quatorze jours qui viennent, pour ce compte seulement", async () => {
    const { status, corps } = await lire();
    expect(status).toBe(200);
    expect(d.edition).toHaveBeenCalledWith("u1", "2027-01-05", maintenant);
    expect(d.posts).toHaveBeenCalledWith("u1", maintenant, new Date("2027-01-19T07:10:00Z"));
    expect(d.prospects).toHaveBeenCalledWith("u1");
    expect(corps).toMatchObject({ aVoir: [{ genre: "post", id: 5, sortie: "seul" }], pannes: [] });
  });
  it("une partie en panne est nommée, le reste s'affiche", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    d.edition.mockRejectedValueOnce(new Error("base"));
    d.prospects.mockRejectedValueOnce(new Error("base"));
    const { status, corps } = await lire();
    expect(status).toBe(200);
    expect(corps.aVoir).toHaveLength(1);
    expect(corps.pannes.sort()).toEqual(["prospects", "reels"]);
  });
});
