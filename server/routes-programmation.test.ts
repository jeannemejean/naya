// Programmation d'un post : ce que la fenêtre montre après un échec, et les visuels qui partent.
import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  storage: { getContentById: vi.fn(), getMediaItemById: vi.fn(), updateContent: vi.fn() },
  metricool: null as any,
}));
vi.mock("./storage", () => ({ storage: h.storage }));
vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
vi.mock("./services/connexions/comptes", () => ({ compteDePublication: vi.fn(async () => ({ compte: { id: 40, platform: "linkedin", accountName: "Page", isActive: true, expiresAt: null } })) }));
vi.mock("./services/gestion-posts/historique", () => ({ journaliser: vi.fn(async () => {}), journaliserChangement: vi.fn(async () => {}) }));
vi.mock("./services/validation/relance", () => ({ champsRelanceValidation: () => ({}), journaliserRelanceSiEdite: vi.fn(async () => {}) }));
vi.mock("./services/metricool/envoi/deps", () => ({ projetParMetricool: async () => h.metricool != null, annoncePost: async () => h.metricool }));
const { registerProgrammationRoutes } = await import("./routes-programmation");

let post: any;
let server: http.Server; let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  h.metricool = null;
  post = { id: 5, userId: "user-1", campaignId: null, body: "Texte", platform: "linkedin", mediaIds: [1, 2], scheduledFor: new Date(Date.now() + 86_400_000), postStatus: "pending", autoPost: false, lastError: null };
  h.storage.getContentById.mockImplementation(async () => post);
  h.storage.updateContent.mockImplementation(async (_id: number, patch: any) => Object.assign(post, patch));
  h.storage.getMediaItemById.mockImplementation(async (id: number) => (id === 1 ? { url: "https://x/1.jpg", mimeType: "image/jpeg" } : undefined));
  const app = express(); app.use(express.json());
  registerProgrammationRoutes(app);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address(); port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const req = (method: string, body?: any) => fetch(`http://127.0.0.1:${port}/api/content/5/programmation`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("programmation d'un post", () => {
  it("un échec inconnu de l'écran est dit en clair, un code connu reste un code", async () => {
    Object.assign(post, { postStatus: "failed", lastError: "a_verifier|fetch failed" });
    expect((await (await req("GET")).json() as any).derniereErreur).toContain("Vérifie sur le réseau avant de le republier");
    post.lastError = "publication_manquee";
    expect((await (await req("GET")).json() as any).derniereErreur).toContain("Naya était indisponible");
    post.lastError = "compte_expire";
    expect((await (await req("GET")).json() as any).derniereErreur).toBe("compte_expire");
    post.lastError = null;
    expect((await (await req("GET")).json() as any).derniereErreur).toBeNull();
  });
  it("un visuel disparu de la médiathèque est retiré quand on programme", async () => {
    expect((await req("POST", {})).status).toBe(200);
    expect(h.storage.updateContent).toHaveBeenLastCalledWith(5, expect.objectContaining({ autoPost: true, mediaIds: [1] }));
  });
  it("un projet qui publie par Metricool : le compte de Naya n'est jamais annoncé", async () => {
    h.metricool = { par: "metricool", marque: "Agence JMD", compte: "page", carte: { etat: null } };
    const e = await (await req("GET")).json() as any;
    expect(e.metricool).toMatchObject({ marque: "Agence JMD", compte: "page" });
    expect(e.compte).toBeNull();
    expect((await req("POST", {})).status).toBe(409);
    expect(h.storage.updateContent).not.toHaveBeenCalled();
  });
  it("un post pas encore rédigé ne part jamais avec sa consigne", async () => {
    Object.assign(post, { campaignId: 3, contentStatus: "idea", consigne: null, body: "Montrer les trois offres" });
    expect((await (await req("GET")).json() as any)).toMatchObject({ aRediger: true, problemes: expect.arrayContaining(["a_rediger"]) });
    const r = await req("POST", { body: "Montrer les trois offres" });
    expect(r.status).toBe(422);
    expect(h.storage.updateContent).not.toHaveBeenCalledWith(5, expect.objectContaining({ autoPost: true }));
    expect((await req("POST", { body: "Le vrai texte du post" })).status).toBe(200);
  });
});
