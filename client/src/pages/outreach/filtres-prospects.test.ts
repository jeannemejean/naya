import { describe, it, expect } from "vitest";
import { FILTRES, filtreDepuisRecherche, filtrerProspects, idsDepuisRecherche } from "./filtres-prospects";

const P = [{ id: 1 }, { id: 2 }, { id: 3 }, { id: 4 }];
const ETATS = { 1: "a_valider", 2: "en_cours", 3: "a_valider" } as const;

describe("filtrerProspects", () => {
  it("tous : la liste entière, prospect sans état compris", () => {
    expect(filtrerProspects(P, ETATS, "tous")).toEqual(P);
  });
  it("un état : seulement ceux-là", () => {
    expect(filtrerProspects(P, ETATS, "a_valider").map((p) => p.id)).toEqual([1, 3]);
  });
  it("un prospect absent des états n'apparaît que dans « tous »", () => {
    expect(filtrerProspects(P, ETATS, "en_cours").map((p) => p.id)).toEqual([2]);
  });
  it("une liste d'ids (bandeau) l'emporte sur l'état", () => {
    expect(filtrerProspects(P, ETATS, "tous", [4, 2]).map((p) => p.id)).toEqual([2, 4]);
  });
  it("l'ordre des pastilles", () => {
    expect(FILTRES).toEqual(["tous", "a_valider", "prets", "en_cours", "ont_repondu", "termines", "ecartes", "autres"]);
  });
});

describe("filtreDepuisRecherche", () => {
  it("lit ?filtre= et refuse l'inconnu", () => {
    expect(filtreDepuisRecherche("?onglet=prospects&filtre=a_valider")).toBe("a_valider");
    expect(filtreDepuisRecherche("?filtre=nimporte")).toBe("tous");
    expect(filtreDepuisRecherche("")).toBe("tous");
  });
});

describe("idsDepuisRecherche", () => {
  it("lit ?ids=1,2 ; rien sinon", () => {
    expect(idsDepuisRecherche("?onglet=prospects&ids=4,2")).toEqual([4, 2]);
    expect(idsDepuisRecherche("?ids=a,,3")).toEqual([3]);
    expect(idsDepuisRecherche("?onglet=prospects")).toBeUndefined();
  });
});
