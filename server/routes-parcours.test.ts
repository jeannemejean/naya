import express from "express";
import http from "node:http";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const fil = vi.hoisted(() => ({ actif: true }));
vi.mock("./services/fil/interrupteur", () => ({ filActifPour: () => fil.actif }));
const { registerParcoursRoutes } = await import("./routes-parcours");

const charger = vi.fn(async (_u: string, d: any) => ({ actif: true, ...d }) as any);
const app = express();
registerParcoursRoutes(app, charger);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const base = `http://127.0.0.1:${(server.address() as any).port}/api/parcours`;
afterAll(() => { server.close(); });
beforeEach(() => { vi.clearAllMocks(); fil.actif = true; });

describe("GET /api/parcours", () => {
  it("la période, le projet et la campagne demandés ; au = 7 jours par défaut", async () => {
    expect(await (await fetch(`${base}?du=2026-12-14&projet=7&campagne=3`)).json()).toEqual({ actif: true, du: "2026-12-14", au: "2026-12-20", projectId: 7, campagneId: 3 });
    expect(charger.mock.calls[0][0]).toBe("user-1");
  });
  it("hors du fil : inactif, sans lecture", async () => {
    fil.actif = false;
    expect(await (await fetch(base)).json()).toEqual({ actif: false });
    expect(charger).not.toHaveBeenCalled();
  });
  it("400 sur une date, une période ou un identifiant impossibles", async () => {
    for (const q of ["du=demain", "du=2026-13-45", "du=2026-12-14&au=2026-12-01", "du=2026-01-01&au=2026-12-31", "projet=abc", "campagne=-1"]) {
      expect((await fetch(`${base}?${q}`)).status, q).toBe(400);
    }
    expect(charger).not.toHaveBeenCalled();
  });
  it("500 lisible si la lecture échoue", async () => {
    charger.mockRejectedValueOnce(new Error("base"));
    const r = await fetch(base);
    expect([r.status, await r.json()]).toEqual([500, { message: "parcours_indisponible" }]);
  });
});
