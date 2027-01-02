// Routes de lecture du suivi : le fil d'un prospect (et, Task 5, ce qui attend l'utilisatrice).
// `./storage` et `./auth` sont mockés : aucune requête réelle.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

vi.mock("./auth", () => ({
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); },
}));

const STEPS = [
  { id: 11, campaignId: 5, stepOrder: 1, channel: "linkedin", delayDays: 0, condition: "always", role: "invitation" },
  { id: 12, campaignId: 5, stepOrder: 2, channel: "linkedin", delayDays: 1, condition: "if_invite_accepted", role: "premier_message" },
];
const LEADS = [
  { id: 1, prospectionCampaignId: 5, stage: "messages_ready", validatedAt: null, archivedAt: null },
  { id: 2, prospectionCampaignId: 6, stage: "messages_ready", validatedAt: null, archivedAt: null },
  { id: 3, prospectionCampaignId: 5, stage: "messages_ready", validatedAt: new Date("2026-12-09T09:00:00Z"), archivedAt: null },
  { id: 4, prospectionCampaignId: null, stage: "identified", validatedAt: null, archivedAt: null },
] as any[];
const storageMock = {
  getLead: vi.fn(),
  getProspectionCampaign: vi.fn(async (id: number) => (id === 5 ? { id: 5, userId: "user-1", projectId: 7 } : null)),
  getSequenceSteps: vi.fn(async () => STEPS),
  getLeadStepMessage: vi.fn(async () => ({ body: "TEXTE DE NAYA", subject: null, edited: true })),
  getLeadSequenceState: vi.fn(async () => undefined),
  getStepSendsForLead: vi.fn(async () => [] as any[]),
  getOutreachMessages: vi.fn(async () => [] as any[]),
  getInboxConversation: vi.fn(async () => undefined as any),
  getInboxMessages: vi.fn(async () => [] as any[]),
  getProspectionCampaigns: vi.fn(async () => [
    { id: 5, userId: "user-1", name: "Angleterre", status: "active" },
    { id: 6, userId: "user-1", name: "Lyon", status: "paused" },
  ]),
  getLeads: vi.fn(async () => LEADS),
  // Lecture légère : l'état seul, filtré par campagne quand elle est donnée.
  getEtatsProspects: vi.fn(async (_u: string, campagneId?: number) =>
    LEADS.filter((l) => campagneId === undefined || l.prospectionCampaignId === campagneId)),
  getEnrollmentsByCampaign: vi.fn(async () => [] as any[]),
  getLinkedInDraftsForCampaign: vi.fn(async () => [] as any[]),
  listerConversationsInbox: vi.fn(async () => [] as any[]),
  salvesDeCampagne: vi.fn(async () => [] as any[]),
};
vi.mock("./storage", () => ({ storage: storageMock }));
const reactionsDuProspect = vi.fn(async (_u: string, _l: number) => [] as any[]);
vi.mock("./services/prospection/reactions-deps", () => ({ reactionsDuProspect }));

const lireFil = vi.fn(async (_u: string, _c: any[], _id?: number) => ({ comptes: {}, personnes: [{ id: 1, motif: "invitation" }, { id: 2, motif: "relire" }] as any[] }));
vi.mock("./services/prospection/fil-deps", () => ({ lireFil }));

const { registerSuiviRoutes } = await import("./routes-prospection-suivi");

const app = express();
app.use(express.json());
registerSuiviRoutes(app);
const server = http.createServer(app);
await new Promise<void>((r) => server.listen(0, r));
const port = (server.address() as any).port;
afterAll(() => server.close());

const lire = (path: string) => fetch(`http://127.0.0.1:${port}${path}`);

beforeEach(() => {
  vi.clearAllMocks();
  reactionsDuProspect.mockResolvedValue([]);
  storageMock.getLead.mockImplementation(async (id: number, userId: string) => {
    if (userId !== "user-1") return undefined;
    if (id === 1) return { id: 1, userId: "user-1", prospectionCampaignId: 5, stage: "connection_sent", validatedAt: new Date("2026-12-09T09:00:00Z"), linkedinConnectedAt: null, archivedAt: null, prospectBrief: null };
    if (id === 3) return { id: 3, userId: "user-1", prospectionCampaignId: null, stage: "identified", validatedAt: null, linkedinConnectedAt: null, archivedAt: null };
    return undefined;
  });
});

