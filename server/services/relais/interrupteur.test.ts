import { describe, it, expect } from "vitest";
import { relaisActifPour } from "./interrupteur";

describe("relaisActifPour", () => {
  it("liste vide ou absente : faux", () => {
    expect(relaisActifPour("a", {} as any)).toBe(false);
    expect(relaisActifPour("a", { RELAIS_USERS: "" } as any)).toBe(false);
  });
  it("« a, b » contient b", () => expect(relaisActifPour("b", { RELAIS_USERS: "a, b" } as any)).toBe(true));
});
