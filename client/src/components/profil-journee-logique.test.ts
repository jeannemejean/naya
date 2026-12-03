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

import { lireCorrectionProfil, paramsCarteProfil } from "./profil-journee-logique";
import fr from "../locales/fr";
import en from "../locales/en";

describe("carte « je range la … » (lot e)", () => {
  it("lit des arguments valides, refuse le reste", () => {
    expect(lireCorrectionProfil({ nature: "creation", moment: "apres_midi", n: 9, total: 10 })).toEqual({ nature: "creation", moment: "apres_midi", n: 9, total: 10 });
    expect(lireCorrectionProfil({ nature: "sport", moment: "matin", n: 9, total: 10 })).toBeNull();
    expect(lireCorrectionProfil({ nature: "creation", moment: "soir", n: 9, total: 10 })).toBeNull();
    expect(lireCorrectionProfil(null)).toBeNull();
  });
  it("paramètres du texte : nature et moment en toutes lettres", () => {
    const t = (k: string) => `[${k}]`;
    expect(paramsCarteProfil({ nature: "creation", moment: "apres_midi", n: 9, total: 10 }, t)).toEqual({
      nature: "[profilJournee.articles.creation]", moment: "[profilJournee.momentsPhrase.apres_midi]", n: 9, total: 10,
    });
  });
  it("fr et en ont les clés de la carte", () => {
    for (const l of [fr, en] as any[]) {
      expect(Object.keys(l.profilJournee.proposition).sort()).toEqual(["accepter", "erreur", "refuser", "texte"]);
      expect(Object.keys(l.profilJournee.articles).sort()).toEqual(["admin", "creation", "prospection", "reflexion"]);
      expect(Object.keys(l.profilJournee.momentsPhrase).sort()).toEqual(["apres_midi", "matin"]);
    }
  });
});
