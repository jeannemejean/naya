import { describe, expect, it } from "vitest";
import { resteAPlacer } from "./reprise";

describe("resteAPlacer", () => {
  it("compte par titre, sans casse ni espaces ; un plan illisible ne place rien", () => {
    const plan = [{ title: "Bilan" }, { title: "Tourner" }, { title: "Bilan" }];
    expect(resteAPlacer(plan, [{ title: " bilan" }])).toEqual([{ title: "Tourner" }, { title: "Bilan" }]);
    expect(resteAPlacer(plan, [])).toEqual(plan);
    expect(resteAPlacer(null, [{ title: "Bilan" }])).toEqual([]);
  });
});
