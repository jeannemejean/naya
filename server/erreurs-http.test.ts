// Erreurs (audit du 16 déc. 2026) : Express 4 ne rattrape pas une promesse rejetée, la requête
// restait sans réponse (écran qui charge sans fin). Et le message d'une erreur interne (SQL, adresse
// d'un service) ne part pas vers le navigateur.
import express from "express";
import http from "node:http";
import { describe, it, expect, afterEach, vi } from "vitest";
import { erreurFinale, rattraperErreursAsync } from "./erreurs-http";

let server: http.Server | null = null;
afterEach(() => { vi.restoreAllMocks(); server?.close(); server = null; });
async function demarrer(poser: (app: express.Express) => void) {
  const app = express();
  rattraperErreursAsync(app);
  app.use(express.json());
  poser(app);
  app.use(erreurFinale);
  server = app.listen(0);
  await new Promise((ok) => server!.once("listening", ok));
  return `http://127.0.0.1:${(server.address() as any).port}`;
}
const lire = (url: string, o: RequestInit = {}) => fetch(url, { signal: AbortSignal.timeout(2000), ...o });

describe("erreurs des routes", () => {
  it("une route async qui échoue répond 500 au lieu de rester muette, sans le détail interne", async () => {
    const journal = vi.spyOn(console, "error").mockImplementation(() => {});
    const url = await demarrer((app) => {
      app.get("/a", async () => { throw new Error('Failed query: select "secret" from "users"'); });
      app.get("/b", (_q, _r, next) => next(), async () => { throw new Error("boum"); });
      app.get(["/c", "/d"], [async () => { throw new Error("boum"); }] as any);
      app.use("/e", async () => { throw new Error("boum"); });
    });
    for (const c of ["/a", "/b", "/c", "/d", "/e"]) {
      const r = await lire(url + c);
      expect(r.status, c).toBe(500);
      expect(await r.json()).toEqual({ message: "Internal Server Error" });
    }
    expect(journal.mock.calls.flat().join(" ")).toContain("Failed query"); // le détail reste dans le journal
  });

  it("le reste ne change pas : réglages, routes synchrones, next, sous-routeurs, gestionnaires d'erreur", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const url = await demarrer((app) => {
      app.set("essai", 7);
      expect(app.get("essai")).toBe(7);
      const r = express.Router();
      r.get("/x", (_q, s) => s.json({ x: 1 }));
      app.use("/r", r);
      app.get("/n", async (_q, _s, next) => next(), (_q, s) => s.json({ n: 1 }));
      app.get("/k", () => { throw Object.assign(new Error("k"), { mien: true }); });
      app.use((e: any, _q: any, s: any, next: any) => (e.mien ? s.status(418).json({ mien: true }) : next(e)));
    });
    expect(await (await lire(`${url}/r/x`)).json()).toEqual({ x: 1 });
    expect(await (await lire(`${url}/n`)).json()).toEqual({ n: 1 });
    expect((await lire(`${url}/k`)).status).toBe(418);
  });

  it("adresse ou corps illisible : 400, noté sans alerte", async () => {
    const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const url = await demarrer((app) => {
      app.get("/:nom", (_q, s) => s.json({}));
      app.post("/p", (_q, s) => s.json({}));
    });
    expect((await lire(`${url}/%c0`)).status).toBe(400);
    expect((await lire(`${url}/p`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{" })).status).toBe(400);
    expect(erreur).not.toHaveBeenCalled();
  });

  it("réponse déjà partie : la connexion est coupée, pas de seconde réponse", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const url = await demarrer((app) => app.get("/flux", async (_q, s) => { s.write("debut"); throw new Error("boum"); }));
    await expect(lire(`${url}/flux`).then((r) => r.text())).rejects.toThrow();
  });
});
