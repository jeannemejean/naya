// Connexion et session (audit du 16 déc. 2026) : vraie session express, stockée en mémoire.
import express from "express";
import http from "node:http";
import bcrypt from "bcryptjs";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({ magasins: [] as any[], comptes: {} as Record<string, any>, calendrier: vi.fn(async () => {}) }));
vi.mock("./db", () => ({
  db: { select: () => ({ from: () => ({ where: async () => [] }) }) },
  pool: { query: vi.fn(), on: vi.fn() },
}));
vi.mock("connect-pg-simple", () => ({
  default: (session: any) => class extends session.MemoryStore { constructor() { super(); h.magasins.push(this); } },
}));
vi.mock("./services/google-calendar", async (orig) => ({ ...(await orig<any>()), exchangeCodeForTokens: h.calendrier }));
vi.mock("./storage", () => ({
  storage: {
    getUser: vi.fn(async (id: string) => Object.values(h.comptes).find((c: any) => c.id === id)),
    getUserByEmail: vi.fn(async (e: string) => h.comptes[e]),
    getSubscription: vi.fn(async () => null),
    getUserPreferences: vi.fn(async () => undefined),
    upsertUser: vi.fn(async (u: any) => { h.comptes[u.email] = { role: "owner", ...u }; }),
  },
}));
const { registerRoutes } = await import("./routes");
const { storage } = await import("./storage");
const { secretDeSession } = await import("./auth");

