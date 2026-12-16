import { describe, expect, it } from "vitest";
import { budgetValide, choisirPieces, estSource, lundiDe, plafondDeLaSemaine, regleRythmePlan, sourcesDeLaSemaine, type Demande } from "./budget";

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

  it("sourcesDeLaSemaine : un post écrit hors de Naya (source) compte une fois, sa déclinaison jamais", () => {
    const posts = [
      { scheduledFor: new Date("2026-12-09T09:00:00Z"), sourceId: null, platform: "linkedin" },
      { scheduledFor: new Date("2026-12-10T09:00:00Z"), sourceId: 7, platform: "instagram" },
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
    // La campagne prioritaire ne prend pas, avec un sujet en retard, la place du sujet de la semaine d'une autre.
    const r: Demande[] = [{ cle: "retard", priorite: "prioritaire", ordre: 0, enRetard: true }, { cle: "sienne", priorite: "prioritaire", ordre: 1 }, { cle: "autre", priorite: "campagne", ordre: 0 }];
    expect(choisirPieces(r, 2).map((x) => x.cle)).toEqual(["sienne", "autre"]);
    expect(choisirPieces(d, -1)).toEqual([]);
  });
});

describe("regleRythmePlan — le plan de campagne suit le rythme de la marque", () => {
  it("sans rythme réglé : rien (le plan reste représentatif)", () => {
    expect(regleRythmePlan(null, 13)).toBeNull();
  });
  it("Agence (2 par semaine, 13 semaines) : chaque semaine, 2 originaux ; ni repurposing ni prospection", () => {
    const r = regleRythmePlan({ habituel: 2, max: 2 }, 13)!;
    expect(r).toMatch(/EVERY week from Week 1 to Week 13/);
    expect(r).toMatch(/exactly 2 ORIGINAL pieces per week/);
    expect(r).toMatch(/do NOT add repurposing/i);
    expect(r).toMatch(/prospection/i);
  });
  it("le lancement (semaines 1 et 2) prend le maximum quand il est plus haut", () => {
    expect(regleRythmePlan({ habituel: 1, max: 3 }, 4)).toMatch(/3 in Week 1 and Week 2/);
    expect(regleRythmePlan({ habituel: 2, max: 2 }, 4)).not.toMatch(/in Week 1 and Week 2/);
  });
});
