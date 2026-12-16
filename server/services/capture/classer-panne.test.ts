import { describe, it, expect, vi } from "vitest";
const h = vi.hoisted(() => ({ callClaude: vi.fn(), callClaudeWithContext: vi.fn() }));
vi.mock("../claude", async (orig) => ({ ...(await orig<any>()), callClaude: h.callClaude, callClaudeWithContext: h.callClaudeWithContext }));
vi.mock("../garde-langue", () => ({ imposerLangueDuCompte: vi.fn(async () => 0), langueDuCompte: vi.fn(async () => "fr") }));
vi.mock("../jalons-verrouilles", () => ({ marquerTachesDesJalonsVerrouilles: vi.fn(async () => 0) }));
const { classifyCapture, generateDailyTasks } = await import("../openai");

describe("classifyCapture quand l'IA est indisponible", () => {
  it("une action dite en français reste une tâche à créer", async () => {
    h.callClaude.mockRejectedValueOnce(new Error("529 overloaded_error"));
    expect(await classifyCapture("Appeler Marie demain", "fr")).toMatchObject({ type: "task", isActionable: true, summary: "Appeler Marie demain" });
  });
});

describe("lecture des réponses du modèle (openai.ts)", () => {
  it("une accolade dans un texte, suivie de prose, ne fait pas perdre la réponse", async () => {
    h.callClaude.mockResolvedValueOnce('{"type":"idea","summary":"Remplacer } par le prénom","isActionable":false}\nVoilà {Naya}.');
    expect(await classifyCapture("le gabarit garde une accolade", "fr")).toMatchObject({ type: "idea", summary: "Remplacer } par le prénom" });
  });
});

describe("generateDailyTasks : réponse coupée par la limite de longueur", () => {
  const demande = {
    userId: "u1", date: "2026-12-17", brandDna: {}, recentContent: [], recentOutreach: [], weeklyGoals: {}, completedTasksToday: [],
  } as any;
  it("les tâches complètes sont gardées (avant : journée vide)", async () => {
    h.callClaudeWithContext.mockResolvedValueOnce('{"focus":"Vendre","tasks":[{"title":"Relancer le devis Garance","type":"admin"},{"title":"Préparer la tra');
    const r: any = await generateDailyTasks(demande);
    expect(r.tasks.map((t: any) => t.title)).toEqual(["Relancer le devis Garance"]);
  });
  it("rien de lisible : l'erreur remonte", async () => {
    h.callClaudeWithContext.mockResolvedValueOnce("Désolée.");
    await expect(generateDailyTasks(demande)).rejects.toThrow("Failed to generate daily tasks");
  });
});
