import { describe, expect, it } from "vitest";
import { langueWhisper } from "./langue";

describe("langueWhisper", () => {
  it("fr ou en selon la langue de l'interface ; français par défaut (app mobile)", () => {
    expect(langueWhisper("en")).toBe("en");
    expect(langueWhisper("en-GB")).toBe("en");
    expect(langueWhisper("fr")).toBe("fr");
    expect(langueWhisper(undefined)).toBe("fr");
    expect(langueWhisper("de")).toBe("fr");
  });
});
