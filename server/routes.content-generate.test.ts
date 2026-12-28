// « Générer par IA » d'un nouveau post du calendrier (POST /api/content/generate).
// Le 28 déc. 2026, le bouton échouait pour l'Agence : le projet principal n'a pas de fiche de
// marque à lui, et la route ne se rabattait pas sur la fiche générale, comme partout ailleurs.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterAll } from "vitest";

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
  getBrandDna: vi.fn(async (): Promise<any> => ({ businessType: "général" })),
  getBrandDnaForProject: vi.fn(async (): Promise<any> => undefined),
  getUserPreferences: vi.fn(async () => null),
  getProject: vi.fn(async () => undefined),
};
vi.mock("./storage", () => ({ storage: storageMock }));
const generateContent = vi.fn(async (_r: any): Promise<any> => ({ title: "Titre", body: "Le texte", intent: null }));
vi.mock("./services/openai", async (orig) => ({ ...(await orig<object>()), generateContent }));

const { registerRoutes } = await import("./routes");

let server: http.Server;
let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address();
  port = typeof a === "object" && a ? a.port : 0;
});
afterAll(async () => { await new Promise<void>((r) => server?.close(() => r())); });

const generer = (body: any) => fetch(`http://127.0.0.1:${port}/api/content/generate`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ platform: "linkedin", goal: "awareness", ...body }),
});

describe("POST /api/content/generate — la fiche de marque du projet, sinon la générale", () => {
  it("projet sans fiche à lui : la fiche générale sert", async () => {
    const r = await generer({ projectId: 15 });
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ body: "Le texte" });
    expect(generateContent.mock.calls[0][0].brandDna.businessType).toBe("général");
  });
  it("projet avec sa fiche : la sienne passe avant", async () => {
    storageMock.getBrandDnaForProject.mockResolvedValueOnce({ businessType: "du projet" });
    await generer({ projectId: 15 });
    expect(generateContent.mock.calls[0][0].brandDna.businessType).toBe("du projet");
  });
  it("aucune fiche du tout : un code que l'écran sait dire", async () => {
    storageMock.getBrandDna.mockResolvedValueOnce(undefined);
    const r = await generer({ projectId: 15 });
    expect(r.status).toBe(400);
    expect(await r.json()).toEqual({ message: "marque_absente" });
  });
  it("l'IA échoue : un code, lui aussi", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    generateContent.mockRejectedValueOnce(new Error("panne"));
    const r = await generer({ projectId: 15 });
    expect(r.status).toBe(500);
    expect(await r.json()).toEqual({ message: "redaction_failed" });
  });
});
