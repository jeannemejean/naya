import { describe, it, expect } from "vitest";
import { editionActivePour, utilisatricesEdition } from "./interrupteur";

const env = (v?: string) => (v === undefined ? {} : { EDITION_USERS: v }) as unknown as NodeJS.ProcessEnv;

describe("EDITION_USERS", () => {
  it.each([[undefined], [""], [" , "]])("%s : personne", (v) => {
    expect(utilisatricesEdition(env(v))).toEqual([]);
    expect(editionActivePour("u1", env(v))).toBe(false);
    expect(editionActivePour("", env(v))).toBe(false);
  });
  it("lit les ids, espaces et doublons compris", () => {
    expect(utilisatricesEdition(env(" u1 ,u2,u1"))).toEqual(["u1", "u2"]);
    expect(editionActivePour("u2", env(" u1 ,u2"))).toBe(true);
    expect(editionActivePour("u", env("u1"))).toBe(false);
  });
});
