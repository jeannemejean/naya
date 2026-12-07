import { describe, expect, it } from "vitest";
import { arobase, tempsRestant } from "./communaute";

describe("tempsRestant", () => {
  const maintenant = new Date("2026-12-07T10:00:00Z");
  it("heures et minutes", () => { expect(tempsRestant("2026-12-07T13:12:00Z", maintenant)).toBe("3 h 12"); });
  it("heures pleines", () => { expect(tempsRestant("2026-12-07T13:00:30Z", maintenant)).toBe("3 h 00"); });
  it("moins d'une heure", () => { expect(tempsRestant("2026-12-07T10:25:00Z", maintenant)).toBe("25 min"); });
  it("passée", () => { expect(tempsRestant("2026-12-07T09:00:00Z", maintenant)).toBe("fermée"); });
});

describe("arobase", () => {
  it("identifiant Instagram → @ ; nom LinkedIn ou page → tel quel", () => {
    expect(arobase("agencejmd")).toBe("@agencejmd");
    expect(arobase("Camille Durand")).toBe("Camille Durand");
    expect(arobase("Agence JMD · LinkedIn")).toBe("Agence JMD · LinkedIn");
  });
});
