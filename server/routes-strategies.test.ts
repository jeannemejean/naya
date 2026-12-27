// Routes des stratégies (spec 2026-12-27). Tout est mocké.
import express from "express";
import http from "node:http";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const drapeau = vi.hoisted(() => ({ actif: true }));
vi.mock("./services/fil/interrupteur", () => ({ strategiesActivesPour: () => drapeau.actif }));
const m = vi.hoisted(() => ({
  adopterPlans: vi.fn(async () => 0), tableauProjets: vi.fn(async () => ({ projets: [] })), vueStrategie: vi.fn(async (_u: string, id: number) => (id === 1 ? { statut: "aucune" } : null)),
}));
const p = vi.hoisted(() => ({
  apercuPause: vi.fn(async (_u: string, id: number) => (id === 1 ? { ok: true, taches: 4, campagnes: [], posts: 0 } : { ok: false, status: 404, message: "Projet introuvable." })),
  mettreEnPause: vi.fn(async () => ({ ok: true, taches: 4, campagnes: 1, echecs: [] })), reprendreProjet: vi.fn(async () => ({ ok: true, taches: 4, campagnes: 0, echecs: [] })),
}));
const pause = vi.hoisted(() => ({ oui: false }));
vi.mock("./services/strategie/garde", () => ({ horsPause: async (_u: string, _id: number, faire: () => unknown) => (pause.oui ? { ok: false, status: 409, code: "en_pause", message: "En pause." } : faire()) }));
const s = vi.hoisted(() => ({ replacer: vi.fn(async () => ({ ok: true })), retirer: vi.fn(async () => ({ ok: true })), passerALaSuite: vi.fn(async () => ({ ok: true })), donnerChiffre: vi.fn(async () => ({ ok: true })), completer: vi.fn(), ajouterIdee: vi.fn(), changerIdee: vi.fn() }));
vi.mock("./services/strategie/suivre", () => s);
const g = vi.hoisted(() => ({
  preparerConclusion: vi.fn(async () => ({ ok: true, verdict: "partie" })), conclure: vi.fn(async () => ({ ok: true, echecs: [] })), ouvrirSuite: vi.fn(async () => ({ ok: true, id: 7, brouillon: { but: "Signer", plan: null } })),
  modifier: vi.fn(async () => ({ ok: true, decalees: 2 })), apercuModification: vi.fn(async () => ({ ok: true, decalees: 2 })),
  poser: vi.fn(async () => ({ ok: true, taches: 5, placementReporte: false })), annuler: vi.fn(async () => ({ ok: true, geste: "pose" })),
  ouvrirBrouillon: vi.fn(async () => ({ ok: true, id: 7, brouillon: { but: "Signer", plan: { secret: 1 } } })), ecrireBrouillon: vi.fn(async () => ({ ok: true, id: 7, brouillon: { but: "Signer", plan: { secret: 1 } } })),
  faconsDuBrouillon: vi.fn(async () => ({ ok: true, id: 7, libres: 6, brouillon: { but: "Signer", plan: { secret: 1 } } })), planDuBrouillon: vi.fn(async () => ({ ok: true, apercu: { taches: 5 } })),
}));
vi.mock("./services/strategie/modifier", () => ({ modifier: g.modifier, apercuModification: g.apercuModification }));
vi.mock("./services/strategie/conclure", () => ({ preparerConclusion: g.preparerConclusion, conclure: g.conclure }));
vi.mock("./services/strategie/poser", () => ({ poser: g.poser }));
vi.mock("./services/strategie/annuler", () => ({ annuler: g.annuler }));
vi.mock("./services/strategie/brouillon", () => ({ ouvrirSuite: g.ouvrirSuite, ouvrirBrouillon: g.ouvrirBrouillon, ecrireBrouillon: g.ecrireBrouillon, faconsDuBrouillon: g.faconsDuBrouillon, planDuBrouillon: g.planDuBrouillon }));
vi.mock("./services/projets/pause", () => p);
vi.mock("./services/strategie/adopter", () => ({ adopterPlans: m.adopterPlans, joursOuvres: async () => () => true }));
vi.mock("./services/strategie/tableau", () => ({ tableauProjets: m.tableauProjets }));
vi.mock("./services/strategie/vue", () => ({ vueStrategie: m.vueStrategie }));