describe("GET /api/leads/:id/suivi", () => {
  it("dit à quelle étape du fil est la personne : la fiche et la campagne emploient la même lecture", async () => {
    const r = await (await lire("/api/leads/1/suivi")).json();
    expect(lireFil).toHaveBeenCalledWith("user-1", [expect.objectContaining({ id: 5 })], 5);
    expect(r.personne).toEqual({ id: 1, motif: "invitation" });
  });
  it("étape illisible, ou personne hors campagne : la fiche s'ouvre quand même", async () => {
    lireFil.mockRejectedValueOnce(new Error("base lente"));
    const r = await lire("/api/leads/1/suivi");
    expect([r.status, (await r.json()).personne]).toEqual([200, null]);
    expect((await (await lire("/api/leads/3/suivi")).json()).personne).toBeNull();
  });
  it("404 sur un prospect qui n'est pas à elle", async () => {
    expect((await lire("/api/leads/2/suivi")).status).toBe(404);
    expect((await lire("/api/leads/abc/suivi")).status).toBe(404);
  });

  it("rend l'état et le fil, avec le texte réellement envoyé", async () => {
    storageMock.getLeadSequenceState.mockResolvedValueOnce({ status: "active", currentStep: 1, nextRunAt: new Date("2026-12-15T09:00:00Z"), lastStepSentAt: new Date("2026-12-10T09:00:00Z"), repliedAt: null } as any);
    storageMock.getStepSendsForLead.mockResolvedValueOnce([{ stepOrder: 1, channel: "linkedin", status: "sent", sentAt: new Date("2026-12-10T09:00:00Z") }]);
    storageMock.getOutreachMessages.mockResolvedValueOnce([{ id: 9, messageType: "step_1_invite", subject: null, body: "Parti", sentAt: new Date("2026-12-10T09:00:00Z") }]);
    const r = await lire("/api/leads/1/suivi");
    expect(r.status).toBe(200);
    const s = await r.json();
    expect(s.etat.code).toBe("invitation_envoyee");
    expect(s.fil[0]).toMatchObject({ type: "envoye", texte: "Parti", stepId: 11 });
    expect(s.fil.find((e: any) => e.stepId === 12)).toMatchObject({ type: "a_venir", texte: "TEXTE DE NAYA" });
    expect(storageMock.getOutreachMessages).toHaveBeenCalledWith("user-1", 1);
  });

  it("dit dans quelle langue on lui écrit, pourquoi, et quels messages à venir ne la suivent pas", async () => {
    storageMock.getLead.mockResolvedValueOnce({ id: 1, stage: "messages_ready", prospectionCampaignId: 5, enrichedProfile: { linkedin: { raw: { country_code: "GB" } } } });
    storageMock.getLeadStepMessage.mockImplementation((async (_l: number, stepId: number) => stepId === 11
      ? { body: "Hello Alistair, a quick idea for Givenchy.", edited: true }
      : { body: "Bonjour Alistair, vous arrivez chez Givenchy et la maison a une idée à jouer.", edited: true }) as any);
    storageMock.getLead.mockResolvedValueOnce({ id: 1, stage: "messages_ready", prospectionCampaignId: 5, enrichedProfile: { linkedin: { raw: { country_code: "GB" } } } });
    const s = await (await lire("/api/leads/1/suivi")).json();
    expect(s.langue).toEqual({ langue: "en", source: "pays", pays: "GB", autres: [12] });
    storageMock.getLeadStepMessage.mockImplementation(async () => ({ body: "TEXTE DE NAYA", subject: null, edited: true }));
  });

  it("prospect sans campagne : 200, hors séquence, fil vide", async () => {
    const r = await lire("/api/leads/3/suivi");
    expect(r.status).toBe(200);
    const s = await r.json();
    expect(s.etat.code).toBe("hors_sequence");
    expect(s.fil).toEqual([]);
  });

  it("ses réactions aux posts sont dans le fil, avec ou sans campagne", async () => {
    reactionsDuProspect.mockResolvedValue([{ genre: "like", compte: "perso", reseau: "linkedin", le: new Date("2026-12-12T09:00:00Z"), texte: "Un post", idee: null }]);
    for (const id of [1, 3]) {
      const s = await (await lire(`/api/leads/${id}/suivi`)).json();
      expect(s.fil[0]).toMatchObject({ type: "reaction", texte: "Un post", date: "2026-12-12T09:00:00.000Z" });
      expect(reactionsDuProspect).toHaveBeenLastCalledWith("user-1", id);
    }
  });

  it("réactions illisibles : la fiche s'ouvre sans elles", async () => {
    reactionsDuProspect.mockRejectedValue(new Error("panne"));
    const r = await lire("/api/leads/1/suivi");
    expect(r.status).toBe(200);
    expect((await r.json()).fil.some((e: any) => e.type === "reaction")).toBe(false);
  });

  it("une conversation à traiter devient l'action « répondre »", async () => {
    storageMock.getInboxConversation.mockImplementation(async (_l: number, canal: string) =>
      canal === "linkedin" ? { id: 40, channel: "linkedin", statut: "a_traiter" } : undefined);
    storageMock.getInboxMessages.mockResolvedValueOnce([{ sens: "entrant", nature: "reponse", subject: null, body: "Oui", sentAt: new Date("2026-12-13T09:00:00Z") }]);
    const s = await (await lire("/api/leads/1/suivi")).json();
    expect(s.action).toEqual({ type: "repondre", conversationId: 40 });
  });
});

