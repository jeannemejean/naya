// Le plan du jour passe par un modèle qui réfléchit ; s'il manque, refuse ou est coupé, le modèle
// rapide prend la suite sans que personne ne le voie. Fournisseur mocké : aucun réseau, aucune base.
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({ generate: vi.fn() }));
vi.mock("./ai/registry", () => ({ registry: { get: () => ({ generate: h.generate }) } }));
vi.mock("./ai/invocation-log", () => ({ logInvocation: vi.fn() }));
vi.mock("./usage", async (reel) => ({ ...(await reel<typeof import("./usage")>()), recordSpend: vi.fn(async () => {}) }));
vi.mock("../db", () => ({ db: {} }));
vi.mock("./naya-context", () => ({ buildNayaContext: vi.fn(async () => "CTX") }));

const { callClaudeWithContext, CLAUDE_MODELS } = await import("./claude");
const rep = (text: string, stopReason = "end_turn") => ({ text, stopReason, model: "m", provider: "anthropic" });
const demander = (pilotage: object = {}) => callClaudeWithContext({
  userId: "u1", projectId: 1, userMessage: "plan", model: CLAUDE_MODELS.fast,
  pilotage: { effort: "medium", max_tokens: 12000, valide: (t: string) => t.includes("tasks"), ...pilotage },
});
const modeles = () => h.generate.mock.calls.map((c) => c[1]);
beforeEach(() => { h.generate.mockReset(); vi.spyOn(console, "warn").mockImplementation(() => {}); });

describe("pilotage", () => {
  it("réponse valide : un seul appel, au modèle qui réfléchit", async () => {
    h.generate.mockResolvedValueOnce(rep('{"tasks":[1]}'));
    expect(await demander()).toBe('{"tasks":[1]}');
    expect(modeles()).toEqual(["claude-opus-5-5"]);
  });
  it.each([
    ["refus", rep("", "refusal")],
    ["réponse coupée", rep('{"tasks":[', "max_tokens")],
    ["réponse illisible", rep("Voici le plan")],
  ])("%s : le modèle rapide répond", async (_nom, premiere) => {
    h.generate.mockResolvedValueOnce(premiere).mockResolvedValueOnce(rep('{"tasks":[2]}'));
    expect(await demander()).toBe('{"tasks":[2]}');
    expect(modeles()).toEqual(["claude-opus-5-5", CLAUDE_MODELS.fast]);
  });
  it("modèle interdit ou en panne : le modèle rapide répond", async () => {
    h.generate.mockRejectedValueOnce(Object.assign(new Error("404"), { status: 404 })).mockResolvedValueOnce(rep('{"tasks":[3]}'));
    expect(await demander()).toBe('{"tasks":[3]}');
  });
  it("devant l'écran, on attend moins longtemps avant de changer de modèle", async () => {
    h.generate.mockResolvedValue(rep('{"tasks":[1]}'));
    await demander(); await demander({ enDirect: true });
    const [matin, direct] = h.generate.mock.calls.map((c) => c[0]);
    expect(direct).toMatchObject({ delaiMs: 80_000, reprises: 0 });
    expect(matin.delaiMs).toBeGreaterThan(direct.delaiMs);
  });
});
