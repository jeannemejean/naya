// Routes d'apprentissage de la rédaction : édition et écart d'un message, brief, règles
// apprises, messages collés. `./storage` et `./auth` sont mockés : aucune requête réelle.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach, afterAll } from "vitest";

vi.mock("./auth", () => ({
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); },
}));

const STEPS = [
  { id: 11, campaignId: 5, stepOrder: 1, channel: "linkedin", condition: "always", role: "invitation" },
  { id: 12, campaignId: 5, stepOrder: 2, channel: "linkedin", condition: "if_invite_accepted", role: "premier_message" },
];
const storageMock = {
  getLead: vi.fn(),
  getProspectionCampaign: vi.fn(async (id: number) => (id === 5 ? { id: 5, userId: "user-1", projectId: 7 } : null)),
  getSequenceSteps: vi.fn(async () => STEPS),
  getLeadStepMessage: vi.fn(async () => ({ body: "TEXTE DE NAYA", subject: null, edited: false })),
  upsertLeadStepMessage: vi.fn(async () => {}),
  deleteLeadStepMessage: vi.fn(async () => {}),
  purgeUneditedLeadStepMessages: vi.fn(async () => {}),
  updateLead: vi.fn(async (_id: number, _u: string, patch: any) => ({ id: 1, ...patch })),
  addMessageFeedback: vi.fn(async (row: any) => ({ id: 1, ...row })),
  getMessageFeedback: vi.fn(async () => []),
  getStepSendsForLead: vi.fn(async () => [] as any[]),
  getProject: vi.fn(async (id: number) => (id === 7 ? { id: 7 } : undefined)),
  getProjectProofs: vi.fn(async () => [{ id: 4, status: "validated" }]),
  getLearnedRules: vi.fn(async () => [{ id: 30, projectId: 7, texte: "R", statut: "proposee" }]),
  getEnvoisAccroches: vi.fn(async () => [{ accroche: { source: "actualite", proposition: "idee", ageJours: 3, role: "invitation" }, responseReceived: true, reponseTonalite: "positive" }]),
  updateLearnedRule: vi.fn(async (id: number, _u: string, patch: any) => ({ id, ...patch })),
};
vi.mock("./storage", () => ({ storage: storageMock }));
vi.mock("./services/prospection/regles-apprises", async (io) => ({
  ...(await io<any>()), extraireSiPret: vi.fn(async () => 0),
}));

const synchro = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("./services/prospection-verification", () => ({ synchroniserValidationsProspection: synchro }));

const { registerApprentissageRoutes } = await import("./routes-prospection-apprentissage");

const app = express();
app.use(express.json());
registerApprentissageRoutes(app);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
afterAll(() => server.close());

