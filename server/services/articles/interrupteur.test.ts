import { describe, expect, it } from "vitest";
import { articlesActifPour } from "./interrupteur";

describe("articlesActifPour", () => {
  it("ARTICLES_USERS absent : inactif", () => {
    expect(articlesActifPour("u", {})).toBe(false);
  });
  it("liste avec espaces", () => {
    expect(articlesActifPour("b", { ARTICLES_USERS: "a, b" })).toBe(true);
  });
});
