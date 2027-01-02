// Routes de l'envoi à Metricool : choix de la carte, top du jour, renvoi, premier allumage.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "u1"; next(); } }));
const { registerMetricoolEnvoiRoutes } = await import("./routes-metricool-envoi");

const REEL = { id: 7, userId: "u1", projectId: 15, platform: "instagram", postFormat: "reel", contentStatus: "draft", postStatus: "pending",
  publishedAt: null, origine: null, metricoolRef: null, envoiMetricool: null };
const TOP = { jour: "2026-12-21", morceaux: [{ rang: 1, audioId: "111", titre: "Nicole Kidman", artiste: "ADÉLA", explicite: true }, { rang: 3, audioId: "333", titre: "silly cat", artiste: "Carpe", explicite: false }] };

function fausses() {
  return {
    actif: vi.fn(() => true),
    parMetricool: vi.fn(async () => true),
    lirePost: vi.fn(async (id: number) => (id === 7 ? { ...REEL } : undefined)),
    ecrireChoix: vi.fn(async (_i: number, _u: string, choix: any) => ({ ...REEL, envoiMetricool: choix })),
    suivre: vi.fn(async () => {}),
    renvoyer: vi.fn(async () => ({ envoi: "programme" as const })),
    top: vi.fn(async () => TOP),
    recents: vi.fn(async () => new Set(["111"])),
    liste: vi.fn(async () => [{ id: 7, titre: "Le Reel", reseau: "instagram", date: "2026-12-23T09:00:00.000Z", partira: true }]),
    envoyerListe: vi.fn(async () => ({ envoyes: 1, attenteClient: 0, echecs: [] })),
    compte: vi.fn(async () => ({ instagram: "seul" as const })),
  };
}
let d: ReturnType<typeof fausses>;
let server: http.Server;
let port: number;
beforeEach(async () => {
  d = fausses();
  const app = express();
  app.use(express.json());
  registerMetricoolEnvoiRoutes(app, d as any);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address();
  port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const req = async (method: string, path: string, body?: any) => {
  const r = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return { status: r.status, data: await r.json().catch(() => null) };
};

describe("musique du top du jour", () => {
  it("le top, et la proposition : le mieux classé pas encore utilisé par le projet", async () => {
    const r = await req("GET", "/api/atelier/posts/7/musique");
    expect(r.status).toBe(200);
    expect(r.data.jour).toBe("2026-12-21");
    expect(r.data.morceaux).toHaveLength(2);
    expect(r.data.proposition).toMatchObject({ audioId: "333", titre: "silly cat", rang: 3 });
    expect((await req("GET", "/api/atelier/posts/8/musique")).status).toBe(404);
  });
});

describe("choix de la carte", () => {
  it("enregistre la musique choisie ; un post déjà envoyé est mis à jour dans Metricool", async () => {
    const choix = { musique: { audioId: "111", titre: "Nicole Kidman", artiste: "ADÉLA", rang: 1, jour: "2026-12-21" } };
    const r = await req("PUT", "/api/atelier/posts/7/metricool", choix);
    expect(r.status).toBe(200);
    expect(d.ecrireChoix).toHaveBeenCalledWith(7, "u1", choix);
    expect(d.suivre).not.toHaveBeenCalled();
    d.lirePost.mockResolvedValueOnce({ ...REEL, contentStatus: "ready", metricoolRef: "901:instagram" });
    await req("PUT", "/api/atelier/posts/7/metricool", { identifications: ["salomon"] });
    expect(d.suivre).toHaveBeenCalledWith("u1", 7);
  });

  it("invalide : 400 ; post écrit hors de Naya : 409 ; envoi en cours : 409, rien d'écrit", async () => {
    expect((await req("PUT", "/api/atelier/posts/7/metricool", { identifications: "salomon" })).status).toBe(400);
    d.lirePost.mockResolvedValueOnce({ ...REEL, origine: "metricool", metricoolRef: "5:instagram" });
    expect((await req("PUT", "/api/atelier/posts/7/metricool", { musique: null })).status).toBe(409);
    d.ecrireChoix.mockResolvedValueOnce(null as any);
    const r = await req("PUT", "/api/atelier/posts/7/metricool", { musique: null });
    expect(r).toEqual({ status: 409, data: { message: "Un envoi de ce post est en cours : réessaie dans un instant." } });
  });
});

describe("type du compte (spec § 8)", () => {
  it("le type du compte de la marque, et les options qu'il n'a pas", async () => {
    const r = await req("GET", "/api/atelier/posts/7/metricool/compte");
    expect(r).toEqual({ status: 200, data: { compte: { instagram: "seul" }, retirees: ["musique", "partenariat"] } });
    expect(d.compte).toHaveBeenCalledWith("u1", expect.objectContaining({ id: 7 }));
  });
  it("Metricool ne dit rien : rien n'est retiré ; post inconnu : 404", async () => {
    d.compte.mockResolvedValueOnce(null as any);
    expect((await req("GET", "/api/atelier/posts/7/metricool/compte")).data).toEqual({ compte: null, retirees: [] });
    expect((await req("GET", "/api/atelier/posts/8/metricool/compte")).status).toBe(404);
  });
});

describe("renvoyer", () => {
  it("le résultat de l'envoi ; un refus : 409 avec son message", async () => {
    expect((await req("POST", "/api/atelier/posts/7/metricool/renvoyer")).data).toEqual({ envoi: "programme" });
    d.renvoyer.mockResolvedValueOnce({ envoi: "refus", message: "Ce post n'est pas un envoi en échec." } as any);
    expect(await req("POST", "/api/atelier/posts/7/metricool/renvoyer")).toEqual({ status: 409, data: { message: "Ce post n'est pas un envoi en échec." } });
  });

  it("déjà en ligne, ou Metricool illisible : l'écran reçoit de quoi le dire", async () => {
    for (const r of [
      { envoi: "deja_publie", le: "2026-12-28T16:00:00.000Z", ancienneVersion: true },
      { envoi: "echec", raison: "illisible", message: "rien n'a été renvoyé" },
    ]) {
      d.renvoyer.mockResolvedValueOnce(r as any);
      expect(await req("POST", "/api/atelier/posts/7/metricool/renvoyer")).toEqual({ status: 200, data: r });
    }
  });
});

describe("premier allumage", () => {
  it("la liste, puis l'envoi des seuls posts montrés", async () => {
    expect((await req("GET", "/api/metricool/envoi/allumage")).data).toMatchObject({ actif: true, posts: [{ id: 7, partira: true }] });
    expect((await req("POST", "/api/metricool/envoi/allumage", { ids: [7] })).data).toEqual({ envoyes: 1, attenteClient: 0, echecs: [] });
    expect(d.envoyerListe).toHaveBeenCalledWith("u1", [7]);
    expect((await req("POST", "/api/metricool/envoi/allumage", { ids: "7" })).status).toBe(400);
  });

  it("interrupteur éteint : la liste se lit quand même (à montrer avant d'allumer), rien n'est envoyé", async () => {
    d.actif.mockReturnValue(false);
    expect((await req("GET", "/api/metricool/envoi/allumage")).data).toMatchObject({ actif: false, posts: [{ id: 7, partira: true }] });
    expect((await req("POST", "/api/metricool/envoi/allumage", { ids: [7] })).status).toBe(409);
    expect(d.envoyerListe).not.toHaveBeenCalled();
  });
});
