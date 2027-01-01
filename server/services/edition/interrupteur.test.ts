import { describe, it, expect } from "vitest";
import { editionActivePour, reelsActifsPour, reelsEnDirect, utilisatricesEdition, utilisatricesReels } from "./interrupteur";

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

describe("EDITO_REELS_USERS et EDITO_REELS_ENVOI", () => {
  const e = (o: Record<string, string>) => o as unknown as NodeJS.ProcessEnv;
  it("jamais sans L'édito", () => {
    expect(reelsActifsPour("u1", e({ EDITO_REELS_USERS: "u1" }))).toBe(false);
    expect(reelsActifsPour("u1", e({ EDITION_USERS: "u1" }))).toBe(false);
    expect(reelsActifsPour("u1", e({ EDITION_USERS: "u1,u2", EDITO_REELS_USERS: "u1" }))).toBe(true);
    expect(utilisatricesReels(e({ EDITION_USERS: "u1,u2", EDITO_REELS_USERS: "u2,u3" }))).toEqual(["u2"]);
  });
  it.each([[{}, false], [{ EDITO_REELS_ENVOI: "brouillon" }, false], [{ EDITO_REELS_ENVOI: "oui" }, false], [{ EDITO_REELS_ENVOI: " direct " }, true]])("%j : part seul = %s", (o, attendu) => expect(reelsEnDirect(e(o as any))).toBe(attendu));
});
