// Les routes des suites : ouvertes aux seules utilisatrices du fil, corps vérifié, rien d'envoyé.
import express from "express";
import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
let actif = true;
vi.mock("./services/fil/interrupteur", () => ({ filActifPour: () => actif }));
const { registerSuitesRoutes } = await import("./routes-suites");

const s = {
  suites: vi.fn(async () => [{ leadId: 1 }]), prospect: vi.fn(async () => ({ accueil: null, suite: null, tache: null })),
  valider: vi.fn(async () => ({ faites: [], refus: [] })), brouillon: vi.fn(async (): Promise<any> => ({ ok: true, brouillon: { sujet: null, texte: "x" } })),
  envoyee: vi.fn(async (): Promise<any> => ({ ok: true })),
};
let server: http.Server; let base = "";
beforeAll(async () => {
  const app = express(); app.use(express.json());
  registerSuitesRoutes(app, s as any);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as any).port}`;
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
beforeEach(() => { vi.clearAllMocks(); actif = true; });
const get = (p: string) => fetch(base + p);
const post = (p: string, corps?: unknown) => fetch(base + p, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps ?? {}) });

describe("routes des suites", () => {
  it("hors du fil : 404 partout, aucun service appelé", async () => {
    actif = false;
    const r = await Promise.all([get("/api/suites?campagneId=5"), get("/api/suites/leads/7"), post("/api/suites/valider", { suites: [{ leadId: 1, type: "clore" }] }), post("/api/suites/taches/5/brouillon"), post("/api/suites/taches/5/envoyee", { texte: "a" })]);
    expect(r.map((x) => x.status)).toEqual([404, 404, 404, 404, 404]);
    for (const f of Object.values(s)) expect(f).not.toHaveBeenCalled();
  });
  it("les suites d'une campagne, et ce qu'une fiche a à montrer", async () => {
    expect(await (await get("/api/suites?campagneId=5")).json()).toEqual({ suites: [{ leadId: 1 }] });
    expect(s.suites).toHaveBeenCalledWith("user-1", 5);
    expect((await get("/api/suites")).status).toBe(400);
    expect((await get("/api/suites/leads/7")).status).toBe(200);
    expect(s.prospect).toHaveBeenCalledWith("user-1", 7);
    expect((await get("/api/suites/leads/abc")).status).toBe(400);
  });
  it("valider : transmet les demandes propres", async () => {
    expect((await post("/api/suites/valider", { suites: [{ leadId: 1, type: "reposer", date: "2027-03-16", autre: 1 }, { leadId: 2, type: "clore" }] })).status).toBe(200);
    expect(s.valider).toHaveBeenCalledWith("user-1", [{ leadId: 1, type: "reposer", date: "2027-03-16" }, { leadId: 2, type: "clore" }]);
  });
  it.each([{}, { suites: [] }, { suites: [{ leadId: "1", type: "clore" }] }, { suites: [{ leadId: 1, type: "supprimer" }] }, { suites: [{ leadId: 1, type: "reposer", date: 3 }] }, { suites: Array(501).fill({ leadId: 1, type: "clore" }) }])("demande invalide : 400", async (corps) => {
    expect((await post("/api/suites/valider", corps)).status).toBe(400);
    expect(s.valider).not.toHaveBeenCalled();
  });
  it("le message du jour, ou la raison de son absence", async () => {
    expect(await (await post("/api/suites/taches/5/brouillon")).json()).toEqual({ sujet: null, texte: "x" });
    s.brouillon.mockResolvedValueOnce({ ok: false, raison: "trop_tot" });
    const r = await post("/api/suites/taches/5/brouillon");
    expect([r.status, (await r.json()).message]).toEqual([409, "trop_tot"]);
    s.brouillon.mockResolvedValueOnce({ ok: false, raison: "introuvable" });
    expect((await post("/api/suites/taches/5/brouillon")).status).toBe(404);
    s.brouillon.mockResolvedValueOnce({ ok: false, raison: "echec" });
    expect((await post("/api/suites/taches/5/brouillon")).status).toBe(502);
  });
  it("« Je l'ai envoyé » : le texte tel qu'elle l'a envoyé", async () => {
    expect((await post("/api/suites/taches/5/envoyee", { texte: "Bonjour", sujet: "Vos réseaux" })).status).toBe(200);
    expect(s.envoyee).toHaveBeenCalledWith("user-1", 5, { texte: "Bonjour", sujet: "Vos réseaux" });
    expect((await post("/api/suites/taches/5/envoyee", { texte: 3 })).status).toBe(400);
  });
  it("une panne ne laisse rien fuiter", async () => {
    const bruit = vi.spyOn(console, "error").mockImplementation(() => {});
    s.prospect.mockRejectedValueOnce(new Error("select * from leads params: secret"));
    const r = await get("/api/suites/leads/7");
    expect([r.status, (await r.json()).message]).toEqual([500, "suites_indisponibles"]);
    expect(bruit.mock.calls.flat().join(" ")).not.toContain("secret");
    bruit.mockRestore();
  });
});
