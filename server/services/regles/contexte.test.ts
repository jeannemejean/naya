import { describe, it, expect, vi } from "vitest";
import { sectionReglesPour } from "./contexte";
import type { Regle } from "./pur";

const regles: Regle[] = [
  { id: 1, projectId: 16, texte: "1 à 2 reels par semaine", sens: "suivre", source: "reprise" },
  { id: 2, projectId: null, texte: "Le ton corporate", sens: "eviter", source: "note" },
];

describe("sectionReglesPour", () => {
  it("interrupteur coupé : vide, sans lecture", async () => {
    const lire = vi.fn();
    expect(await sectionReglesPour("u", 16, { actif: () => false, lire })).toBe("");
    expect(lire).not.toHaveBeenCalled();
  });
  it("interrupteur actif : la section des règles", async () => {
    const s = await sectionReglesPour("u", 16, { actif: () => true, lire: async () => regles });
    expect(s).toContain("[R1]");
    expect(s).toContain("[R2]");
  });
  it("erreur de lecture : vide, l'écriture continue", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await sectionReglesPour("u", 16, { actif: () => true, lire: async () => { throw new Error("db"); } })).toBe("");
    err.mockRestore();
  });
  it("sans projet : lit les règles de toutes les marques", async () => {
    const lire = vi.fn(async () => []);
    await sectionReglesPour("u", null, { actif: () => true, lire });
    expect(lire).toHaveBeenCalledWith("u", null);
  });
});