const { registerStrategiesRoutes } = await import("./routes-strategies");
const app = express();
app.use(express.json());
registerStrategiesRoutes(app);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
afterAll(() => { server.close(); });
const get = (chemin: string) => fetch(`http://127.0.0.1:${port}/api${chemin}`);

const poster = (chemin: string, corps: unknown = {}) => fetch(`http://127.0.0.1:${port}/api${chemin}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

beforeEach(() => { vi.clearAllMocks(); drapeau.actif = true; pause.oui = false; });

describe("routes des stratégies", () => {
  it("dit toujours si c'est allumé, sans rien lire", async () => {
    expect(await (await get("/strategies/actif")).json()).toEqual({ actif: true });
    drapeau.actif = false;
    const r = await get("/strategies/actif");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ actif: false });
  });
  it("éteint : 404, et aucune lecture", async () => {
    drapeau.actif = false;
    expect((await get("/strategies/tableau")).status).toBe(404);
    expect((await get("/projects/1/strategie")).status).toBe(404);
    expect(m.adopterPlans).not.toHaveBeenCalled();
    expect(m.tableauProjets).not.toHaveBeenCalled();
  });
  it("un plan existant est repris avant la lecture ; si la reprise échoue, la page s'ouvre quand même", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect((await get("/strategies/tableau")).status).toBe(200);
    expect(m.adopterPlans.mock.invocationCallOrder[0]).toBeLessThan(m.tableauProjets.mock.invocationCallOrder[0]);
    m.adopterPlans.mockRejectedValueOnce(new Error("panne"));
    expect((await get("/projects/1/strategie")).status).toBe(200);
  });
  it("mettre en pause : l'aperçu d'abord, puis le geste ; reprendre ne relance une campagne que si on le demande", async () => {
    expect(await (await get("/projects/1/pause/apercu")).json()).toMatchObject({ taches: 4, posts: 0 });
    expect(p.mettreEnPause).not.toHaveBeenCalled();
    expect(await (await poster("/projects/1/pause")).json()).toMatchObject({ taches: 4, campagnes: 1 });
    await poster("/projects/1/reprendre");
    expect(p.reprendreProjet).toHaveBeenLastCalledWith("user-1", 1, { campagnes: false }, expect.any(Date));
    await poster("/projects/1/reprendre", { campagnes: "oui" });
    expect(p.reprendreProjet).toHaveBeenLastCalledWith("user-1", 1, { campagnes: false }, expect.any(Date));
    await poster("/projects/1/reprendre", { campagnes: true });
    expect(p.reprendreProjet).toHaveBeenLastCalledWith("user-1", 1, { campagnes: true }, expect.any(Date));
  });
  it("pause : 404 pour un projet d'un autre compte, et rien quand c'est éteint", async () => {
    expect((await get("/projects/9/pause/apercu")).status).toBe(404);
    drapeau.actif = false;
    expect((await poster("/projects/1/pause")).status).toBe(404);
    expect(p.mettreEnPause).not.toHaveBeenCalled();
  });
  it("poser et annuler : au nom de la personne, avec le code du refus", async () => {
    expect(await (await poster("/strategies/7/poser")).json()).toMatchObject({ taches: 5 });
    expect(g.poser).toHaveBeenCalledWith("user-1", 7, expect.any(Date));
    g.annuler.mockResolvedValueOnce({ ok: false, status: 409, code: "entamee", message: "Une tâche est faite." } as any);
    const r = await poster("/strategies/7/annuler", { geste: "retrait" }); expect(g.annuler).toHaveBeenCalledWith("user-1", 7, "retrait", expect.any(Date));
    expect(r.status).toBe(409); expect(await r.json()).toMatchObject({ code: "entamee" });
    drapeau.actif = false; expect((await poster("/strategies/7/poser")).status).toBe(404); expect(g.poser).toHaveBeenCalledTimes(1);
  });
  it("passer à la suite : l'étape que la page montrait part avec le geste", async () => {
    await poster("/strategies/7/suite", { etape: 12 }); expect(s.passerALaSuite).toHaveBeenCalledWith("user-1", 7, 12, expect.any(Date));
  });
  it("projet en pause : aucun geste ne passe, sauf donner un chiffre", async () => {
    pause.oui = true;
    for (const [chemin, corps] of [["replacer"], ["retirer"], ["suite"], ["poser"], ["annuler"], ["modifier", { heures: 4 }], ["modifier/apercu", { heures: 4 }], ["conclure", { verdict: "partie" }]] as const) {
      const r = await poster(`/strategies/7/${chemin}`, corps); expect(r.status, chemin).toBe(409); expect(await r.json()).toMatchObject({ code: "en_pause" });
    }
    for (const f of [s.replacer, s.retirer, s.passerALaSuite, g.poser, g.annuler, g.modifier, g.conclure]) expect(f).not.toHaveBeenCalled();
    expect((await poster("/strategies/7/chiffre", { valeur: 3 })).status).toBe(200);
  });
  it("le brouillon : le plan reste au serveur ; un champ réservé ou un temps à virgule est refusé", async () => {
    const patch = (corps: unknown) => fetch(`http://127.0.0.1:${port}/api/strategies/7/brouillon`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
    expect((await (await poster("/projects/1/strategie/brouillon")).json()).brouillon).toEqual({ but: "Signer", plan: null });
    expect((await (await poster("/strategies/7/facons")).json())).toMatchObject({ libres: 6, brouillon: { plan: null } });
    expect((await patch({ but: "Signer", heures: 5 })).status).toBe(200);
    for (const corps of [{ facons: [] }, { plan: {} }, { heures: 4.5 }, { etape: 4 }, { echeance: "demain" }]) expect((await patch(corps)).status).toBe(400);
    expect(g.ecrireBrouillon).toHaveBeenCalledTimes(1);
  });
  it("modifier : l'aperçu n'applique rien ; une réponse mal formée est refusée", async () => {
    expect(await (await poster("/strategies/7/modifier/apercu", { echeance: "2027-03-31" })).json()).toMatchObject({ decalees: 2 });
    expect(g.modifier).not.toHaveBeenCalled();
    await poster("/strategies/7/modifier", { heures: 8, raison: "les fêtes" });
    expect(g.modifier).toHaveBeenCalledWith("user-1", 7, { heures: 8, raison: "les fêtes" }, expect.any(Date));
    for (const corps of [{ heures: 0 }, { heures: 4.5 }, { echeance: "demain" }, { statut: "conclue" }, { arret: { date: "2027-03-31" } }]) expect((await poster("/strategies/7/modifier", corps)).status).toBe(400);
    expect(g.modifier).toHaveBeenCalledTimes(1);
  });
  it("conclure : lire n'écrit rien ; un verdict inconnu est refusé ; sans réponse, les campagnes s'arrêtent", async () => {
    expect(await (await get("/strategies/7/conclusion")).json()).toMatchObject({ verdict: "partie" }); expect(g.conclure).not.toHaveBeenCalled();
    const corps = { verdict: "partie", lecon: "40 marques", taches: "retirer", campagnes: "laisser" };
    await poster("/strategies/7/conclure", corps); expect(g.conclure).toHaveBeenLastCalledWith("user-1", 7, corps, expect.any(Date));
    await poster("/strategies/7/conclure", { verdict: "partie" }); expect(g.conclure).toHaveBeenLastCalledWith("user-1", 7, { verdict: "partie", lecon: "", taches: "garder", campagnes: "pause" }, expect.any(Date));
    for (const c of [{}, { verdict: "bof" }, { ...corps, taches: "supprimer" }]) expect((await poster("/strategies/7/conclure", c)).status).toBe(400);
    expect(g.conclure).toHaveBeenCalledTimes(2);
  });
  it("la suite d'une stratégie : la même façon seulement si c'est demandé", async () => {
    await poster("/projects/1/strategie/suite", { de: 5, meme: true }); expect(g.ouvrirSuite).toHaveBeenLastCalledWith("user-1", 1, 5, true, expect.any(Date));
    await poster("/projects/1/strategie/suite", { de: 5 }); expect(g.ouvrirSuite).toHaveBeenLastCalledWith("user-1", 1, 5, false, expect.any(Date));
  });
  it("projet d'un autre compte, ou numéro illisible : 404", async () => {
    expect((await get("/projects/99/strategie")).status).toBe(404);
    expect((await get("/projects/abc/strategie")).status).toBe(404);
  });
});
