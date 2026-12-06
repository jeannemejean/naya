import { describe, it, expect } from "vitest";
import { assainirPatchPreferences } from "./apparence";

describe("assainirPatchPreferences", () => {
  it("normalise une apparence malformée", () =>
    expect(assainirPatchPreferences({ apparence: { saison: "noel", decor: "oui" } })).toEqual({ apparence: { saison: "auto", decor: true } }));
  it("laisse passer les autres champs sans les toucher", () =>
    expect(assainirPatchPreferences({ timezone: "Europe/Paris" })).toEqual({ timezone: "Europe/Paris" }));
  it("garde une apparence valide", () =>
    expect(assainirPatchPreferences({ apparence: { saison: "hiver", decor: false } })).toEqual({ apparence: { saison: "hiver", decor: false } }));
  it.each([null, "x", 42])("corps %j → objet vide", (c) => expect(assainirPatchPreferences(c)).toEqual({}));
});

describe("assainirPatchPreferences — choix de l'accueil", () => {
  it("garde un choix valide, retire un choix invalide", () => {
    const ok = { cartes: ["taches_semaine", "rendez_vous", "taux_reponse"], favori: null };
    expect(assainirPatchPreferences({ accueil: ok }).accueil).toEqual(ok);
    expect(assainirPatchPreferences({ accueil: { cartes: ["x"] } })).not.toHaveProperty("accueil");
    expect(assainirPatchPreferences({ accueil: null }).accueil).toBeNull();
  });
});
