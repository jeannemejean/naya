import { describe, it, expect } from "vitest";
import { projetCuisine, weekendsActifsPour } from "./interrupteur";

const env = (weekends?: string, viePerso?: string) => ({ WEEKENDS_USERS: weekends, VIE_PERSO_USERS: viePerso }) as NodeJS.ProcessEnv;

describe("interrupteur des week-ends", () => {
  it("variable absente : personne", () => {
    expect(weekendsActifsPour("u1", env(undefined, "u1"))).toBe(false);
    expect(projetCuisine("u1", env())).toBeNull();
  });
  it("suppose la vie perso", () => {
    expect(weekendsActifsPour("u1", env("u1:18"))).toBe(false);
  });
  it("lit le projet de cuisine", () => {
    const e = env("autre, u1:18", "u1");
    expect(weekendsActifsPour("u1", e)).toBe(true);
    expect(projetCuisine("u1", e)).toBe(18);
    expect(weekendsActifsPour("u2", e)).toBe(false);
  });
  it("tolère les espaces autour des deux points", () => {
    const e = env(" u1 : 18 ", "u1");
    expect(weekendsActifsPour("u1", e)).toBe(true);
    expect(projetCuisine("u1", e)).toBe(18);
  });
  it("sans projet de cuisine", () => {
    for (const v of ["u1", "u1:", "u1:abc"]) {
      expect(weekendsActifsPour("u1", env(v, "u1"))).toBe(true);
      expect(projetCuisine("u1", env(v, "u1"))).toBeNull();
    }
  });
});
