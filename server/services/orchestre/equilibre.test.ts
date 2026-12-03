import { describe, it, expect } from "vitest";
import { equilibrerLevier } from "./equilibre";

const J = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15"];
const occ = (...idx: number[]) => idx.map((i, k) => ({ id: k + 1, date: J[i] }));

describe("equilibrerLevier", () => {
  it("deux le même jour : la seconde va au jour libre le plus proche (après d'abord)", () =>
    expect(equilibrerLevier(occ(0, 0, 1), J, [])).toEqual([{ id: 2, date: J[2] }]));
  it("un levier hebdomadaire régulier ne bouge jamais (fenêtre glissante)", () => {
    expect(equilibrerLevier(occ(0, 5), J, [])).toEqual([]);
    expect(equilibrerLevier(occ(4), J, [])).toEqual([]);
    expect(equilibrerLevier(occ(1, 4), J, [])).toEqual([]);
  });
  it("une occurrence fixe compte : la mobile du même jour s'en écarte", () =>
    expect(equilibrerLevier(occ(2), J, [J[2], J[3]])).toEqual([{ id: 1, date: J[1] }]));
  it("aucun jour libre : rien ne bouge", () =>
    expect(equilibrerLevier(occ(0, 0), ["2026-12-07"], [])).toEqual([]));
  it("une date hors horizon est ignorée", () =>
    expect(equilibrerLevier([{ id: 1, date: "2026-12-12" }, { id: 2, date: J[0] }], J, [])).toEqual([]));
});
