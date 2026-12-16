// Routes ouvertes sans compte (audit du 16 déc. 2026) : ce qu'elles reçoivent de n'importe qui ne
// s'exécute pas dans la page d'administration, et ce qu'elles gardent n'est lu que par la propriétaire.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({ userId: null as string | null, attente: [] as any[] }));
vi.mock("./db", () => ({
  db: { select: () => ({ from: () => ({ where: async () => [], orderBy: async () => h.attente }) }) },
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
const { registerRoutes } = await import("./routes");

describe("routes publiques", () => {
  let server: http.Server;
  let base: string;
  beforeEach(async () => {
    h.userId = null; h.attente = [];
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
});
