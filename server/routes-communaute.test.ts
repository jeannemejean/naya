import express from "express";
import http from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./auth", () => ({ isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); } }));
const { registerCommunauteRoutes } = await import("./routes-communaute");

const message = (o: any = {}) => ({
  id: 9, userId: "user-1", projectId: 15, socialAccountId: 6, type: "commentaire", externalId: "c9", auteurHandle: "lea", auteurId: "u9",
  texte: "c'est combien ?", recuLe: new Date("2026-12-07T09:00:00Z"), statut: "a_toi", brouillon: "Je t'envoie ça en privé !", contentId: null, leadId: null, ...o,
});
const fiche = (o: any = {}) => ({ id: 1, name: "Léa", linkedinProviderId: null, linkedinUrl: null, instagramUrl: null, profileUrl: null, archivedAt: null, tags: null, ...o });
const reglage = (o: any = {}) => ({ socialAccountId: 6, userId: "user-1", projectId: 15, repondSeule: true, pauseJusqua: null, rodageJusqua: null, revueVueLe: null, ...o });
const deps = {
  actif: vi.fn(() => true),
  comptes: vi.fn(async () => [{ id: 6, nom: "agencejmd", projectId: 15, permissions: ["instagram_business_manage_comments"] }]),
  reglage: vi.fn(async () => reglage() as any),
  majReglage: vi.fn(async () => {}),
  projet: vi.fn(async (_u: string, id: number) => (id === 15 ? { id: 15, name: "Agence JMD" } : null)),
  messages: vi.fn(async () => [message()] as any[]),
  legendes: vi.fn(async () => new Map<number, string>()),
  message: vi.fn(async (_u: string, id: number) => (id === 9 ? message() as any : null)),
  envoyer: vi.fn(async () => ({ ok: true }) as any),
  ignorer: vi.fn(async () => ({ ok: true }) as any),
  annuler: vi.fn(async () => ({ ok: true }) as any),
  supprimerReponse: vi.fn(async () => ({ ok: true }) as any),
  reafficher: vi.fn(async () => ({ ok: true }) as any),
  majMessage: vi.fn(async () => {}),
  prolongerRodage: vi.fn(async () => {}),
  proposerRegle: vi.fn(async () => ({ id: 77, resume: "r", changements: [], expireA: "" }) as any),
  creerLead: vi.fn(async () => ({ id: 501 })),
  prospects: vi.fn(async () => [] as any[]),
  reglesCommunaute: vi.fn(async () => [{ id: 3, projectId: 15, texte: "Toujours tutoyer", sens: "suivre", source: "note" }]),
  retirerRegle: vi.fn(async () => true),
  remettreAToi: vi.fn(async () => true),
  now: () => new Date("2026-12-07T10:00:00Z"),
};

let server: http.Server; let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  deps.actif.mockReturnValue(true);
  const app = express(); app.use(express.json());
  registerCommunauteRoutes(app, deps as any);
  server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address(); port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => { server.closeAllConnections?.(); await new Promise<void>((r) => server.close(() => r())); });
const req = (method: string, path: string, body?: any) => fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });

