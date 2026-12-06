// Routes des règles de contenu (spec 2026-12-06). Stockage, dépôt et interrupteur mockés.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

vi.mock("./auth", () => ({
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); },
}));
const storageMock = {
  getProject: vi.fn(async (id: number, u: string) => (id === 16 && u === "user-1" ? { id: 16, name: "Jeanne" } : undefined)),
  getProjects: vi.fn(async () => [{ id: 16, name: "Jeanne" }, { id: 15, name: "Agence JMD" }]),
};
vi.mock("./storage", () => ({ storage: storageMock }));
const drapeau = vi.hoisted(() => ({ actif: true }));
vi.mock("./services/fil/interrupteur", () => ({ reglesContenuActivesPour: () => drapeau.actif }));
const st = vi.hoisted(() => ({
  reglesDuProjet: vi.fn(), regleDe: vi.fn(), modifierRegle: vi.fn(), retirerRegle: vi.fn(),
}));
vi.mock("./services/regles/stockage", () => st);
const rp = vi.hoisted(() => ({ proposerRepriseSiPremiere: vi.fn(async () => false) }));
vi.mock("./services/regles/reprise", () => rp);
const dp = vi.hoisted(() => ({ propositionsEnAttente: vi.fn(async () => [] as any[]) }));
vi.mock("./services/agent/depot", () => ({ depot: dp }));
const ry = vi.hoisted(() => ({ rythmeDeLaMarque: vi.fn(async () => ({ texte: "Rythme de publication dans Naya : 2 posts par semaine.", parSemaine: 2 })), ecrireRythme: vi.fn(async () => {}) }));
vi.mock("./services/campagne/rythme", async (orig) => ({ ...(await orig<any>()), ...ry }));

const { registerReglesRoutes } = await import("./routes-regles");
const app = express();
app.use(express.json());
registerReglesRoutes(app);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
afterAll(() => server.close());
const appel = (method: string, path: string, body?: unknown) =>
  fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

const regle = (id: number, texte: string, projectId: number | null = 16) => ({ id, projectId, texte, sens: "suivre", source: "note" });

beforeEach(() => {
  vi.clearAllMocks();
  drapeau.actif = true;
  st.reglesDuProjet.mockResolvedValue([regle(1, "Ton direct")]);
  st.regleDe.mockImplementation(async (_u: string, id: number) => (id === 1 ? regle(1, "Ton direct") : id === 2 ? regle(2, "Pas de jargon") : null));
  st.modifierRegle.mockResolvedValue(true);
  st.retirerRegle.mockResolvedValue(true);
});

describe("GET /api/regles", () => {
  it("hors interrupteur : inactif", async () => {
    drapeau.actif = false;
    expect(await (await appel("GET", "/api/regles?projet=16")).json()).toEqual({ actif: false });
  });
  it("un projet : ses règles, son rythme, ses propositions en attente ; la reprise est tentée", async () => {
    dp.propositionsEnAttente.mockResolvedValue([
      { id: 7, outil: "retenir_regle", arguments: { projetId: 16, texte: "x" }, changements: [{ libelle: "Règle", avant: null, apres: "x" }], expireA: new Date("2026-12-20T00:00:00Z") },
      { id: 8, outil: "retenir_regle", arguments: { projetId: 15, texte: "y" }, changements: [], expireA: new Date("2026-12-20T00:00:00Z") },
      { id: 9, outil: "reprendre_regles", arguments: { regles: [] }, changements: [], expireA: new Date("2026-12-20T00:00:00Z") },
      // Règle de réponse à la communauté : jamais dans l'encadré des règles de contenu.
      { id: 10, outil: "retenir_regle", arguments: { projetId: 16, texte: "Toujours tutoyer", portee: "communaute" }, changements: [], expireA: new Date("2026-12-20T00:00:00Z") },
    ]);
    const r = await (await appel("GET", "/api/regles?projet=16")).json();
    expect(r.actif).toBe(true);
    expect(r.projets).toEqual([{ id: 16, nom: "Jeanne" }, { id: 15, nom: "Agence JMD" }]);
    expect(r.regles).toEqual([regle(1, "Ton direct")]);
    expect(r.rythme).toBe("2 posts par semaine.");
    expect(r.propositions.map((p: any) => p.id)).toEqual([7, 9]);
    expect(rp.proposerRepriseSiPremiere).toHaveBeenCalledWith("user-1");
    expect(st.reglesDuProjet).toHaveBeenCalledWith("user-1", 16);
  });
  it("toutes les marques : portée null, pas de rythme", async () => {
    const r = await (await appel("GET", "/api/regles?projet=tous")).json();
    expect(st.reglesDuProjet).toHaveBeenCalledWith("user-1", null);
    expect(r.rythme).toBeNull();
  });
  it("projet d'une autre : 404", async () => {
    expect((await appel("GET", "/api/regles?projet=99")).status).toBe(404);
  });
});

describe("modifier, retirer, rythme", () => {
  it("PATCH : vide 400, d'une autre 404, doublon 409, sinon ok", async () => {
    expect((await appel("PATCH", "/api/regles/1", { texte: "  " })).status).toBe(400);
    expect((await appel("PATCH", "/api/regles/77", { texte: "Autre" })).status).toBe(404);
    st.reglesDuProjet.mockResolvedValue([regle(1, "Ton direct"), regle(2, "Pas de jargon")]);
    expect((await appel("PATCH", "/api/regles/1", { texte: "pas de jargon." })).status).toBe(409);
    const ok = await appel("PATCH", "/api/regles/1", { texte: "Ton direct et chaleureux" });
    expect(await ok.json()).toEqual({ ok: true });
    expect(st.modifierRegle).toHaveBeenCalledWith("user-1", 1, "Ton direct et chaleureux");
  });
  it("DELETE : ok ; d'une autre 404", async () => {
    expect(await (await appel("DELETE", "/api/regles/1")).json()).toEqual({ ok: true });
    st.retirerRegle.mockResolvedValue(false);
    expect((await appel("DELETE", "/api/regles/77")).status).toBe(404);
  });
  it("PUT rythme : 15 refusé, projet d'une autre 404, sinon écrit", async () => {
    expect((await appel("PUT", "/api/regles/rythme/16", { postsParSemaine: 15 })).status).toBe(400);
    expect((await appel("PUT", "/api/regles/rythme/99", { postsParSemaine: 2 })).status).toBe(404);
    expect((await appel("PUT", "/api/regles/rythme/16", { postsParSemaine: 2 })).status).toBe(200);
    expect(ry.ecrireRythme).toHaveBeenCalledWith("user-1", 16, "Rythme de publication dans Naya : 2 posts par semaine.");
  });
  it("hors interrupteur : 404 partout", async () => {
    drapeau.actif = false;
    expect((await appel("PATCH", "/api/regles/1", { texte: "x" })).status).toBe(404);
    expect((await appel("DELETE", "/api/regles/1")).status).toBe(404);
    expect((await appel("PUT", "/api/regles/rythme/16", { postsParSemaine: 2 })).status).toBe(404);
  });
});

describe("la reprise ne retient pas l'encadré (revue finale I3)", () => {
  it("GET répond même si la reprise ne se termine jamais", async () => {
    rp.proposerRepriseSiPremiere.mockImplementation(() => new Promise<boolean>(() => {}));
    const r = await Promise.race([
      appel("GET", "/api/regles?projet=16").then((x) => x.status),
      new Promise((ok) => setTimeout(() => ok("bloqué"), 1000)),
    ]);
    expect(r).toBe(200);
  });
});
