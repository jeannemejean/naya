import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({ callClaude: vi.fn(), getMilestoneTriggers: vi.fn() }));
vi.mock("./claude", () => ({ callClaude: h.callClaude, CLAUDE_MODELS: { fast: "rapide", smart: "malin" } }));
vi.mock("../storage", () => ({ storage: { getMilestoneTriggers: h.getMilestoneTriggers } }));
vi.mock("./garde-langue", () => ({ imposerLangueDuCompte: async () => {}, langueDuCompte: async () => "fr" }));

const { checkMilestoneTriggers, parseMilestoneTrigger } = await import("./milestone-intelligence");

beforeEach(() => { vi.clearAllMocks(); });

const REGLE = {
  id: 5, projectId: null, status: "watching",
  rawCondition: "Quand Hugo signe le contrat, préparer l'onboarding",
  conditionKeywords: ["hugo signe", "contrat", "signe le contrat"],
  tasksToUnlock: [{ title: "Préparer l'onboarding" }],
};

// La capture qui a CRÉÉ la règle contient forcément ses mots-clés. Une fois la boîte vidée
// (« Vider »), elle est relue comme une capture traitée : la règle se déclenchait toute seule.
describe("checkMilestoneTriggers", () => {
  beforeEach(() => { h.getMilestoneTriggers.mockResolvedValue([REGLE]); });

  it("la capture d'origine de la règle ne la déclenche pas", async () => {
    const r = await checkMilestoneTriggers("u1", null, { recentCaptures: [{ content: "  Quand Hugo signe le contrat, préparer l'onboarding " }] });
    expect(r).toEqual([]);
  });

  it("une autre capture, ou une tâche faite, la déclenche toujours", async () => {
    expect(await checkMilestoneTriggers("u1", null, { recentCaptures: [{ content: "Ça y est, Hugo signe le contrat !" }] })).toHaveLength(1);
    const r = await checkMilestoneTriggers("u1", null, {
      recentlyCompletedTasks: [{ id: 1, title: "Hugo signe le contrat" }], recentCaptures: [{ content: REGLE.rawCondition }],
    });
    expect(r[0].matchSource).toBe("completed_task");
  });
});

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
