import { describe, it, expect } from "vitest";
import { estRegleConditionnelle } from "./lire-capture";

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