describe("connexion", () => {
  let server: http.Server;
  let base: string;
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.stubEnv("JWT_SECRET", "jwt-de-test");
    const hashedPassword = bcrypt.hashSync("bon-mot-de-passe", 4);
    h.magasins = [];
    h.comptes = {
      "a@x.fr": { id: "A", email: "a@x.fr", hashedPassword, role: "owner" },
      "b@x.fr": { id: "B", email: "b@x.fr", hashedPassword, role: "owner" },
    };
    const app = express();
    app.use(express.json());
    server = await registerRoutes(app);
    await new Promise<void>((ok) => server.listen(0, ok));
    base = `http://127.0.0.1:${(server.address() as any).port}`;
  });
  afterEach(() => { vi.unstubAllEnvs(); return new Promise<void>((ok) => server.close(() => ok())); });

  const connecter = async (email: unknown, motDePasse: unknown = "bon-mot-de-passe", cookie?: string) => {
    const r = await fetch(`${base}/api/auth/login`, {
      method: "POST", headers: { "Content-Type": "application/json", ...(cookie ? { cookie } : {}) },
      body: JSON.stringify({ email, password: motDePasse }),
    });
    const brut = r.headers.get("set-cookie") ?? "";
    return { r, corps: await r.json(), brut, cookie: brut.match(/connect\.sid=[^;]+/)?.[0] };
  };
  const moi = async (entetes: Record<string, string>) => {
    const r = await fetch(`${base}/api/auth/user`, { headers: entetes });
    return { statut: r.status, corps: await r.json() };
  };

  it("se connecter sous un autre compte ouvre une NOUVELLE session, l'ancienne ne vaut plus rien", async () => {
    const a = await connecter("a@x.fr");
    expect((await moi({ cookie: a.cookie! })).corps.id).toBe("A");
    const b = await connecter("b@x.fr", undefined, a.cookie);
    expect(b.cookie).toBeTruthy();
    expect(b.cookie).not.toBe(a.cookie);
    expect((await moi({ cookie: b.cookie! })).corps.id).toBe("B");
    expect((await moi({ cookie: a.cookie! })).statut).toBe(401);
  });

  it("la session ne garde ni le mot de passe chiffré ni la fiche du compte (anciennes sessions nettoyées)", async () => {
    const a = await connecter("a@x.fr");
    await moi({ cookie: a.cookie! });
    const magasin = h.magasins[0];
    const [sid] = Object.keys(magasin.sessions);
    expect(magasin.sessions[sid]).not.toContain("hashedPassword");
    expect(magasin.sessions[sid]).not.toContain("cachedUser");
    // Une session d'avant la correction.
    magasin.sessions[sid] = JSON.stringify({ ...JSON.parse(magasin.sessions[sid]), cachedUser: h.comptes["a@x.fr"] });
    expect((await moi({ cookie: a.cookie! })).corps.id).toBe("A");
    expect(magasin.sessions[sid]).not.toContain("hashedPassword");
  });

  it("compte supprimé : la session encore ouverte est refusée ; base en panne : pas de déconnexion", async () => {
    const a = await connecter("a@x.fr");
    vi.mocked(storage.getUser).mockRejectedValueOnce(new Error("base en panne"));
    expect((await moi({ cookie: a.cookie! })).statut).toBe(503); // ni déconnectée, ni laissée entrer sans vérification
    expect((await moi({ cookie: a.cookie! })).statut).toBe(200);
    delete h.comptes["a@x.fr"];
    expect((await moi({ cookie: a.cookie! })).statut).toBe(401);
  });

  it("le cookie de session est SameSite=Lax et HttpOnly", async () => {
    const { brut } = await connecter("a@x.fr");
    expect(brut).toMatch(/SameSite=Lax/i);
    expect(brut).toMatch(/HttpOnly/i);
  });

  it("le jeton mobile marche toujours, avec ou sans cookie", async () => {
    const { corps, cookie } = await connecter("a@x.fr");
    expect((await moi({ authorization: `Bearer ${corps.token}` })).corps.id).toBe("A");
    expect((await moi({ authorization: `Bearer ${corps.token}`, cookie: cookie! })).corps.id).toBe("A");
    expect(corps).not.toHaveProperty("hashedPassword");
  });

  it("dix essais en un quart d'heure pour une adresse, puis 429 ; une autre adresse n'est pas bloquée", async () => {
    for (let i = 0; i < 10; i++) expect((await connecter("a@x.fr", "faux")).r.status).toBe(401);
    const bloque = await connecter("A@X.fr ", "bon-mot-de-passe");
    expect(bloque.r.status).toBe(429);
    expect(bloque.corps.error).toBe("too_many_attempts");
    expect((await connecter("b@x.fr")).r.status).toBe(200);
  });

  it("corps illisible → 400, jamais 500", async () => {
    expect((await connecter({ $ne: 1 }, "x")).r.status).toBe(400);
    expect((await connecter("a@x.fr", 12)).r.status).toBe(400);
  });

  it("comptes fermés : aucune inscription, rien n'est écrit, aucune session", async () => {
    const r = await fetch(`${base}/api/auth/register`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "c@x.fr", password: "un-mot-de-passe" }),
    });
    expect(r.status).toBe(403);
    expect((await r.json()).error).toBe("registration_closed");
    expect(r.headers.get("set-cookie")).toBeNull();
    expect(storage.upsertUser).not.toHaveBeenCalled();
  });

  it("comptes fermés : un autre compte que celui de la propriétaire est refusé comme un mauvais mot de passe", async () => {
    for (const role of ["user", "comped"]) {
      h.comptes["b@x.fr"].role = role;
      const b = await connecter("b@x.fr");
      expect(b.r.status).toBe(401);
      expect(b.corps).toEqual((await connecter("b@x.fr", "faux")).corps);
      expect(b.cookie).toBeUndefined();
      expect(b.corps).not.toHaveProperty("token");
    }
    expect((await connecter("a@x.fr")).r.status).toBe(200);
  });

  it("comptes fermés : une session ou un jeton déjà ouverts d'un autre compte ne valent plus rien", async () => {
    const b = await connecter("b@x.fr");
    h.comptes["b@x.fr"].role = "user";
    expect((await moi({ cookie: b.cookie! })).statut).toBe(401);
    const jeton = await moi({ authorization: `Bearer ${b.corps.token}` });
    expect(jeton.statut).toBe(401);
    const taches = await fetch(`${base}/api/tasks`, { headers: { cookie: b.cookie! } });
    expect(taches.status).toBe(401);
  });

  it("comptes rouverts (COMPTES_OUVERTS) : compte créé et connecté, sans mot de passe chiffré dans la réponse", async () => {
    vi.stubEnv("COMPTES_OUVERTS", "true");
    const r = await fetch(`${base}/api/auth/register`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: "c@x.fr", password: "un-mot-de-passe" }),
    });
    const corps = await r.json();
    expect(r.status).toBe(200);
    expect(corps).not.toHaveProperty("hashedPassword");
    const cookie = r.headers.get("set-cookie")!.match(/connect\.sid=[^;]+/)![0];
    expect((await moi({ cookie })).corps.email).toBe("c@x.fr");
  });

  it("Google Agenda : un retour sans l'état émis pour cette session est refusé", async () => {
    vi.stubEnv("GOOGLE_CLIENT_ID", "id"); vi.stubEnv("GOOGLE_CLIENT_SECRET", "s");
    const { cookie } = await connecter("a@x.fr");
    const retour = (q: string) => fetch(`${base}/api/calendar/oauth/callback?${q}`, { headers: { cookie: cookie! }, redirect: "manual" });
    expect((await retour("code=piege")).headers.get("location")).toContain("calendar=error");
    const { url } = await (await fetch(`${base}/api/calendar/oauth/url`, { headers: { cookie: cookie! } })).json();
    const etat = new URL(url).searchParams.get("state")!;
    expect(etat.length).toBeGreaterThanOrEqual(32);
    expect((await retour("code=piege&state=faux")).headers.get("location")).toContain("calendar=error");
    expect(h.calendrier).not.toHaveBeenCalled();
    const { url: url2 } = await (await fetch(`${base}/api/calendar/oauth/url`, { headers: { cookie: cookie! } })).json();
    const bon = await retour(`code=ok&state=${new URL(url2).searchParams.get("state")}`);
    expect(bon.headers.get("location")).toContain("calendar=connected");
    expect(h.calendrier).toHaveBeenCalledWith("A", "ok");
  });
});

describe("secretDeSession", () => {
  it("le secret défini ; en production sans lui, jamais la valeur publique du code", () => {
    const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(secretDeSession({ SESSION_SECRET: "s", NODE_ENV: "production" })).toBe("s");
    const derive = secretDeSession({ NODE_ENV: "production", JWT_SECRET: "j" });
    expect(derive).not.toMatch(/naya-default/);
    expect(derive).toBe(secretDeSession({ NODE_ENV: "production", JWT_SECRET: "j" })); // stable d'un déploiement à l'autre
    expect(secretDeSession({ NODE_ENV: "production" })).not.toMatch(/naya-default/);
    expect(erreur).toHaveBeenCalled();
    expect(secretDeSession({ NODE_ENV: "development" })).toMatch(/naya-default/);
    erreur.mockRestore();
  });
});
