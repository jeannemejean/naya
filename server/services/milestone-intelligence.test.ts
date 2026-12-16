import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({ callClaude: vi.fn() }));
vi.mock("./claude", () => ({ callClaude: h.callClaude, CLAUDE_MODELS: { fast: "rapide", smart: "malin" } }));
vi.mock("../storage", () => ({ storage: {} }));
vi.mock("./garde-langue", () => ({ imposerLangueDuCompte: async () => {}, langueDuCompte: async () => "fr" }));

const { parseMilestoneTrigger } = await import("./milestone-intelligence");

beforeEach(() => { vi.clearAllMocks(); });

const REGLE = { rawCondition: "Quand Hugo signe le contrat, préparer l'onboarding" };

describe("parseMilestoneTrigger", () => {
  it("lit la règle même quand le modèle entoure son JSON de balises", async () => {
    h.callClaude.mockResolvedValue("```json\n" + JSON.stringify({
      conditionType: "external_event", conditionSummary: "Hugo signe le contrat", conditionKeywords: ["contrat signé"],
      tasksToUnlock: [{ title: "Préparer le dossier d'accueil de Hugo", type: "admin" }], schedulingMode: "immediate",
    }) + "\n```");
    const r = await parseMilestoneTrigger(REGLE.rawCondition, undefined, "u1");
    expect(r.conditionSummary).toBe("Hugo signe le contrat");
    expect(r.tasksToUnlock.map((t) => t.title)).toEqual(["Préparer le dossier d'accueil de Hugo"]);
  });
});
