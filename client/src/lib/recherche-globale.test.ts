import { describe, expect, it } from "vitest";
import { grouper, voisin, type ResultatRecherche } from "./recherche-globale";

const r = (type: ResultatRecherche["type"], id: number, score: number): ResultatRecherche =>
  ({ type, id, score, titre: "", extrait: "", projet: null, jour: null, url: null });

describe("grouper", () => {
  it("le groupe du meilleur résultat en premier, les vides absents", () => {
    expect(grouper([r("prospect", 1, 2), r("tache", 2, 1)]).map((g) => g.type)).toEqual(["prospect", "tache"]);
  });
  it("à égalité, les tâches d'abord", () => {
    expect(grouper([r("projet", 1, 2), r("tache", 2, 2)]).map((g) => g.type)).toEqual(["tache", "projet"]);
  });
  it("un seul type quand elle le choisit", () => {
    expect(grouper([r("prospect", 1, 2), r("tache", 2, 1)], "tache").map((g) => g.type)).toEqual(["tache"]);
  });
});

describe("voisin", () => {
  it("descend depuis le champ et s'arrête aux bords", () => {
    expect(voisin(-1, 3, 1)).toBe(0);
    expect(voisin(2, 3, 1)).toBe(2);
    expect(voisin(0, 3, -1)).toBe(0);
    expect(voisin(-1, 0, 1)).toBe(-1);
  });
});
