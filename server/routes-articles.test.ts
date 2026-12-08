import express from "express";
import { describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (_req: any, _res: any, next: any) => next() }));
vi.mock("./db", () => ({ db: {} }));
import { registerArticlesRoutes } from "./routes-articles";

const ligne = { id: 7, userId: "u", title: "Titre A", body: "Corps", consigne: "Sous-titre\n\nAutre titre : Titre B\n\nÀ revoir : triade — « x »", platform: "substack", postFormat: "article", publishedAt: null };

function app(userId: string, env: string) {
  process.env.ARTICLES_USERS = env;
  const a = express();
  a.use((req: any, _res, next) => { req.userId = userId; next(); });
  registerArticlesRoutes(a, { lire: async (uid: string, id: number) => (uid === ligne.userId && id === ligne.id ? ligne : undefined) } as any, (_q: any, _r: any, n: any) => n());
  return a;
}
async function get(a: express.Express, path: string) {
  const srv = a.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${(srv.address() as any).port}${path}`);
    return { status: r.status, json: await r.json() };
  } finally { srv.close(); }
}

describe("GET /api/articles/:id", () => {
  it("flag éteint : 404", async () => {
    expect((await get(app("u", ""), "/api/articles/7")).status).toBe(404);
  });
  it("article d'une autre utilisatrice : 404", async () => {
    expect((await get(app("v", "v"), "/api/articles/7")).status).toBe(404);
  });
  it("l'article, ses deux titres, son sous-titre et les passages à revoir", async () => {
    const r = await get(app("u", "u"), "/api/articles/7");
    expect(r).toEqual({ status: 200, json: { id: 7, titre: "Titre A", autreTitre: "Titre B", sousTitre: "Sous-titre", corps: "Corps", aRevoir: ["triade — « x »"], publie: false } });
  });
});
