import { describe, expect, it } from "vitest";
import { projetDuDepot } from "./projet-depot";

describe("projet d'un dépôt", () => {
  it("la tâche d'abord, puis le projet demandé (page Déposer), puis la marque active", () => {
    expect(projetDuDepot({ projetTache: 4, projetDemande: 9, projetActif: 1 })).toBe(4);
    expect(projetDuDepot({ projetTache: null, projetDemande: 9, projetActif: 1 })).toBe(9);
    expect(projetDuDepot({ projetTache: null, projetDemande: null, projetActif: 1 })).toBe(1);
    expect(projetDuDepot({ projetTache: null, projetDemande: undefined, projetActif: null })).toBeNull();
  });
  it("un projet demandé mal formé est ignoré", () => {
    expect(projetDuDepot({ projetTache: null, projetDemande: "9; drop" as any, projetActif: 1 })).toBe(1);
    expect(projetDuDepot({ projetTache: null, projetDemande: -3, projetActif: 1 })).toBe(1);
  });
});
