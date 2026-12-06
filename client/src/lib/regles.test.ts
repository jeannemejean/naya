import { describe, it, expect } from "vitest";
import { lignesCochees, texteProposition } from "./regles";

describe("lignesCochees", () => {
  it("les indices des règles cochées", () => {
    expect(lignesCochees([true, false, true])).toEqual([0, 2]);
    expect(lignesCochees([])).toEqual([]);
  });
});

describe("texteProposition", () => {
  it("le texte proposé et, s'il y en a une, la règle remplacée", () => {
    expect(texteProposition({ changements: [{ libelle: "Règle", avant: null, apres: "Ton direct" }] })).toEqual({ texte: "Ton direct", remplace: null });
    expect(texteProposition({ changements: [{ libelle: "Règle", avant: "Ton neutre", apres: "Ton direct" }] })).toEqual({ texte: "Ton direct", remplace: "Ton neutre" });
    expect(texteProposition({ changements: [] })).toEqual({ texte: "", remplace: null });
  });
});