const appel = (method: string, path: string, body?: unknown) =>
  fetch(`http://127.0.0.1:${port}${path}`, {
    method, headers: { "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined,
  });

beforeEach(() => {
  vi.clearAllMocks();
  storageMock.getLead.mockImplementation(async (id: number) =>
    id === 1 ? { id: 1, userId: "user-1", prospectionCampaignId: 5, company: "Maison X", prospectBrief: null } : undefined);
});

describe("édition d'un message de séquence", () => {
  it("404 sur le prospect d'une autre utilisatrice, ou une étape d'une autre campagne", async () => {
    expect((await appel("PUT", "/api/leads/2/step-messages/11", { body: "x" })).status).toBe(404);
    expect((await appel("PUT", "/api/leads/1/step-messages/99", { body: "x" })).status).toBe(404);
  });

  it("enregistre le texte édité, garde la version de Naya comme « original », et recopie la première touche", async () => {
    const r = await appel("PUT", "/api/leads/1/step-messages/11", { body: "Mon texte à moi" });
    expect(r.status).toBe(200);
    expect(storageMock.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({ leadId: 1, stepId: 11, body: "Mon texte à moi", edited: true }));
    expect(storageMock.addMessageFeedback).toHaveBeenCalledWith(expect.objectContaining({
      action: "modifie", original: "TEXTE DE NAYA", final: "Mon texte à moi", role: "invitation", projectId: 7,
    }));
    expect(storageMock.updateLead).toHaveBeenCalledWith(1, "user-1", expect.objectContaining({ linkedinMessage: "Mon texte à moi" }));
  });

  it("invitation LinkedIn vidée : acceptée, elle partira sans note", async () => {
    const r = await appel("PUT", "/api/leads/1/step-messages/11", { body: "  " });
    expect(r.status).toBe(200);
    expect(storageMock.upsertLeadStepMessage).toHaveBeenCalledWith(expect.objectContaining({ leadId: 1, stepId: 11, body: "", edited: true }));
    // L'ancien brouillon (message1) est vidé aussi : il ne ressort nulle part.
    expect(storageMock.updateLead).toHaveBeenCalledWith(1, "user-1", expect.objectContaining({ linkedinMessage: "", message1: "" }));
  });

  it("400 sur un corps vide hors invitation", async () => {
    expect((await appel("PUT", "/api/leads/1/step-messages/12", { body: "  " })).status).toBe(400);
  });
});

describe("langue d'un prospect", () => {
  const FRANCAIS = "Bonjour Alistair, vous arrivez chez Givenchy et la maison a une idée à jouer.";
  const prospect = (o: any = {}) => storageMock.getLead.mockImplementation(async (id: number) =>
    id === 1 ? { id: 1, userId: "user-1", prospectionCampaignId: 5, company: "Givenchy", prospectBrief: { angles: ["a"], declencheur: { fait: "f", source: "note" }, edite: true }, enrichedProfile: { linkedin: { raw: { country_code: "FR" } }, rechercheEmail: { le: "x" } }, ...o } : undefined);
  afterEach(() => { storageMock.getLeadStepMessage.mockImplementation(async () => ({ body: "TEXTE DE NAYA", subject: null, edited: false })); });
  const messages = (o: Record<number, any>) => storageMock.getLeadStepMessage.mockImplementation((async (_l: number, stepId: number) => o[stepId]) as any);

  it("404 hors de son compte, 400 sur une langue inconnue", async () => {
    prospect();
    expect((await appel("PATCH", "/api/leads/2/langue", { langue: "en" })).status).toBe(404);
    expect((await appel("PATCH", "/api/leads/1/langue", { langue: "de" })).status).toBe(400);
    expect(storageMock.updateLead).not.toHaveBeenCalled();
  });

  it("garde le choix sans perdre le profil, retire les textes de Naya dans l'autre langue, garde les siens et le dit", async () => {
    prospect();
    messages({ 11: { body: FRANCAIS, edited: false }, 12: { body: FRANCAIS, edited: true } });
    const r = await appel("PATCH", "/api/leads/1/langue", { langue: "en" });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ langue: { langue: "en", source: "choix" }, retires: 1, gardes: 1 });
    expect(storageMock.updateLead).toHaveBeenCalledWith(1, "user-1", {
      enrichedProfile: { linkedin: { raw: { country_code: "FR" } }, rechercheEmail: { le: "x" }, langueMessages: "en" },
    });
    expect(storageMock.deleteLeadStepMessage.mock.calls).toEqual([[1, 11]]);
  });

  it("remplacer : ses propres textes aussi, sauf une étape déjà envoyée ; la validation est retirée", async () => {
    prospect({ validatedAt: new Date() });
    messages({ 11: { body: FRANCAIS, edited: true }, 12: { body: FRANCAIS, edited: true } });
    storageMock.getStepSendsForLead.mockResolvedValueOnce([{ stepOrder: 1, status: "sent" }]);
    const r = await appel("PATCH", "/api/leads/1/langue", { langue: "en", remplacer: true });
    expect(await r.json()).toMatchObject({ retires: 1, gardes: 0 });
    expect(storageMock.deleteLeadStepMessage.mock.calls).toEqual([[1, 12]]);
    expect(storageMock.updateLead).toHaveBeenCalledWith(1, "user-1", expect.objectContaining({ validatedAt: null }));
    expect(synchro).toHaveBeenCalled();
  });

  it("rien dans l'autre langue : aucun texte ni validation touchés", async () => {
    prospect({ validatedAt: new Date() });
    messages({ 11: { body: "Hello Alistair, I have an idea for Givenchy.", edited: true } });
    expect(await (await appel("PATCH", "/api/leads/1/langue", { langue: "en", remplacer: true })).json()).toMatchObject({ retires: 0, gardes: 0 });
    expect(storageMock.deleteLeadStepMessage).not.toHaveBeenCalled();
    expect(storageMock.updateLead.mock.calls[0][2]).not.toHaveProperty("validatedAt");
  });

  it("un texte de Naya dans la mauvaise langue n'est pas montré : il sera réécrit", async () => {
    prospect({ enrichedProfile: { langueMessages: "en" } });
    messages({ 11: { body: FRANCAIS, edited: false }, 12: { body: FRANCAIS, edited: true } });
    const m = await (await appel("GET", "/api/leads/1/step-messages")).json();
    expect(m.map((x: any) => x.body)).toEqual([null, FRANCAIS]);
  });

  it("un texte écrit à la main dans l'autre langue est gardé, avec l'avertissement", async () => {
    prospect({ enrichedProfile: { langueMessages: "en" } });
    const r = await (await appel("PUT", "/api/leads/1/step-messages/12", { body: FRANCAIS })).json();
    expect(r.defauts.map((d: any) => d.code)).toContain("langue");
  });
});

