import { describe, expect, it, vi } from "vitest";
import { estErreurDeChargement, rechargerUneFois } from "./rechargement";

const memoire = () => { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; };

describe("rechargement après une mise en ligne", () => {
  it("reconnaît une page de l'ancienne version introuvable", () => {
    expect(estErreurDeChargement(new TypeError("Failed to fetch dynamically imported module: https://x/assets/a.js"))).toBe(true);
    expect(estErreurDeChargement(new TypeError("Importing a module script failed."))).toBe(true);
    expect(estErreurDeChargement(new Error("error loading dynamically imported module"))).toBe(true);
    expect(estErreurDeChargement(new Error("Cannot read properties of undefined"))).toBe(false);
    expect(estErreurDeChargement("x")).toBe(false);
  });
  it("recharge une fois, pas en boucle (30 s de garde)", () => {
    const s = memoire();
    const recharger = vi.fn();
    expect(rechargerUneFois(s, 1_000_000, recharger)).toBe(true);
    expect(rechargerUneFois(s, 1_010_000, recharger)).toBe(false);
    expect(rechargerUneFois(s, 1_040_001, recharger)).toBe(true);
    expect(recharger).toHaveBeenCalledTimes(2);
  });
  it("stockage indisponible : recharge quand même une fois", () => {
    const casse = { getItem: () => { throw new Error("bloqué"); }, setItem: () => { throw new Error("bloqué"); } };
    const recharger = vi.fn();
    expect(rechargerUneFois(casse, 1, recharger)).toBe(true);
    expect(recharger).toHaveBeenCalledTimes(1);
  });
});
