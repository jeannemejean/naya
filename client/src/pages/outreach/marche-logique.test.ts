import { describe, expect, it } from "vitest";
import { lireMarche } from "./marche-logique";

describe("lireMarche", () => {
  it("deux lettres → code en majuscules ; vide → null ; autre → invalide", () => {
    expect(lireMarche("gb")).toEqual({ ok: true, marche: "GB" });
    expect(lireMarche("  ")).toEqual({ ok: true, marche: null });
    expect(lireMarche("G1")).toEqual({ ok: false });
    expect(lireMarche("G")).toEqual({ ok: false });
  });
});
