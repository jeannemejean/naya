// PATCH /api/leads/:id → « Signé » : la suite se prépare à l'arrière-plan, une seule fois, à l'entrée.
// `./db`, `./storage` et `./auth` sont mockés : jamais la vraie base.
import express from "express";
import http from "node:http";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("./db", () => ({
  db: { select: vi.fn(() => ({ from: () => ({ where: () => Promise.resolve([]) }) })) },
  pool: { query: vi.fn(), on: vi.fn() },
}));
vi.mock("./auth", () => ({
  setupAuth: vi.fn(async () => {}),
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); },
  hashPassword: vi.fn(), verifyPassword: vi.fn(), generateUserId: vi.fn(), generateJWT: vi.fn(),
}));
const storageMock = {
  getLead: vi.fn(), updateLead: vi.fn(), getLeadSequenceState: vi.fn(), updateLeadSequenceState: vi.fn(async () => {}),
  markFeedbackReplied: vi.fn(async () => {}), getLatestOutreachByLead: vi.fn(async () => undefined), updateOutreachMessage: vi.fn(),
  colleguesEnSequence: vi.fn(async () => []), suspendreSequence: vi.fn(),
};
vi.mock("./storage", () => ({ storage: storageMock }));
const lancerAccueil = vi.fn();
vi.mock("./services/suites/accueil-client-deps", () => ({ lancerAccueil, depsAccueil: {} }));
const archiverSuitesOuvertes = vi.fn(async () => {});
const archiverTachesDuProspect = vi.fn(async () => {});
vi.mock("./services/suites/taches", () => ({ archiverSuitesOuvertes, archiverTachesDuProspect, suiteDe: vi.fn(), tachesDeSuite: vi.fn(async () => []), garderBrouillon: vi.fn() }));
const { registerRoutes } = await import("./routes");

let server: http.Server; let port = 0;
beforeAll(async () => {
  const app = express(); app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((r) => server.listen(0, r));
  port = (server.address() as any).port;
});
afterAll(async () => { await new Promise<void>((r) => server.close(() => r())); });
const patch = (corps: unknown) => fetch(`http://127.0.0.1:${port}/api/leads/7`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });

beforeEach(() => {
  vi.clearAllMocks();
  storageMock.getLead.mockResolvedValue({ id: 7, stage: "proposal_sent" });
  storageMock.updateLead.mockImplementation(async (id: number, _u: string, p: any) => ({ id, ...p }));
});

describe("passer un prospect à « Signé »", () => {
  it("prépare l'accueil du client", async () => {
    expect((await patch({ stage: "signed" })).status).toBe(200);
    expect(lancerAccueil).toHaveBeenCalledExactlyOnceWith("user-1", 7);
  });
  it("déjà signé : rien de nouveau", async () => {
    storageMock.getLead.mockResolvedValue({ id: 7, stage: "signed" });
    await patch({ stage: "signed" });
    await patch({ notes: "rappel" });
    expect(lancerAccueil).not.toHaveBeenCalled();
  });
  it("une autre étape : rien", async () => {
    await patch({ stage: "in_discussion" });
    expect(lancerAccueil).not.toHaveBeenCalled();
  });
  it("prospect introuvable : rien", async () => {
    storageMock.updateLead.mockResolvedValue(undefined as any);
    expect((await patch({ stage: "signed" })).status).toBe(404);
    expect(lancerAccueil).not.toHaveBeenCalled();
  });
});

describe("les suites prévues pour ce prospect", () => {
  it.each(["in_discussion", "proposal_sent", "signed"])("étape %s : elles n'ont plus d'objet", async (stage) => {
    storageMock.getLead.mockResolvedValue({ id: 7, stage: "messages_ready" });
    expect((await patch({ stage })).status).toBe(200);
    expect(archiverSuitesOuvertes).toHaveBeenCalledExactlyOnceWith("user-1", 7);
  });
  it("« Sans suite » : tout ce qui restait prévu pour ce prospect s'en va, pas seulement ses suites", async () => {
    expect((await patch({ stage: "no_follow" })).status).toBe(200);
    expect(archiverTachesDuProspect).toHaveBeenCalledExactlyOnceWith(7, "user-1");
  });
  it("une étape d'avant l'échange, ou une simple note : elles restent", async () => {
    await patch({ stage: "messages_ready" });
    await patch({ notes: "rappel" });
    expect(archiverSuitesOuvertes).not.toHaveBeenCalled();
  });
  it("un échec d'archivage ne fait pas échouer l'étape", async () => {
    const bruit = vi.spyOn(console, "error").mockImplementation(() => {});
    archiverTachesDuProspect.mockRejectedValueOnce(new Error("base"));
    expect((await patch({ stage: "no_follow" })).status).toBe(200);
    bruit.mockRestore();
  });
});
