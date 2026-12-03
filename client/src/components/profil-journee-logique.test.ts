import { describe, it, expect } from "vitest";
import { changerMoment, doitDemanderProfil } from "./profil-journee-logique";

describe("profil de journée (client)", () => {
  it("changerMoment ne touche qu'une nature", () => {
    expect(changerMoment({ creation: "apres_midi" }, "prospection", "matin")).toEqual({ creation: "apres_midi", prospection: "matin" });
  });
  it("la question n'est posée qu'une fois, et seulement si le placement est actif", () => {
    expect(doitDemanderProfil({ placementActif: true, profilJournee: null })).toBe(true);
    expect(doitDemanderProfil({ placementActif: true })).toBe(true);
    expect(doitDemanderProfil({ placementActif: true, profilJournee: {} })).toBe(false);
    expect(doitDemanderProfil({ placementActif: false, profilJournee: null })).toBe(false);
    expect(doitDemanderProfil(undefined)).toBe(false);
  });
});
