import { describe, expect, it } from "vitest";
import { phraseSemaine } from "./phrase";

describe("phraseSemaine", () => {
  it("avec le budget", () => {
    expect(phraseSemaine("2026-12-14", 3, 4, "fr")).toBe("Semaine du 14 décembre · 3 contenus à produire, 4 publications en tout.");
  });
  it("singuliers", () => {
    expect(phraseSemaine("2026-12-14", 1, 1, "fr")).toBe("Semaine du 14 décembre · 1 contenu à produire, 1 publication en tout.");
  });
  it("sans budget", () => {
    expect(phraseSemaine("2026-12-14", null, 4, "fr")).toBe("Semaine du 14 décembre · 4 publications.");
  });
  it("en anglais", () => {
    expect(phraseSemaine("2026-12-14", 3, 4, "en")).toBe("Week of December 14 · 3 pieces to produce, 4 posts in all.");
  });
});
