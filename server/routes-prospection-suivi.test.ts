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
};
vi.mock("./storage", () => ({ storage: storageMock }));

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
  storageMock.getLead.mockImplementation(async (id: number, userId: string) => {
    if (userId !== "user-1") return undefined;
    if (id === 1) return { id: 1, userId: "user-1", prospectionCampaignId: 5, stage: "connection_sent", validatedAt: new Date("2026-12-09T09:00:00Z"), linkedinConnectedAt: null, archivedAt: null, prospectBrief: null };
    if (id === 3) return { id: 3, userId: "user-1", prospectionCampaignId: null, stage: "identified", validatedAt: null, linkedinConnectedAt: null, archivedAt: null };
    return undefined;
  });
});

describe("GET /api/leads/:id/suivi", () => {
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

  it("prospect sans campagne : 200, hors séquence, fil vide", async () => {
    const r = await lire("/api/leads/3/suivi");
    expect(r.status).toBe(200);
    const s = await r.json();
    expect(s.etat.code).toBe("hors_sequence");
    expect(s.fil).toEqual([]);
  });

  it("une conversation à traiter devient l'action « répondre »", async () => {
    storageMock.getInboxConversation.mockImplementation(async (_l: number, canal: string) =>
      canal === "linkedin" ? { id: 40, channel: "linkedin", statut: "a_traiter" } : undefined);
    storageMock.getInboxMessages.mockResolvedValueOnce([{ sens: "entrant", nature: "reponse", subject: null, body: "Oui", sentAt: new Date("2026-12-13T09:00:00Z") }]);
    const s = await (await lire("/api/leads/1/suivi")).json();
    expect(s.action).toEqual({ type: "repondre", conversationId: 40 });
  });
});
