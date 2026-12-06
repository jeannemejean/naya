import { describe, it, expect } from "vitest";
import { CARTES_PAR_DEFAUT, CLES_CARTES, choixAccueilValide } from "./accueil";

describe("choixAccueilValide", () => {
  it("trois cartes connues et distinctes, favori nul ou complet", () => {
    expect(choixAccueilValide({ cartes: ["taches_semaine", "rendez_vous", "taux_reponse"], favori: null })).toBe(true);
    expect(choixAccueilValide({ cartes: ["taches_semaine", "rendez_vous", "taux_reponse"], favori: { projectId: 16, reseau: "instagram" } })).toBe(true);
    expect(choixAccueilValide({ cartes: ["taches_semaine", "rendez_vous"], favori: null })).toBe(false);
    expect(choixAccueilValide({ cartes: ["taches_semaine", "taches_semaine", "taux_reponse"], favori: null })).toBe(false);
    expect(choixAccueilValide({ cartes: ["taches_semaine", "rendez_vous", "x"], favori: null })).toBe(false);
    expect(choixAccueilValide({ cartes: ["taches_semaine", "rendez_vous", "taux_reponse"], favori: { projectId: 0, reseau: "instagram" } })).toBe(false);
    expect(choixAccueilValide({ cartes: ["taches_semaine", "rendez_vous", "taux_reponse"], favori: { projectId: 3, reseau: "" } })).toBe(false);
    expect(choixAccueilValide(null)).toBe(false);
  });
  it("les cartes par défaut sont connues", () => {
    expect(CARTES_PAR_DEFAUT).toEqual(["abonnes_gagnes", "taches_semaine", "prospects_interesses"]);
    expect(CARTES_PAR_DEFAUT.every((c) => CLES_CARTES.includes(c))).toBe(true);
  });
});
