// Route de l'accueil v2 (spec 2026-12-06). Tout est mocké.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const drapeau = vi.hoisted(() => ({ actif: true, aquarelle: false }));
vi.mock("./services/fil/interrupteur", () => ({ accueilV2ActifPour: () => drapeau.actif, aquarelleActivePour: () => drapeau.aquarelle }));
const sm = vi.hoisted(() => ({
  getUserPreferences: vi.fn(async () => ({ accueil: null })),
  getPostsEntre: vi.fn(async () => [] as any[]),
  getReprisesNonVues: vi.fn(async () => [{ id: 1 }, { id: 2 }]),
}));
vi.mock("./storage", () => ({ storage: sm }));
const ca = vi.hoisted(() => ({ cartesAccueil: vi.fn(async () => ({ cartes: [{ cle: "taches_semaine" }], catalogue: [], favoris: [], choix: { cartes: [], favori: null } })) }));
vi.mock("./services/accueil/cartes", () => ca);
vi.mock("./services/accueil/cartes-deps", () => ({ sourcesCartes: () => ({}) }));
const li = vi.hoisted(() => ({ chargerLignesNaya: vi.fn(async () => [{ cle: "profil" }]) }));
vi.mock("./services/accueil/lignes", () => li);
const ur = vi.hoisted(() => ({ passerUrgences: vi.fn(async () => ({ aValider: 0, echecs: 0 })) }));
vi.mock("./services/accueil/urgences", () => ur);
vi.mock("./services/accueil/urgences-deps", () => ({ depsUrgences: {} }));

const { registerAccueilRoutes } = await import("./routes-accueil");
const app = express();
app.use(express.json());
registerAccueilRoutes(app);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
afterAll(() => server.close());
const get = () => fetch(`http://127.0.0.1:${port}/api/accueil`);

beforeEach(() => { vi.clearAllMocks(); drapeau.actif = true; drapeau.aquarelle = false; });

describe("GET /api/accueil", () => {
  it("hors interrupteur : inactif, sans aucune lecture", async () => {
    drapeau.actif = false;
    expect(await (await get()).json()).toEqual({ actif: false });
    expect(sm.getUserPreferences).not.toHaveBeenCalled();
    expect(ca.cartesAccueil).not.toHaveBeenCalled();
    expect(ur.passerUrgences).not.toHaveBeenCalled();
  });
  it("sous interrupteur : cartes, lignes, publications, repris", async () => {
    const r = await (await get()).json();
    expect(Object.keys(r).sort()).toEqual(["actif", "cartes", "catalogue", "choix", "favoris", "lignes", "publications", "repris"]);
    expect(r.repris).toBe(2);
    expect(r.lignes).toEqual([{ cle: "profil" }]);
    expect(ur.passerUrgences).toHaveBeenCalled();
  });
  it("juste après minuit à Paris : un post automatique du jour est bien listé", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-12-06T23:38:00Z")); // 00 h 38 à Paris, le 7
    try {
      sm.getPostsEntre.mockResolvedValue([
        { id: 1, title: "Auto", platform: "linkedin", scheduledFor: new Date("2026-12-07T14:00:00Z"), autoPost: true, contentStatus: "ready", publishedAt: null, postStatus: "pending" },
      ]);
      const r = await (await get()).json();
      expect(r.publications.map((p: any) => p.id)).toEqual([1]);
    } finally {
      vi.useRealTimers();
    }
  });
  it("publications : seulement les posts automatiques validés, non publiés", async () => {
    // Midi à Paris, le jour de Paris (et non le jour UTC : faux entre minuit et 1 h).
    const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    const auj = new Date(`${jour}T11:00:00Z`);
    sm.getPostsEntre.mockResolvedValue([
      { id: 1, title: "Auto", platform: "linkedin", scheduledFor: auj, autoPost: true, contentStatus: "ready", publishedAt: null, postStatus: "pending" },
      { id: 2, title: "Brouillon", platform: "instagram", scheduledFor: auj, autoPost: false, contentStatus: "draft", publishedAt: null, postStatus: "pending" },
      { id: 3, title: "Déjà publié", platform: "instagram", scheduledFor: auj, autoPost: true, contentStatus: "ready", publishedAt: auj, postStatus: "posted" },
    ]);
    const r = await (await get()).json();
    expect(r.publications.map((p: any) => p.id)).toEqual([1]);
    expect(r.publications[0]).toMatchObject({ titre: "Auto", reseau: "linkedin" });
    expect(r.publications[0].heure).toMatch(/^\d{2}:\d{2}$/);
  });
  it("répond même si le passage des urgences ne finit jamais", async () => {
    ur.passerUrgences.mockImplementation(() => new Promise(() => {}));
    const r = await Promise.race([get().then((x) => x.status), new Promise((ok) => setTimeout(() => ok("bloqué"), 1000))]);
    expect(r).toBe(200);
  });
  it("une partie en erreur : les autres répondent", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    ca.cartesAccueil.mockRejectedValueOnce(new Error("boom"));
    const r = await get();
    err.mockRestore();
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.cartes).toEqual([]);
    expect(j.lignes).toEqual([{ cle: "profil" }]);
  });
});

describe("GET /api/accueil/actif", () => {
  it("dit seulement si l'interrupteur est actif, sans rien lire", async () => {
    expect(await (await fetch(`http://127.0.0.1:${port}/api/accueil/actif`)).json()).toEqual({ actif: true, aquarelle: false });
    drapeau.aquarelle = true;
    expect(await (await fetch(`http://127.0.0.1:${port}/api/accueil/actif`)).json()).toEqual({ actif: true, aquarelle: true });
    drapeau.actif = false; drapeau.aquarelle = false;
    expect(await (await fetch(`http://127.0.0.1:${port}/api/accueil/actif`)).json()).toEqual({ actif: false, aquarelle: false });
    expect(sm.getUserPreferences).not.toHaveBeenCalled();
    expect(ur.passerUrgences).not.toHaveBeenCalled();
  });
});
