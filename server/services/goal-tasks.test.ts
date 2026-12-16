// Le plan d'un objectif : rien de perdu si la réponse est coupée, pas de doublon au deuxième
// clic, pas de date passée, l'identité de la BONNE marque, et une panne qui se dit.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const claude = vi.hoisted(() => ({ callClaudeWithContext: vi.fn() }));
vi.mock("./claude", () => ({ callClaudeWithContext: claude.callClaudeWithContext, CLAUDE_MODELS: { fast: "rapide", smart: "malin" } }));
vi.mock("./jalons-verrouilles", () => ({ marquerTachesDesJalonsVerrouilles: vi.fn(async () => 0) }));
vi.mock("./garde-langue", () => ({ imposerLangueDuCompte: vi.fn(async () => 0), langueDuCompte: vi.fn(async () => "fr") }));
const storage = vi.hoisted(() => ({
  getProjectGoal: vi.fn(async () => ({ id: 3, projectId: 7, title: "Signer 3 clients", description: "", dueDate: null })),
  getProject: vi.fn(async () => ({ id: 7, name: "Encore Merci" })),
  getBrandDna: vi.fn(async () => ({ businessName: "Agence JMD", targetAudience: "marques de mode" })),
  getBrandDnaForProject: vi.fn(async (): Promise<any> => ({ businessName: "Encore Merci", targetAudience: "futures mariées" })),
  getTasks: vi.fn(async (): Promise<any[]> => []),
}));
vi.mock("../storage", () => ({ storage }));
vi.mock("../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));

const { generateGoalTasks } = await import("./goal-tasks");
const reponse = (...taches: any[]) => claude.callClaudeWithContext.mockResolvedValue(JSON.stringify({ tasks: taches }));
const consigne = () => claude.callClaudeWithContext.mock.calls[0][0].userMessage as string;

beforeEach(() => { vi.clearAllMocks(); vi.useFakeTimers({ now: new Date("2026-12-16T23:30:00Z"), toFake: ["Date"] }); }); // 17 déc., 0 h 30 à Paris
afterEach(() => { vi.useRealTimers(); });

describe("generateGoalTasks", () => {
  it("réponse coupée : les tâches complètes sont gardées", async () => {
    claude.callClaudeWithContext.mockResolvedValue('{"tasks":[{"title":"Chiffrer les 3 formules"},{"title":"Écrire le dev');
    expect((await generateGoalTasks("u1", 3)).map((t) => t.title)).toEqual(["Chiffrer les 3 formules"]);
  });

  it("réponse illisible : une erreur, pas un plan vide annoncé comme réussi", async () => {
    claude.callClaudeWithContext.mockResolvedValue("Je ne peux pas.");
    await expect(generateGoalTasks("u1", 3)).rejects.toThrow("plan_illisible");
  });

  it("deuxième clic : les tâches déjà là sont données au modèle, et un titre identique est écarté", async () => {
    storage.getTasks.mockResolvedValueOnce([
      { title: "Chiffrer les 3 formules", goalId: 3, completed: true },
      { title: "Tâche d'un autre objectif", goalId: 9 },
    ]);
    reponse({ title: "chiffrer les 3 formules " }, { title: "Préparer la trame d'appel" });
    expect((await generateGoalTasks("u1", 3)).map((t) => t.title)).toEqual(["Préparer la trame d'appel"]);
    expect(consigne()).toContain("- Chiffrer les 3 formules (faite)");
    expect(consigne()).not.toContain("Tâche d'un autre objectif");
  });

  it("une date passée devient aujourd'hui (Paris), une date illisible est retirée", async () => {
    reponse({ title: "A", scheduledDate: "2025-12-18" }, { title: "B", scheduledDate: "bientôt" }, { title: "C", scheduledDate: "2026-12-21" });
    expect((await generateGoalTasks("u1", 3)).map((t) => t.scheduledDate)).toEqual(["2026-12-17", undefined, "2026-12-21"]);
    expect(consigne()).toContain("aujourd'hui (2026-12-17)");
  });

  it("l'identité est celle de la marque de l'objectif, la globale seulement à défaut", async () => {
    reponse({ title: "A" });
    await generateGoalTasks("u1", 3);
    expect(consigne()).toContain("Business : Encore Merci");
    expect(consigne()).toContain("futures mariées");
    claude.callClaudeWithContext.mockClear();
    storage.getBrandDnaForProject.mockResolvedValueOnce(undefined);
    await generateGoalTasks("u1", 3);
    expect(consigne()).toContain("Business : Agence JMD");
  });
});
