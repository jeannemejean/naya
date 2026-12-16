import { describe, expect, it } from "vitest";
import i18next from "i18next";
import fr from "@/locales/fr";
import { raisonRefusTache } from "./refus-tache";

const i18n = i18next.createInstance();
await i18n.init({ lng: "fr", resources: { fr: { translation: fr } }, interpolation: { escapeValue: false } });

const dit = (corps: string) => raisonRefusTache(i18n.getFixedT("fr"), new Error(corps));

describe("un geste refusé sur une tâche dit pourquoi", () => {
  it("poser une tâche un samedi : le planning affichait « 400: {\"message\":\"Saturday is not one of your work days.\"} »", () => {
    expect(dit('400: {"message":"Saturday is not one of your work days."}')).toBe("Ce jour n'est pas un de tes jours travaillés : choisis-en un autre.");
  });
  it("cocher une étape dont la précédente n'est pas faite : on nomme la précédente", () => {
    expect(dit('409: {"message":"task_locked","bloqueePar":[{"id":3,"titre":"Valider le devis"}]}')).toBe("D'abord : Valider le devis.");
  });
  it("un créneau régulier déjà posé ce jour-là", () => {
    expect(dit('409: {"message":"ritual_already_that_day"}')).toBe("Ce créneau régulier existe déjà ce jour-là : choisis un autre jour.");
  });
  it("le reste : une phrase, jamais le message brut", () => {
    for (const m of ['500: {"message":"Failed to update task"}', "Failed to fetch", "409: pas du json", '409: {"message":"task_locked"}']) {
      expect(dit(m)).toBe("Échec de la mise à jour de la tâche.");
    }
  });
});
