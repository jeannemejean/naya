// POST /api/equipe/objectif-change : ce que la route accepte, et ce qu'elle répond.
import express from "express";
import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("./storage", () => ({ storage: {} }));
vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "moi"; next(); } }));
const s = vi.hoisted(() => ({ changerObjectif: vi.fn(), endormir: vi.fn() }));
vi.mock("./services/equipe/objectif-change", async (orig) => ({ ...(await orig<any>()), changerObjectif: s.changerObjectif }));
vi.mock("./services/equipe/resultats-deps", () => ({ depsResultats: {}, endormir: s.endormir, relaisDe: vi.fn() }));

const { registerEquipeRoutes } = await import("./routes-equipe");
let server: http.Server, port: number;
beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerEquipeRoutes(app);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((ok) => server.once("listening", ok));
  port = (server.address() as any).port;
});
afterAll(() => new Promise<void>((ok) => server.close(() => ok())));
beforeEach(() => { vi.clearAllMocks(); s.changerObjectif.mockResolvedValue({ ok: true, titre: "Nouveau" }); s.endormir.mockResolvedValue(undefined); });
const envoyer = async (corps: unknown) => {
  const r = await fetch(`http://127.0.0.1:${port}/api/equipe/objectif-change`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
  return { statut: r.status, corps: await r.json() as any };
};
const BON = { projetId: 16, objectifId: 8, titre: "Nouveau", echeance: "2027-06-30" };

describe("l'objectif a changé", () => {
  it("change l'objectif de la personne connectée, et n'enchaîne pas sur une autre question le même jour", async () => {
    expect(await envoyer({ ...BON, userId: "autre" })).toEqual({ statut: 200, corps: { ok: true, titre: "Nouveau" } });
    expect(s.changerObjectif).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ userId: "moi", projetId: 16, objectifId: 8, titre: "Nouveau", echeance: "2027-06-30" }));
    expect(s.endormir).toHaveBeenCalledWith("moi", expect.any(String), { "question:jour": expect.any(String) });
  });
  it("sans date : accepté", async () => {
    expect((await envoyer({ ...BON, echeance: null })).statut).toBe(200);
    expect(s.changerObjectif).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ echeance: null }));
  });
  it("texte vide ou objectif absent : 400, rien n'est tenté", async () => {
    for (const c of [{ ...BON, titre: "  " }, { ...BON, objectifId: null }, {}]) expect((await envoyer(c)).statut).toBe(400);
    expect(s.changerObjectif).not.toHaveBeenCalled();
  });
  it("chaque refus a son code, et la question reste", async () => {
    for (const [erreur, statut] of [["objectif_introuvable", 404], ["projet_introuvable", 404], ["strategie_en_cours", 409], ["objectif_termine", 409], ["date_passee", 400], ["rien_de_change", 400]] as const) {
      s.changerObjectif.mockResolvedValue({ erreur });
      expect(await envoyer(BON)).toEqual({ statut, corps: { message: erreur } });
    }
    expect(s.endormir).not.toHaveBeenCalled();
  });
  it("la mise en sommeil qui échoue ne fait pas croire que le changement a échoué", async () => {
    s.endormir.mockRejectedValue(new Error("x"));
    expect((await envoyer(BON)).statut).toBe(200);
  });
});
