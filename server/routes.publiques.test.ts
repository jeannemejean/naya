// Routes ouvertes sans compte (audit du 16 déc. 2026) : ce qu'elles reçoivent de n'importe qui ne
// s'exécute pas dans la page d'administration, et ce qu'elles gardent n'est lu que par la propriétaire.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({ userId: null as string | null, attente: [] as any[], ecrits: [] as any[] }));
vi.mock("./db", () => ({
  db: {
    select: () => ({ from: () => ({ where: async () => [], orderBy: async () => h.attente }) }),
    insert: () => ({ values: (v: any) => ({ onConflictDoNothing: () => ({ returning: async () => {
      if (h.ecrits.some((e) => e.email === v.email)) return [];
      h.ecrits.push(v); return [{ id: h.ecrits.length }];
    } }) }) }),
  },
  pool: { query: vi.fn(), on: vi.fn() },
}));
vi.mock("./auth", () => ({
  setupAuth: vi.fn(async () => {}),
  isAuthenticated: (req: any, res: any, next: any) => {
    if (!h.userId) return res.status(401).json({ message: "Unauthorized" });
    req.userId = h.userId; next();
  },
  hashPassword: vi.fn(), verifyPassword: vi.fn(), generateUserId: vi.fn(), generateJWT: vi.fn(),
}));
vi.mock("./storage", () => ({
  storage: { getUser: vi.fn(async (id: string) => ({ id, role: id === "jeanne" ? "owner" : "member" })), getSubscription: vi.fn() },
}));
const bienvenue = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("./services/bienvenue-liste", () => ({ envoyerBienvenue: bienvenue }));
const { registerRoutes } = await import("./routes");

describe("routes publiques", () => {
  let server: http.Server;
  let base: string;
  beforeEach(async () => {
    h.userId = null; h.attente = []; h.ecrits = []; bienvenue.mockClear();
    vi.stubEnv("ADMIN_SECRET", "secret-de-test");
    const app = express();
    app.use(express.json());
    server = await registerRoutes(app);
    await new Promise<void>((ok) => server.listen(0, ok));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterEach(() => { vi.unstubAllEnvs(); return new Promise<void>((ok) => server.close(() => ok())); });

  it("erreurs de l'app mobile : déposer sans compte, lire réservé à la propriétaire", async () => {
    const depot = await fetch(`${base}/api/mobile-crash`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message: "TypeError", stack: "x".repeat(50_000) }),
    });
    expect(depot.status).toBe(200);
    expect((await fetch(`${base}/api/mobile-crash`)).status).toBe(401);
    h.userId = "cliente";
    expect((await fetch(`${base}/api/mobile-crash`)).status).toBe(403);
    h.userId = "jeanne";
    const lu = await (await fetch(`${base}/api/mobile-crash`)).json();
    expect(lu[0].message).toBe("TypeError");
    expect(JSON.stringify(lu[0]).length).toBeLessThan(10_000); // gardé en mémoire : borné
  });

  it("liste d'attente : une adresse piégée s'affiche en texte, jamais en code", async () => {
    h.attente = [{ id: 1, email: "<img src=x onerror=alert(1)>@x.fr", language: "<b>", source: "landing", createdAt: null }];
    const r = await fetch(`${base}/admin/waitlist`, { headers: { "x-admin-secret": "secret-de-test" } });
    const page = await r.text();
    expect(r.status).toBe(200);
    expect(page).not.toContain("<img");
    expect(page).not.toContain("<b>");
    expect(page).toContain("&lt;img");
  });
  it("liste d'attente : mauvais secret, secret vide ou répété → 401", async () => {
    for (const q of ["", "?secret=faux", "?secret=", "?secret=secret-de-test&secret=x"]) {
      expect((await fetch(`${base}/admin/waitlist${q}`)).status).toBe(401);
    }
    expect((await fetch(`${base}/admin/waitlist?secret=secret-de-test`)).status).toBe(200);
  });

  const inscrire = (corps: unknown) => fetch(`${base}/api/waitlist`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
  });

  it("liste d'attente : l'adresse est gardée, ce que la personne construit se lit dans la page d'administration", async () => {
    expect((await inscrire({ email: " Lea@Studio.fr ", description: " un studio ", language: "fr" })).status).toBe(200);
    expect(h.ecrits).toEqual([{ email: "lea@studio.fr", description: "un studio", language: "fr", source: "landing" }]);
    h.attente = [{ email: "lea@studio.fr", description: "un <b>studio</b>", language: "fr", source: "landing", createdAt: null }];
    const page = await (await fetch(`${base}/admin/waitlist`, { headers: { "x-admin-secret": "secret-de-test" } })).text();
    expect(page).toContain("un &lt;b&gt;studio");
  });

  it("liste d'attente : la provenance du lien est gardée et comptée, un code inventé ne s'écrit pas", async () => {
    await inscrire({ email: "a@x.fr", de: "instagram" });
    await inscrire({ email: "b@x.fr", de: "<script>" });
    await inscrire({ email: "c@x.fr", de: "constructor" });
    expect(h.ecrits.map((e) => e.source)).toEqual(["instagram", "landing", "landing"]);
    h.attente = h.ecrits.map((e) => ({ ...e, createdAt: null }));
    const page = await (await fetch(`${base}/admin/waitlist`, { headers: { "x-admin-secret": "secret-de-test" } })).text();
    expect(page).toContain("Sans lien suivi : 2 · Instagram : 1");
  });

  it("liste d'attente : un seul mail de bienvenue par personne, aucun pour une adresse refusée", async () => {
    await inscrire({ email: "a@x.fr", language: "en", description: "un studio" });
    await inscrire({ email: "a@x.fr" });
    await inscrire({ email: "@" });
    expect(bienvenue.mock.calls).toEqual([[{ id: 1, email: "a@x.fr", langue: "en", aDecrit: true }]]);
  });

  it("liste d'attente : deux envois de la même adresse en même temps, une seule inscription et aucune erreur", async () => {
    const corps = await Promise.all([1, 2].map(async () => (await inscrire({ email: "a@x.fr" })).json()));
    expect(corps).toContainEqual({ success: true });
    expect(corps).toContainEqual({ error: "already_registered" });
    expect(h.ecrits).toHaveLength(1);
  });

  it("liste d'attente : adresse ou texte aberrants refusés, sans rien écrire", async () => {
    for (const corps of [{ email: "@" }, { email: "a b@x.fr" }, { email: `${"a".repeat(300)}@x.fr` }, { email: 3 }, { email: "a@x.fr", description: { a: 1 } }]) {
      expect((await inscrire(corps)).status).toBe(400);
    }
    expect(h.ecrits).toEqual([]);
    await inscrire({ email: "a@x.fr", description: "x".repeat(9000) });
    expect(h.ecrits[0].description).toHaveLength(1000);
  });

  it("liste d'attente : soixante envois par heure et par adresse réseau, puis 429", async () => {
    for (let i = 0; i < 60; i++) expect((await inscrire({ email: `a${i}@x.fr` })).status).toBe(200);
    expect((await inscrire({ email: "trop@x.fr" })).status).toBe(429);
    expect(h.ecrits).toHaveLength(60);
  });
});
