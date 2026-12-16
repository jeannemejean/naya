// Le webhook SendGrid désinscrit un prospect définitivement : sans signature vérifiée, n'importe qui
// pouvait le faire en envoyant un numéro de prospect.
import express from "express";
import http from "node:http";
import { generateKeyPairSync, sign } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("./db", () => ({ db: { select: () => ({ from: () => ({ where: async () => [] }) }) }, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("./auth", async (orig) => ({ ...(await orig<any>()), setupAuth: async () => {} }));
vi.mock("./storage", () => ({ storage: { desinscrireProspect: vi.fn(async () => "fait"), getUser: vi.fn(async () => undefined) } }));
const { registerRoutes } = await import("./routes");
const { storage } = await import("./storage");

describe("webhook SendGrid", () => {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
  const cle = publicKey.export({ format: "der", type: "spki" }).toString("base64");
  const corps = JSON.stringify([{ event: "unsubscribe", leadId: "7" }]);
  const signer = (texte: string, t = "1700000000") => ({
    "x-twilio-email-event-webhook-timestamp": t,
    "x-twilio-email-event-webhook-signature": sign("sha256", Buffer.from(t + texte), privateKey).toString("base64"),
  });
  let server: http.Server;
  let url: string;
  beforeEach(async () => {
    vi.clearAllMocks();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const app = express();
    app.use("/api/sendgrid/webhook", express.json({ limit: "2mb", verify: (req: any, _res, brut) => { req.corpsBrut = brut; } }));
    app.use(express.json());
    server = await registerRoutes(app);
    await new Promise<void>((ok) => server.listen(0, ok));
    url = `http://127.0.0.1:${(server.address() as any).port}/api/sendgrid/webhook`;
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); return new Promise<void>((ok) => server.close(() => ok())); });
  const envoyer = (body: string, entetes: Record<string, string> = {}) =>
    fetch(url, { method: "POST", headers: { "Content-Type": "application/json", ...entetes }, body });

  it("clé configurée : sans signature, ou corps modifié, 401 et rien n'est désinscrit", async () => {
    vi.stubEnv("SENDGRID_WEBHOOK_PUBLIC_KEY", cle);
    expect((await envoyer(corps)).status).toBe(401);
    expect((await envoyer(corps.replace("7", "8"), signer(corps))).status).toBe(401);
    expect(storage.desinscrireProspect).not.toHaveBeenCalled();
  });
  it("clé configurée : l'événement signé par SendGrid est traité", async () => {
    vi.stubEnv("SENDGRID_WEBHOOK_PUBLIC_KEY", cle);
    expect((await envoyer(corps, signer(corps))).status).toBe(200);
    expect(storage.desinscrireProspect).toHaveBeenCalledTimes(1);
  });
  it("clé absente : comme avant, une désinscription n'est jamais perdue", async () => {
    vi.stubEnv("SENDGRID_WEBHOOK_PUBLIC_KEY", "");
    expect((await envoyer(corps)).status).toBe(200);
    expect(storage.desinscrireProspect).toHaveBeenCalledTimes(1);
  });
  it("le serveur garde le corps brut de cette adresse, avant la lecture JSON générale", () => {
    const index = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
    const i = index.indexOf('app.use("/api/sendgrid/webhook"');
    expect(i).toBeGreaterThan(0);
    expect(i).toBeLessThan(index.indexOf("app.use(express.json());"));
    expect(index.slice(i, i + 200)).toContain("corpsBrut");
  });
});
