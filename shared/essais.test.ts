import { describe, expect, it } from "vitest";
import { semaineDeLEssai, semaineSansPlace } from "./essais";

const e = { statut: "en_cours", lundiDebut: "2026-12-14", semaines: 3 };
describe("semaineDeLEssai", () => {
  it("0 avant le début, puis 1 à 3, plafonné", () => {
    expect(["2026-12-13", "2026-12-14", "2026-12-22", "2027-01-30"].map((j) => semaineDeLEssai(e, j))).toEqual([0, 1, 2, 3]);
  });
});
describe("semaineSansPlace", () => {
  it("semaine 2 commencée avec un seul post posé → pas de place", () => {
    expect(semaineSansPlace(e, 1, "2026-12-22")).toBe(true);
  });
  it("autant de posts que de semaines commencées → rien à signaler", () => {
    expect(semaineSansPlace(e, 2, "2026-12-22")).toBe(false);
    expect(semaineSansPlace(e, 0, "2026-12-10")).toBe(false);
  });
  it("seulement pour un essai en cours", () => {
    expect(semaineSansPlace({ ...e, statut: "bilan" }, 0, "2026-12-22")).toBe(false);
  });
});
