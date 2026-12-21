// La langue d'un message à un tiers (campagne réglée en anglais) doit arriver jusqu'au contexte :
// c'est lui qui porte la consigne de langue. Fournisseur et contexte mockés : aucun réseau, aucune base.
import { describe, it, expect, vi } from "vitest";

const h = vi.hoisted(() => ({ generate: vi.fn(), contexte: vi.fn(async () => "CTX") }));
vi.mock("./ai/registry", () => ({ registry: { get: () => ({ generate: h.generate }) } }));
vi.mock("./ai/invocation-log", () => ({ logInvocation: vi.fn() }));
vi.mock("./usage", async (reel) => ({ ...(await reel<typeof import("./usage")>()), recordSpend: vi.fn(async () => {}) }));
vi.mock("../db", () => ({ db: {} }));
vi.mock("./naya-context", () => ({ buildNayaContext: h.contexte }));

const { callClaudeWithContext } = await import("./claude");

describe("callClaudeWithContext — langue du message", () => {
  it("transmet la langue du message au contexte", async () => {
    h.generate.mockResolvedValue({ text: "ok", stopReason: "end_turn", model: "m", provider: "anthropic" });
    await callClaudeWithContext({ userId: "u1", projectId: 1, userMessage: "écris", destinataire: "tiers", langueMessage: "en" } as any);
    expect(h.contexte).toHaveBeenCalledWith("u1", 1, "écris", expect.objectContaining({ destinataire: "tiers", langueMessage: "en" }));
  });
});
