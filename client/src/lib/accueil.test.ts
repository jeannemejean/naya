import { describe, it, expect } from "vitest";
import { entreesBarre } from "./accueil";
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
