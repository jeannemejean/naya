import { describe, it, expect } from "vitest";
import { equilibrerLevier } from "./equilibre";

const J = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15"];
const occ = (...idx: number[]) => idx.map((i, k) => ({ id: k + 1, date: J[i] }));

describe("equilibrerLevier", () => {
  it("deux le même jour, puis plus rien : réparties", () =>
    expect(equilibrerLevier(occ(0, 0, 1), J)).toEqual([{ id: 2, date: J[2] }, { id: 3, date: J[4] }]));
  it("écart sous le seuil : rien", () => expect(equilibrerLevier(occ(0, 3, 5), J)).toEqual([]));
  it("une seule occurrence : rien", () => expect(equilibrerLevier(occ(4), J)).toEqual([]));
  it("un trou de 4 jours pour 4 occurrences : réparties", () =>
    expect(equilibrerLevier(occ(0, 1, 5, 6), J)).toEqual([{ id: 3, date: J[3] }, { id: 4, date: J[5] }]));
  it("une date hors horizon : rien", () =>
    expect(equilibrerLevier([{ id: 1, date: "2026-12-12" }, { id: 2, date: J[0] }], J)).toEqual([]));
});
