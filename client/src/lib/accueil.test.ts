import { describe, it, expect } from "vitest";
import { entreesBarre, lireAccueil } from "./accueil";
import { ESPACES } from "./espaces";

describe("entreesBarre", () => {
  it("v2 : « Bilan » en deuxième position, après l'accueil", () => {
    const e = entreesBarre(ESPACES, true);
    expect(e.map((x) => x.id)).toEqual(["aujourdhui", "bilan", "projets", "creer", "veille", "chiffres"]);
    expect(e[1]).toMatchObject({ id: "bilan", cle: "navigation.bilan", href: "/bilan" });
  });
  it("hors v2 : les espaces tels quels", () => {
    expect(entreesBarre(ESPACES, false).map((x) => x.id)).toEqual(["aujourdhui", "projets", "creer", "veille", "chiffres"]);
  });
});

describe("lireAccueil (revue finale M1)", () => {
  it("une réponse en erreur lève : React Query garde les dernières données au lieu de rebasculer", async () => {
    const f = globalThis.fetch;
    globalThis.fetch = (async () => ({ ok: false, status: 502, json: async () => ({}) })) as any;
    await expect(lireAccueil()).rejects.toThrow();
    globalThis.fetch = f;
  });
});
