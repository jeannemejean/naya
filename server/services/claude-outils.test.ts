// appelerClaudeAvecOutils : cache des consignes et journal d'un appel en échec. Le client
// Anthropic, l'usage, le journal et le contexte sont mockés : aucun réseau, aucune base.
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  create: vi.fn(),
  logInvocation: vi.fn(),
  recordSpend: vi.fn(async () => {}),
}));
vi.mock("./ai/providers/anthropic", () => ({ anthropic: { messages: { create: h.create } }, delaiReponse: () => 1000 }));
vi.mock("./ai/invocation-log", () => ({ logInvocation: h.logInvocation }));
vi.mock("./usage", async (reel) => ({ ...(await reel<typeof import("./usage")>()), recordSpend: h.recordSpend }));
vi.mock("../db", () => ({ db: {} }));
vi.mock("./ai/registry", () => ({ registry: {} }));
vi.mock("./naya-context", () => ({ buildNayaContext: vi.fn(async () => "") }));

const { appelerClaudeAvecOutils } = await import("./claude");

const opts = {
  userId: "u1",
  projectId: 3,
  system: "Tu es Naya.\n\nCONSIGNES",
  messages: [{ role: "user" as const, content: "Salut" }],
  tools: [{ name: "chercher", description: "d", input_schema: { type: "object" as const, properties: {} } }],
};

beforeEach(() => vi.clearAllMocks());

describe("appelerClaudeAvecOutils", () => {
  it("envoie les consignes en un bloc texte marqué cache_control ephemeral (réutilisé par les appels de la boucle)", async () => {
    h.create.mockResolvedValueOnce({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 2 } });
    await appelerClaudeAvecOutils(opts);
    const req = h.create.mock.calls[0][0];
    expect(req.system).toEqual([{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }]);
    expect(req.tools).toEqual(opts.tools);
    // Le journal garde le texte des consignes, pas le tableau.
    expect(h.logInvocation.mock.calls[0][0].systemPrompt).toBe(opts.system);
  });

  it("compte les tokens de cache : input_tokens n'est que le reste hors cache", async () => {
    h.create.mockResolvedValueOnce({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn",
      usage: { input_tokens: 100, output_tokens: 10, cache_creation_input_tokens: 1000, cache_read_input_tokens: 9000 } });
    await appelerClaudeAvecOutils(opts);
    expect(h.logInvocation.mock.calls[0][0]).toMatchObject({ inputTokens: 10100, outputTokens: 10 });
    // (100 + 1000 × 1,25 + 9000 × 0,05) × 2 $ + 10 × 10 $, par million, en euros.
    const [, eur] = h.recordSpend.mock.calls[0] as unknown as [string, number];
    expect(eur).toBeCloseTo(((1800 * 2 + 100) / 1e6) * 0.92, 8);
  });

  it("un appel en échec est journalisé (sortie [erreur] …, zéro token) puis l'erreur remonte", async () => {
    h.create.mockRejectedValueOnce(new Error("overloaded_error"));
    await expect(appelerClaudeAvecOutils(opts)).rejects.toThrow("overloaded_error");
    expect(h.logInvocation).toHaveBeenCalledTimes(1);
    const log = h.logInvocation.mock.calls[0][0];
    expect(log).toMatchObject({ userId: "u1", projectId: 3, taskKind: "conversation", inputTokens: 0, outputTokens: 0, costEur: 0 });
    expect(log.output).toMatch(/^\[erreur\] .*overloaded_error/);
    expect(h.recordSpend).not.toHaveBeenCalled();
  });

  const reponse = (texte: string, stop_reason = "end_turn") => ({ content: [{ type: "text", text: texte }], stop_reason, usage: { input_tokens: 10, output_tokens: 2 } });
  const avecReflexion = {
    ...opts,
    messages: [...opts.messages,
      { role: "assistant" as const, content: [{ type: "thinking", thinking: "", signature: "s" }, { type: "tool_use", id: "t", name: "chercher", input: {} }] as any },
      { role: "user" as const, content: [{ type: "tool_result", tool_use_id: "t", content: "ok" }] as any }],
  };

  it("modèle de conversation : effort demandé, place pour la réflexion, réflexion passée telle quelle", async () => {
    h.create.mockResolvedValueOnce(reponse("ok"));
    await appelerClaudeAvecOutils({ ...avecReflexion, max_tokens: 8192 });
    const req = h.create.mock.calls[0][0];
    expect(req).toMatchObject({ model: "claude-sonnet-5-5", output_config: { effort: "medium" }, max_tokens: 16192 });
    expect(req.messages[1].content).toHaveLength(2);
    expect(req).not.toHaveProperty("temperature");
  });

  it("le modèle échoue ou refuse : le modèle d'avant répond, sans la réflexion qu'il ne sait pas lire", async () => {
    for (const premier of [() => h.create.mockRejectedValueOnce(Object.assign(new Error("bad"), { status: 400 })), () => h.create.mockResolvedValueOnce(reponse("", "refusal"))]) {
      h.create.mockReset();
      premier();
      h.create.mockResolvedValueOnce(reponse("repli"));
      const r = await appelerClaudeAvecOutils({ ...avecReflexion, max_tokens: 8192 });
      expect((r.content[0] as any).text).toBe("repli");
      const req = h.create.mock.calls[1][0];
      expect(req).toMatchObject({ model: "claude-sonnet-4-6", max_tokens: 8192 });
      expect(req).not.toHaveProperty("output_config");
      expect(req.messages[1].content.map((b: any) => b.type)).toEqual(["tool_use"]);
    }
  });

  it("clé sans accès au modèle : il n'est plus redemandé à chaque message", async () => {
    h.create.mockReset();
    h.create.mockRejectedValueOnce(Object.assign(new Error("not found"), { status: 404 }));
    h.create.mockResolvedValue(reponse("repli"));
    await appelerClaudeAvecOutils(opts);
    await appelerClaudeAvecOutils(opts);
    expect(h.create.mock.calls.map((c) => c[0].model)).toEqual(["claude-sonnet-5-5", "claude-sonnet-4-6", "claude-sonnet-4-6"]);
  });
});