describe("routes de la communauté", () => {
  it("actif : 200 même hors liste", async () => {
    deps.actif.mockReturnValue(false);
    const r = await req("GET", "/api/communaute/actif");
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ actif: false });
  });
  it("hors liste : 404", async () => {
    deps.actif.mockReturnValue(false);
    expect((await req("GET", "/api/communaute/messages")).status).toBe(404);
    expect((await req("POST", "/api/communaute/messages/9/ignorer")).status).toBe(404);
  });
  it("message d'une autre : 404", async () => {
    expect((await req("POST", "/api/communaute/messages/12/prospect")).status).toBe(404);
    deps.envoyer.mockResolvedValueOnce({ ok: false, erreur: "introuvable" });
    expect((await req("POST", "/api/communaute/messages/12/envoyer", { texte: "x" })).status).toBe(404);
  });
  it("liste : comptes, permissions et messages", async () => {
    const r: any = await (await req("GET", "/api/communaute/messages?onglet=a_toi")).json();
    expect(r.comptes[0]).toMatchObject({ id: 6, nom: "agencejmd", projetNom: "Agence JMD", permissions: { commentaires: true, messages: false } });
    expect(r.messages[0].id).toBe(9);
    expect(deps.messages).toHaveBeenCalledWith("user-1", "a_toi", null);
  });
  it("journal : pose revueVueLe", async () => {
    await req("GET", "/api/communaute/messages?onglet=journal&compte=6");
    expect(deps.messages).toHaveBeenCalledWith("user-1", "journal", 6);
    expect(deps.majReglage).toHaveBeenCalledWith(6, { revueVueLe: new Date("2026-12-07T10:00:00Z") });
  });
  it("envoyer avec texte modifié → proposition ; identique → null", async () => {
    let r: any = await (await req("POST", "/api/communaute/messages/9/envoyer", { texte: "Je t'écris en DM 🙂" })).json();
    expect(r).toEqual({ ok: true, proposition: expect.objectContaining({ id: 77 }) });
    expect(deps.proposerRegle).toHaveBeenCalledWith("user-1", 15, 9, "Je t'envoie ça en privé !", "Je t'écris en DM 🙂");
    r = await (await req("POST", "/api/communaute/messages/9/envoyer", { texte: "  Je t'envoie ça en privé ! " })).json();
    expect(r).toEqual({ ok: true, proposition: null });
    expect(deps.proposerRegle).toHaveBeenCalledTimes(1);
  });
  it("envoyer : texte vide → 400 ; déjà traité → 409", async () => {
    expect((await req("POST", "/api/communaute/messages/9/envoyer", { texte: "  " })).status).toBe(400);
    deps.envoyer.mockResolvedValueOnce({ ok: false, erreur: "deja_traite" });
    expect((await req("POST", "/api/communaute/messages/9/envoyer", { texte: "ok" })).status).toBe(409);
  });
  it("prospect deux fois → un seul lead, aucune campagne", async () => {
    const r1: any = await (await req("POST", "/api/communaute/messages/9/prospect")).json();
    expect(r1).toEqual({ ok: true, leadId: 501, existait: false });
    expect(deps.creerLead).toHaveBeenCalledWith(expect.objectContaining({
      userId: "user-1", projectId: 15, name: "@lea", instagramUrl: "https://instagram.com/lea", status: "discovered", platform: "instagram",
    }));
    expect(deps.creerLead.mock.calls[0][0]).not.toHaveProperty("prospectionCampaignId");
    deps.message.mockResolvedValueOnce(message({ leadId: 501 }));
    deps.prospects.mockResolvedValueOnce([fiche({ id: 501, instagramUrl: "https://instagram.com/lea" })]);
    const r2: any = await (await req("POST", "/api/communaute/messages/9/prospect")).json();
    expect(r2).toEqual({ ok: true, leadId: 501, existait: true });
    expect(deps.creerLead).toHaveBeenCalledTimes(1);
  });
  it("déjà prospect : on retrouve sa fiche au lieu d'en créer une seconde", async () => {
    deps.prospects.mockResolvedValueOnce([fiche({ id: 88, instagramUrl: "https://www.instagram.com/Lea/?hl=fr" })]);
    const r: any = await (await req("POST", "/api/communaute/messages/9/prospect")).json();
    expect(r).toEqual({ ok: true, leadId: 88, existait: true });
    expect(deps.prospects).toHaveBeenCalledWith("user-1");
    expect(deps.creerLead).not.toHaveBeenCalled();
    expect(deps.majMessage).toHaveBeenCalledWith(9, { leadId: 88 });
  });
  it("sa fiche a été supprimée depuis : une nouvelle est créée, plus de lien mort", async () => {
    deps.message.mockResolvedValueOnce(message({ leadId: 77 }));
    const r: any = await (await req("POST", "/api/communaute/messages/9/prospect")).json();
    expect(r).toEqual({ ok: true, leadId: 501, existait: false });
    expect(deps.majMessage).toHaveBeenCalledWith(9, { leadId: 501 });
  });
  it("page LinkedIn : aucune adresse Instagram inventée", async () => {
    deps.message.mockResolvedValueOnce(message({ socialAccountId: -2, auteurHandle: "Camille Durand", auteurId: "Camille Durand" }));
    await req("POST", "/api/communaute/messages/9/prospect");
    const cree: any = (deps.creerLead.mock.calls as any)[0][0];
    expect(cree).toMatchObject({ name: "Camille Durand", platform: "linkedin", status: "discovered", projectId: 15 });
    expect(cree.instagramUrl ?? null).toBeNull();
    expect(cree.profileUrl ?? null).toBeNull();
  });
  it("liste : une fiche supprimée n'est plus un lien ; sans fiche, aucune lecture en plus", async () => {
    await req("GET", "/api/communaute/messages?onglet=a_toi");
    expect(deps.prospects).not.toHaveBeenCalled();
    deps.messages.mockResolvedValueOnce([message({ id: 9, leadId: 88 }), message({ id: 10, leadId: 77 })]);
    deps.prospects.mockResolvedValueOnce([fiche({ id: 88 })]);
    const r: any = await (await req("GET", "/api/communaute/messages?onglet=a_toi")).json();
    expect(r.messages.map((m: any) => m.leadId)).toEqual([88, null]);
  });
  it("reclasser vers à toi → correction gardée et rodage prolongé", async () => {
    expect((await req("POST", "/api/communaute/messages/9/reclasser", { categorie: "a_toi" })).status).toBe(200);
    expect(deps.majMessage).toHaveBeenCalledWith(9, { categorieCorrigee: "a_toi" });
    expect(deps.prolongerRodage).toHaveBeenCalledWith(6, expect.any(Date));
    expect((await req("POST", "/api/communaute/messages/9/reclasser", { categorie: "spam" })).status).toBe(400);
  });
  it("réglages : répond seule sans projet → 400 ; projet d'une autre → 404 ; pause 24 h", async () => {
    deps.reglage.mockResolvedValueOnce(reglage({ projectId: null }));
    deps.comptes.mockResolvedValueOnce([{ id: 6, nom: "jeanne.mejean", projectId: null, permissions: [] }]);
    expect((await req("PATCH", "/api/communaute/reglages/6", { repondSeule: true })).status).toBe(400);
    expect((await req("PATCH", "/api/communaute/reglages/6", { projectId: 99 })).status).toBe(404);
    expect((await req("PATCH", "/api/communaute/reglages/7", { pause24h: true })).status).toBe(404);
    expect((await req("PATCH", "/api/communaute/reglages/6", { pause24h: true })).status).toBe(200);
    expect(deps.majReglage).toHaveBeenLastCalledWith(6, { pauseJusqua: new Date("2026-12-08T10:00:00Z") });
  });
  it("actions simples : ignorer, annuler, supprimer-reponse, reafficher", async () => {
    for (const a of ["ignorer", "annuler", "supprimer-reponse", "reafficher"]) {
      expect((await req("POST", `/api/communaute/messages/9/${a}`)).status).toBe(200);
    }
    expect(deps.annuler).toHaveBeenCalledWith("user-1", 9);
  });
  it("règles de réponse : liste du projet ; projet d'une autre → 404 ; retirer", async () => {
    const r: any = await (await req("GET", "/api/communaute/regles?projet=15")).json();
    expect(r.regles.map((x: any) => x.texte)).toEqual(["Toujours tutoyer"]);
    expect(deps.reglesCommunaute).toHaveBeenCalledWith("user-1", 15);
    expect((await req("GET", "/api/communaute/regles?projet=99")).status).toBe(404);
    expect((await req("DELETE", "/api/communaute/regles/3")).status).toBe(200);
    expect(deps.retirerRegle).toHaveBeenCalledWith("user-1", 3);
    deps.retirerRegle.mockResolvedValueOnce(false);
    expect((await req("DELETE", "/api/communaute/regles/4")).status).toBe(404);
  });
  it("reclasser vers à toi : une réponse en attente repasse à toi (elle ne partira pas)", async () => {
    await req("POST", "/api/communaute/messages/9/reclasser", { categorie: "a_toi" });
    expect(deps.remettreAToi).toHaveBeenCalledWith(9);
  });
  it("via Metricool : commentaires et messages affichés comme lisibles, sans permission Instagram", async () => {
    (deps as any).viaMetricool = vi.fn(() => true);
    deps.comptes.mockResolvedValueOnce([{ id: 7, nom: "jeanne.mejean", projectId: null, permissions: [] }]);
    const r: any = await (await req("GET", "/api/communaute/messages")).json();
    expect(r.comptes[0].permissions).toEqual({ commentaires: true, messages: true });
    delete (deps as any).viaMetricool;
  });
});
