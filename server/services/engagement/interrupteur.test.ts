import { describe, expect, it } from "vitest";
import { engagementActifPour } from "./interrupteur";

describe("engagementActifPour", () => {
  it("ENGAGEMENT_USERS absent : inactif", () => {
    expect(engagementActifPour("u", {})).toBe(false);
  });
  it("liste avec espaces", () => {
    expect(engagementActifPour("b", { ENGAGEMENT_USERS: "a, b" })).toBe(true);
  });
});
