import { describe, it, expect } from "vitest";
import { teintePastilleProjet, TEINTES_PROJET } from "./projet-pastille";

describe("teintePastilleProjet", () => {
  it("donne toujours la même teinte au même projet", () => {
    expect(teintePastilleProjet(15)).toEqual(teintePastilleProjet(15));
  });
  it("donne des teintes différentes à quatre projets qui se suivent", () => {
    const vues = new Set([15, 16, 17, 18].map((id) => teintePastilleProjet(id).fond));
    expect(vues.size).toBe(4);
  });
  it("reste neutre sans projet", () => {
    expect(teintePastilleProjet(null)).toEqual(TEINTES_PROJET.neutre);
  });
});
