// Un titre personnel supprimé ou reporté n'entre jamais dans le plan d'un projet.
import { describe, it, expect, vi } from "vitest";

const retour = (taskTitle: string, taskSource: string | null, feedbackType = "deleted") =>
  ({ taskTitle, taskSource, feedbackType, taskType: "admin", reason: "other", completionDelayDays: 0 });
let retours: ReturnType<typeof retour>[] = [];
vi.mock("../../storage", () => ({ storage: { getRecentTaskFeedback: async () => retours, getRecentWorkspaceEntries: async () => [] } }));
const { chargerSignaux } = await import("./signaux");

describe("chargerSignaux et la vie perso", () => {
  it("ni refus ni réussite tirés d'un moment perso ; les retours sans source restent", async () => {
    retours = [
      retour("Gyoza maison", "vie_perso"), retour("Appeler Léa", "vie_perso", "deferred"), retour("Devis du client", null),
      retour("Bouger", "vie_perso", "completed"), retour("Bouger", "vie_perso", "completed"), retour("Bouger", "vie_perso", "completed"),
    ];
    const s = await chargerSignaux("u");
    expect(s.refus).toContain("Devis du client");
    expect(s.refus).not.toContain("Gyoza");
    expect(s.refus).not.toContain("Léa");
    expect(s.reussites).toBe("");
  });
});