describe("messages en cache d'un prospect", () => {
  const brief = (o: any) => ({ angles: [], declencheur: null, edite: false, ...o });
  const lead = (prospectBrief: any) => storageMock.getLead.mockImplementation(async (id: number) =>
    id === 1 ? { id: 1, userId: "user-1", prospectionCampaignId: 5, prospectBrief } : undefined);
  const corps = async () => (await (await appel("GET", "/api/leads/1/step-messages")).json()).map((m: any) => m.body);
  const ilYa = (j: number) => new Date(Date.now() - j * 86_400_000).toISOString().slice(0, 10);

  it("déclencheur récent : les textes sont montrés", async () => {
    lead(brief({ declencheur: { fait: "Nouvelle collection", source: "actualite", date: ilYa(10) } }));
    expect(await corps()).toEqual(["TEXTE DE NAYA", "TEXTE DE NAYA"]);
  });
  it("déclencheur périmé ou sans brief : textes générés masqués (ils seront réécrits)", async () => {
    lead(brief({ declencheur: { fait: "Campagne printemps", source: "post", date: "2025-03-01" } }));
    expect(await corps()).toEqual([null, null]);
    lead(null);
    expect(await corps()).toEqual([null, null]);
  });
  it("un texte édité à la main reste toujours montré", async () => {
    lead(null);
    storageMock.getLeadStepMessage.mockResolvedValueOnce({ body: "MON TEXTE", subject: null, edited: true } as any);
    expect(await corps()).toEqual(["MON TEXTE", "TEXTE DE NAYA"].map((b, i) => (i === 0 ? b : null)));
  });
  it("brief édité par l'utilisatrice : gardé même ancien", async () => {
    lead(brief({ edite: true, declencheur: { fait: "Vu au salon", source: "profil", date: "2024-01-01" } }));
    expect(await corps()).toEqual(["TEXTE DE NAYA", "TEXTE DE NAYA"]);
  });
});

describe("écarter un message", () => {
  it("400 sur une raison inconnue", async () => {
    expect((await appel("POST", "/api/leads/1/step-messages/12/ecarter", { raison: "bof" })).status).toBe(400);
  });
  it("trace l'écart et supprime le texte pour qu'il soit réécrit", async () => {
    const r = await appel("POST", "/api/leads/1/step-messages/12/ecarter", { raison: "pas_mon_ton" });
    expect(r.status).toBe(200);
    expect(storageMock.addMessageFeedback).toHaveBeenCalledWith(expect.objectContaining({ action: "ecarte", raison: "pas_mon_ton", role: "premier_message" }));
    expect(storageMock.deleteLeadStepMessage).toHaveBeenCalledWith(1, 12);
  });
});

describe("brief", () => {
  it("refuse une preuve qui n'est pas validée dans le projet", async () => {
    expect((await appel("PATCH", "/api/leads/1/brief", { preuveId: 99 })).status).toBe(400);
  });
  it("enregistre le brief édité et purge les messages non édités", async () => {
    const r = await appel("PATCH", "/api/leads/1/brief", { declencheur: { fait: "Vu au salon Cosmetic 360" } });
    expect(r.status).toBe(200);
    const patch = storageMock.updateLead.mock.calls[0][2];
    expect(patch.prospectBrief.declencheur.fait).toBe("Vu au salon Cosmetic 360");
    expect(patch.prospectBrief.edite).toBe(true);
    expect(storageMock.purgeUneditedLeadStepMessages).toHaveBeenCalledWith(1);
  });
});

describe("ce qui marche", () => {
  it("404 sur le projet d'une autre utilisatrice", async () => {
    expect((await appel("GET", "/api/projects/8/ce-qui-marche")).status).toBe(404);
  });
  it("rend le bilan du projet et le seuil d'envois", async () => {
    const r = await (await appel("GET", "/api/projects/7/ce-qui-marche")).json();
    expect(storageMock.getEnvoisAccroches).toHaveBeenCalledWith("user-1", 7);
    expect(r.bilan.total).toBe(1);
    expect(r.bilan.parSource[0]).toEqual({ cle: "actualite", envoyes: 1, reponses: 1, positives: 1 });
    expect(r.minEnvois).toBe(20);
    expect(r.actif).toBe(false);
  });
});

describe("règles apprises et messages collés", () => {
  it("404 sur le projet d'une autre utilisatrice", async () => {
    expect((await appel("GET", "/api/projects/8/learned-rules")).status).toBe(404);
  });
  it("accepte une règle proposée", async () => {
    const r = await appel("PATCH", "/api/projects/7/learned-rules/30", { statut: "acceptee" });
    expect(r.status).toBe(200);
    expect(storageMock.updateLearnedRule).toHaveBeenCalledWith(30, "user-1", { statut: "acceptee" });
  });
  it("404 sur une règle qui n'appartient pas au projet", async () => {
    expect((await appel("PATCH", "/api/projects/7/learned-rules/31", { statut: "acceptee" })).status).toBe(404);
  });
  it("un message collé devient un exemple (modifié, sans original)", async () => {
    const r = await appel("POST", "/api/projects/7/example-messages", { role: "premier_message", body: "Bonjour Claire, je dirige JMD…" });
    expect(r.status).toBe(201);
    expect(storageMock.addMessageFeedback).toHaveBeenCalledWith(expect.objectContaining({
      action: "modifie", original: null, final: "Bonjour Claire, je dirige JMD…", role: "premier_message", projectId: 7,
    }));
  });
  it("400 sur un rôle inconnu", async () => {
    expect((await appel("POST", "/api/projects/7/example-messages", { role: "x", body: "y" })).status).toBe(400);
  });
});
