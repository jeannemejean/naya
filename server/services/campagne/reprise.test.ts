import { describe, expect, it } from "vitest";
import { lireTachesReecrites, resteAPlacer } from "./reprise";

describe("resteAPlacer", () => {
  it("compte par titre, sans casse ni espaces ; un plan illisible ne place rien", () => {
    const plan = [{ title: "Bilan" }, { title: "Tourner" }, { title: "Bilan" }];
    expect(resteAPlacer(plan, [{ title: " bilan" }])).toEqual([{ title: "Tourner" }, { title: "Bilan" }]);
    expect(resteAPlacer(plan, [])).toEqual(plan);
    expect(resteAPlacer(null, [{ title: "Bilan" }])).toEqual([]);
  });
});

describe("lireTachesReecrites", () => {
  it("tableau nu, objet « tasks », balises et phrase autour", () => {
    expect(lireTachesReecrites('[{"title":"A"}]')).toEqual([{ title: "A" }]);
    expect(lireTachesReecrites('```json\n{"tasks":[{"title":"A"}]}\n```')).toEqual([{ title: "A" }]);
    expect(lireTachesReecrites('Voici :\n```json\n[{"title":"A"}]\n```')).toEqual([{ title: "A" }]);
    expect(lireTachesReecrites("[]")).toEqual([]);
  });
  it("coupée ou sans JSON : null (le plan reste tel quel)", () => {
    expect(lireTachesReecrites('[{"title":"A"},{"ti')).toBeNull();
    expect(lireTachesReecrites("Désolé")).toBeNull();
    expect(lireTachesReecrites('{"title":"A"}')).toBeNull();
  });
});