describe("GET /api/prospection/a-faire", () => {
  it("toutes les campagnes : une ligne par campagne qui attend", async () => {
    const a = await (await lire("/api/prospection/a-faire")).json();
    expect(a.lignes.filter((l: any) => l.type === "a_valider").map((l: any) => l.campagneId)).toEqual([5, 6]);
    expect(a.lignes.find((l: any) => l.type === "prets_pour_salve")).toMatchObject({ campagneId: 5, prospectIds: [3] });
    expect(a.sansCampagne).toBe(1);
    expect(a.etats["1"]).toBe("a_valider");
  });
  it("une campagne : seulement elle", async () => {
    const a = await (await lire("/api/prospection/a-faire?campagneId=6")).json();
    expect(a.lignes.map((l: any) => l.campagneId)).toEqual([6]);
    expect(Object.keys(a.etats)).toEqual(["2"]);
  });
  // 21 déc. 2026 : 8,7 s pour une campagne de 32 prospects. La route lisait les 312 fiches du compte
  // en entier (≈ 2,5 Mo, profils LinkedIn compris) pour n'en garder que l'étape.
  it("ne lit que l'état des prospects de la campagne, jamais leurs fiches entières", async () => {
    await lire("/api/prospection/a-faire?campagneId=6");
    expect(storageMock.getLeads).not.toHaveBeenCalled();
    expect(storageMock.getEtatsProspects).toHaveBeenCalledWith("user-1", 6);
  });
  it("toutes les campagnes : l'état de tous ses prospects, sans fiches entières", async () => {
    await lire("/api/prospection/a-faire");
    expect(storageMock.getLeads).not.toHaveBeenCalled();
    expect(storageMock.getEtatsProspects).toHaveBeenCalledWith("user-1", undefined);
  });
  // 21 déc. 2026 : 15,1 s sur la page Prospection. Dix campagnes lues l'une après l'autre, trois
  // requêtes chacune, à 250 ms l'aller-retour vers la base.
  it("les campagnes sont lues en même temps, pas l'une après l'autre", async () => {
    let enVol = 0, maxEnVol = 0;
    const lent = async () => { enVol++; maxEnVol = Math.max(maxEnVol, enVol); await new Promise((r) => setTimeout(r, 5)); enVol--; return [] as any[]; };
    storageMock.getEnrollmentsByCampaign.mockImplementation(lent);
    storageMock.getLinkedInDraftsForCampaign.mockImplementation(lent);
    storageMock.salvesDeCampagne.mockImplementation(lent);
    expect((await lire("/api/prospection/a-faire")).status).toBe(200);
    expect(maxEnVol).toBe(6); // 2 campagnes × 3 lectures
  });
  it("campagne d'une autre utilisatrice ou inconnue : 404", async () => {
    expect((await lire("/api/prospection/a-faire?campagneId=99")).status).toBe(404);
    expect((await lire("/api/prospection/a-faire?campagneId=abc")).status).toBe(404);
  });
  it("réponse à traiter, LinkedIn bloquant, séquences", async () => {
    storageMock.listerConversationsInbox.mockResolvedValueOnce([{ id: 40, leadId: 3 }]);
    storageMock.getEnrollmentsByCampaign.mockImplementation(async (c: number) => (c === 5 ? [{ leadId: 3, status: "active" }] : []));
    storageMock.getLinkedInDraftsForCampaign.mockImplementation(async (c: number) => (c === 5
      ? [{ message: { id: 9, messageType: "step_2" }, lead: { id: 3 }, sequenceStatus: "awaiting_linkedin", currentStep: 1 }] : []));
    const a = await (await lire("/api/prospection/a-faire")).json();
    expect(a.lignes.find((l: any) => l.type === "reponses_a_traiter")?.prospectIds).toEqual([3]);
    expect(a.lignes.find((l: any) => l.type === "linkedin_a_envoyer")?.prospectIds).toEqual([3]);
    expect(a.etats["3"]).toBe("ont_repondu");
    expect(storageMock.listerConversationsInbox).toHaveBeenCalledWith("user-1", { statut: "a_traiter" });
  });
});
