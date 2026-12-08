import express from "express";
import { describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (_req: any, _res: any, next: any) => next() }));
vi.mock("./db", () => ({ db: {} }));
import { registerEngagementRoutes } from "./routes-engagement";

function app(userId: string, env: string | undefined) {
  process.env.ENGAGEMENT_USERS = env ?? "";
  const a = express();
  a.use(express.json());
  a.use((req: any, _res, next) => { req.userId = userId; next(); });
  const deps: any = {
    enAttente: async () => [], leads: async () => new Map(), messages: async () => [], campagnes: async () => [],
    extraits: async () => new Map(), majPersonne: vi.fn(), deplacer: vi.fn(), accepterARevoir: vi.fn(), valider: vi.fn(),
    archiverLead: vi.fn(), cocherRevue: vi.fn(async () => {}),
  };
  registerEngagementRoutes(a, deps, (_req: any, _res: any, next: any) => next());
  return a;
}

async function appel(a: express.Express, method: "get" | "post", path: string, body?: unknown) {
  const srv = a.listen(0);
  const port = (srv.address() as any).port;
  try {
    const r = await fetch(`http://127.0.0.1:${port}${path}`, { method: method.toUpperCase(), headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    return { status: r.status, json: await r.json() };
  } finally { srv.close(); }
}

describe("routes de la revue", () => {
  it("flag éteint : 404", async () => {
    expect((await appel(app("u", ""), "get", "/api/engagement/revue")).status).toBe(404);
    expect((await appel(app("u", "autre"), "post", "/api/engagement/revue/valider", { retenus: [] })).status).toBe(404);
  });
  it("flag allumé : la revue répond", async () => {
    const r = await appel(app("u", "u"), "get", "/api/engagement/revue");
    expect(r).toEqual({ status: 200, json: { personnes: [], campagnes: [] } });
  });
  it("corps sans liste : 400", async () => {
    expect((await appel(app("u", "u"), "post", "/api/engagement/revue/valider", {})).status).toBe(400);
  });
});
