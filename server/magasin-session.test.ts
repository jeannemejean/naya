import { describe, it, expect, vi } from "vitest";
import session from "express-session";
import express from "express";
import http from "node:http";
import { espacerProlongations, ECART_PROLONGATION_MS } from "./magasin-session";

/** Magasin en mémoire qui compte ses écritures, comme le ferait Postgres. */
class MagasinCompteur extends session.Store {
  lignes = new Map<string, string>();
  prolongations = 0;
  get(sid: string, fn: any) { const l = this.lignes.get(sid); fn(null, l ? JSON.parse(l) : null); }
  set(sid: string, s: any, fn?: any) { this.lignes.set(sid, JSON.stringify(s)); fn?.(); }
  destroy(sid: string, fn?: any) { this.lignes.delete(sid); fn?.(); }
  touch(_sid: string, _s: any, fn?: any) { this.prolongations++; fn?.(); }
}

describe("espacerProlongations", () => {
  it("une rafale de requêtes ne prolonge la session qu'une fois en base", () => {
    const m = new MagasinCompteur();
    let t = 1_000_000;
    const eco = espacerProlongations(m, () => t);
    const fin = vi.fn();
    for (let i = 0; i < 40; i++) { eco.touch!("a", {} as any, fin); t += 100; }
    expect(m.prolongations).toBe(1);
    expect(fin).toHaveBeenCalledTimes(40); // chaque réponse est bien libérée
  });

  it("au bout d'une heure, la session est de nouveau prolongée ; chaque session compte pour elle", () => {
    const m = new MagasinCompteur();
    let t = 0;
    const eco = espacerProlongations(m, () => t);
    eco.touch!("a", {} as any, () => {});
    eco.touch!("b", {} as any, () => {});
    t += ECART_PROLONGATION_MS;
    eco.touch!("a", {} as any, () => {});
    expect(m.prolongations).toBe(3);
  });

  it("une prolongation en échec est retentée à la requête suivante", () => {
    const m = new MagasinCompteur();
    const reelle = m.touch.bind(m);
    let panne = true;
    m.touch = (sid: string, s: any, fn: any) => (panne ? fn(new Error("base")) : reelle(sid, s, fn));
    const eco = espacerProlongations(m, () => 5);
    eco.touch!("a", {} as any, () => {});
    panne = false;
    eco.touch!("a", {} as any, () => {});
    expect(m.prolongations).toBe(1);
  });

  it("avec express-session : le cookie est renvoyé à chaque réponse, une seule écriture en base", async () => {
    const m = new MagasinCompteur();
    const app = express();
    app.use(session({ secret: "test", resave: false, saveUninitialized: false, rolling: true, store: espacerProlongations(m), cookie: { maxAge: 60_000 } }));
    app.get("/entrer", (req: any, res) => { req.session.userId = "u"; res.json({}); });
    app.get("/moi", (req: any, res) => res.json({ id: req.session.userId ?? null }));
    const s = http.createServer(app); await new Promise<void>((ok) => s.listen(0, ok));
    const url = `http://127.0.0.1:${(s.address() as any).port}`;
    try {
      const cookie = (await fetch(`${url}/entrer`)).headers.get("set-cookie")!.split(";")[0];
      for (let i = 0; i < 5; i++) {
        const r = await fetch(`${url}/moi`, { headers: { cookie } });
        expect(await r.json()).toEqual({ id: "u" });
        expect(r.headers.get("set-cookie")).toContain("Expires="); // la connexion se prolonge côté navigateur
      }
      expect(m.prolongations).toBeLessThanOrEqual(1);
    } finally { s.close(); }
  });
});
