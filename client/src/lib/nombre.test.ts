import { expect, it } from "vitest";
import { nombre } from "./nombre";

it("un nombre s'écrit comme on veut, dans les deux langues", () => {
  expect(["1 240", "1\u202f240", "2,5", "2.5", "1,240", "12,500.5", "0", "-3"].map(nombre)).toEqual([1240, 1240, 2.5, 2.5, 1240, 12500.5, 0, -3]);
  expect(["", "  ", "abc", "3 clients"].map(nombre)).toEqual([null, null, null, null]);
});
