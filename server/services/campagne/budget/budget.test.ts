import { describe, expect, it } from "vitest";
import { budgetValide, choisirPieces, estSource, lundiDe, plafondDeLaSemaine, sourcesDeLaSemaine, type Demande } from "./budget";

describe("budget de production", () => {
  it("budgetValide : entiers, 0 ≤ habituel ≤ max ≤ 7", () => {
    expect(budgetValide({ habituel: 1, max: 2 })).toBe(true);
    expect(budgetValide({ habituel: 3, max: 2 })).toBe(false);
    expect(budgetValide({ habituel: 1, max: 8 })).toBe(false);
    expect(budgetValide({ habituel: 1.5, max: 2 })).toBe(false);
    expect(budgetValide(null)).toBe(false);
  });

  it("lundiDe", () => {
    expect(lundiDe("2026-12-10")).toBe("2026-12-07");
    expect(lundiDe("2026-12-07")).toBe("2026-12-07");
    expect(lundiDe("2026-12-13")).toBe("2026-12-07");
  });

  it("estSource : ni déclinaison, ni message privé", () => {
    expect(estSource({ sourceId: 5, platform: "instagram" })).toBe(false);
    expect(estSource({ sourceId: null, platform: "instagram-dm" })).toBe(false);
    expect(estSource({ sourceId: null, platform: "linkedin" })).toBe(true);
  });

  it("sourcesDeLaSemaine : jour de Paris, déclinaisons exclues", () => {
    const posts = [
      { scheduledFor: new Date("2026-12-13T22:30:00Z"), sourceId: null, platform: "instagram" }, // dim. 13, 23 h 30 Paris
      { scheduledFor: new Date("2026-12-08T09:00:00Z"), sourceId: 1, platform: "linkedin" },
      { scheduledFor: new Date("2026-12-14T08:00:00Z"), sourceId: null, platform: "instagram" },
      { scheduledFor: null, sourceId: null, platform: "instagram" },
    ];
    expect(sourcesDeLaSemaine(posts, "2026-12-07")).toBe(1);
  });

  it("plafondDeLaSemaine : max pendant un lancement ou un essai", () => {
    expect(plafondDeLaSemaine({ habituel: 1, max: 2 }, { enLancement: false, essaiEnCours: false })).toBe(1);
    expect(plafondDeLaSemaine({ habituel: 1, max: 2 }, { enLancement: true, essaiEnCours: false })).toBe(2);
    expect(plafondDeLaSemaine({ habituel: 1, max: 2 }, { enLancement: false, essaiEnCours: true })).toBe(2);
  });

  it("choisirPieces : priorité puis ordre", () => {
    const d: Demande[] = [
      { cle: "a1", priorite: "campagne", ordre: 0 }, { cle: "a2", priorite: "campagne", ordre: 1 }, { cle: "a3", priorite: "campagne", ordre: 2 },
      { cle: "p", priorite: "presence", ordre: 0 },
      { cle: "b2", priorite: "prioritaire", ordre: 1 }, { cle: "b1", priorite: "prioritaire", ordre: 0 },
    ];
    expect(choisirPieces(d, 2).map((x) => x.cle)).toEqual(["b1", "b2"]);
    expect(choisirPieces([...d, { cle: "e", priorite: "essai", ordre: 9 }], 1).map((x) => x.cle)).toEqual(["e"]);
    expect(choisirPieces(d, 0)).toEqual([]);
    expect(choisirPieces(d, -1)).toEqual([]);
  });
});
