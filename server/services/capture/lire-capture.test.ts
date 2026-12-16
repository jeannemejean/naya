import { describe, it, expect } from "vitest";
import { echeanceDepuisTexte, estRegleConditionnelle } from "./lire-capture";

// Une capture reconnue comme « règle » ne devient PAS une tâche : elle attend une condition.
describe("estRegleConditionnelle", () => {
  it.each([
    "Quand Hugo signe le devis, préparer l'onboarding",
    "Si le client valide, envoyer la facture",
    "Dès que le site est en ligne, prévenir la presse",
    "Envoyer la facture dès que le devis est signé",
    "Après la signature, lancer la production",
    "When the first client signs, create the welcome pack",
    "Si Paul dit oui, vérifier si la salle est libre",
  ])("règle : %s", (t) => expect(estRegleConditionnelle(t)).toBe(true));

  it.each([
    "Appeler Julie cet après-midi",
    "Appeler Julie cet après midi",
    "Relancer l'imprimeur après-demain",
    "Passer à la poste après 14h",
    "Rappeler le comptable après le déjeuner",
    "Vérifier si le virement est arrivé",
    "Demander à Paul si le devis lui convient",
    "Envoyer le mail à Léa demain si possible",
    "Imprimer deux exemplaires si besoin",
    "Publier quand même le Reel",
    "Et si on faisait un podcast",
    "Quand est-ce que je relance Paul ?",
    "D'après Paul, le logo est trop petit",
    "Check if the invoice was paid",
    "Call the printer after 2pm",
    "Acheter du papier",
  ])("pas une règle : %s", (t) => expect(estRegleConditionnelle(t)).toBe(false));
});

// Mercredi 16 décembre 2026. L'échéance d'une tâche capturée n'était lue qu'en anglais
// (« tomorrow », « by friday ») : « Rappeler Paul vendredi » tombait aujourd'hui.
describe("echeanceDepuisTexte", () => {
  const JOUR = "2026-12-16";
  it.each([
    ["Appeler Marie", "2026-12-16"],
    ["Appeler Marie cet après-midi", "2026-12-16"],
    ["Appeler Marie demain", "2026-12-17"],
    ["Appeler Marie après-demain", "2026-12-18"],
    ["Rappeler Paul vendredi", "2026-12-18"],
    ["Envoyer le devis d'ici vendredi", "2026-12-18"],
    ["Rappeler Paul mardi", "2026-12-22"],
    ["Rappeler Paul mercredi", "2026-12-23"],
    ["Rappeler Paul lundi prochain", "2026-12-21"],
    ["Payer l'imprimeur cette semaine", "2026-12-18"],
    ["Préparer le bilan la semaine prochaine", "2026-12-21"],
    ["Relancer dans 3 jours", "2026-12-19"],
    ["Relancer dans deux semaines", "2026-12-30"],
    ["Rendre le dossier le 22 décembre", "2026-12-22"],
    ["Rendre le dossier avant le 3 janvier", "2027-01-03"],
    ["Déposer la demande le 22/12", "2026-12-22"],
    ["Call Marie tomorrow", "2026-12-17"],
    ["Send the quote by friday", "2026-12-18"],
    ["Finish this week", "2026-12-18"],
  ])("%s : %s", (texte, jour) => expect(echeanceDepuisTexte(texte, JOUR)).toBe(jour));

  it("un samedi, « cette semaine » ne remonte pas au vendredi passé", () => {
    expect(echeanceDepuisTexte("payer l'imprimeur cette semaine", "2026-12-19")).toBe("2026-12-19");
  });
  it("une date impossible ou un simple nombre ne compte pas", () => {
    expect(echeanceDepuisTexte("Rendre le dossier le 31 février", JOUR)).toBe(JOUR);
    expect(echeanceDepuisTexte("Commander 12 mars au chocolat", JOUR)).toBe(JOUR);
  });
});
