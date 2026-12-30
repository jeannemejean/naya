// Un moment perso coché ne remplit aucune règle « quand… alors » : ni à la coche, ni le lendemain.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { tasks, taskWorkspaceEntries } from "@shared/schema";
import { requete, sansViePerso } from "../vie-perso/fausse-base.test-utils";

let faites: { id: number; texte: string; projectId: number | null; le: Date; source: string | null }[] = [];
// Une note de tâche porte la source de SA tâche, lue par la jointure.
let notes: { texte: string; projectId: number | null; le: Date; source: string | null }[] = [];
vi.mock("../../db", () => ({ db: { select: () => requete((t, c) => (t === tasks ? sansViePerso(c, faites) : t === taskWorkspaceEntries ? sansViePerso(c, notes) : [])) } }));
const regle = { id: 1, projectId: null, rawCondition: "Quand les gyoza sont faits", conditionKeywords: ["gyoza"], tasksToUnlock: [{ title: "Monter la vidéo" }], createdAt: null };
vi.mock("../../storage", () => ({ storage: { getMilestoneTriggers: vi.fn(async () => [regle]) } }));
const ia = vi.fn(async (_o: { userMessage: string }) => '{"remplis":[]}');
vi.mock("../claude", () => ({ callClaudeWithContext: ia, CLAUDE_MODELS: {} }));
vi.mock("../weekend/hors-semaine", () => ({ projetsDuWeekend: async () => new Set<number>() }));
const { verifierRegles } = await import("./declencher-deps");

const tache = (id: number, texte: string, source: string | null) => ({ id, texte, projectId: null, le: new Date(), source });
beforeEach(() => { ia.mockClear(); faites = []; notes = []; });

describe("verifierRegles et la vie perso", () => {
  it("la relecture de deux jours ne la lit pas, et garde les tâches sans source", async () => {
    faites = [tache(1, "Gyoza maison", "vie_perso"), tache(2, "Gyoza du client", null)];
    await verifierRegles("u", "48h", "2026-12-30");
    expect(ia).toHaveBeenCalledTimes(1);
    expect(ia.mock.calls[0][0].userMessage).toContain("Gyoza du client");
    expect(ia.mock.calls[0][0].userMessage).not.toContain("Gyoza maison");
  });
  it("ni les notes écrites dans une tâche perso", async () => {
    notes = [tache(4, "Gyoza avec Léa", "vie_perso"), tache(5, "Gyoza du devis", null)];
    await verifierRegles("u", "48h", "2026-12-30");
    expect(ia.mock.calls[0][0].userMessage).toContain("Gyoza du devis");
    expect(ia.mock.calls[0][0].userMessage).not.toContain("Léa");
  });
  it("la coche d'un moment perso non plus", async () => {
    await verifierRegles("u", [{ texte: "Gyoza du samedi", projectId: null, tacheId: 3, source: "vie_perso" }], "2026-12-30");
    expect(ia).not.toHaveBeenCalled();
  });
});
