import { describe, expect, it } from "vitest";
import { lecturesAffichees } from "./campagne-lectures";

describe("lecturesAffichees", () => {
  it("la plus récente d'abord, en écartant les entrées mal formées", () => {
    const r = lecturesAffichees([
      { lundi: "2026-12-07", texte: "a", changements: [], postsLus: 3, metricool: "ok" },
      { nimporte: "quoi" },
      { lundi: "2026-12-14", texte: "b", changements: [{ angle: "X", decision: "adapter", pourquoi: "p" }], postsLus: 4, metricool: "illisible" },
    ]);
    expect(r.map((l) => l.lundi)).toEqual(["2026-12-14", "2026-12-07"]);
    expect(r[0].changements).toHaveLength(1);
  });
  it("rien si ce n'est pas un tableau", () => {
    expect(lecturesAffichees(null)).toEqual([]);
    expect(lecturesAffichees({})).toEqual([]);
  });
  it("garde les changements valides seulement", () => {
    const r = lecturesAffichees([{ lundi: "2026-12-07", texte: "", changements: [{ angle: "X" }, { angle: "Y", decision: "avancer", pourquoi: "q" }], postsLus: 2, metricool: "ok" }]);
    expect(r[0].changements).toEqual([{ angle: "Y", decision: "avancer", pourquoi: "q" }]);
  });
});
