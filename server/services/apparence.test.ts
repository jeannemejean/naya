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

describe("assainirPatchPreferences — constats masqués", () => {
  it("garde un objet clé → date, retire le reste", () => {
    expect(assainirPatchPreferences({ constatsMasques: { "format:reel:eviter": "2027-01-05" } }).constatsMasques).toEqual({ "format:reel:eviter": "2027-01-05" });
    expect(assainirPatchPreferences({ constatsMasques: { a: 3 } })).not.toHaveProperty("constatsMasques");
    expect(assainirPatchPreferences({ constatsMasques: ["x"] })).not.toHaveProperty("constatsMasques");
  });
});

describe("assainirPatchPreferences — seuls les réglages de l'utilisatrice passent", () => {
  it("jamais un compte d'envoi, un plafond, une restriction ni une identité venus du navigateur", () => {
    expect(assainirPatchPreferences({
      id: 9, userId: "autre", linkedinUnipileAccountId: "acc", emailUnipileAccountId: "acc",
      aiSpendEur: 0, aiSpendPeriod: "2026-01", linkedinRestrictedAt: null, linkedinRestrictedReason: null,
      linkedinAccountConnectedAt: null, emailAccountConnectedAt: null, comptesDeconnectes: null,
      prospectionSendgridApiKey: "en clair", prospectionSenderEmail: "a@b.c", filConducteurDepuis: null,
      dailyBriefContent: {}, inconnu: 1,
    })).toEqual({});
  });
  it("tout ce que la page Réglages envoie passe ; le verrou du tampon ne peut être que levé", () => {
    const reglages = {
      workDays: "mon,tue", lunchBreakEnabled: true, lunchBreakStart: "12:00", lunchBreakEnd: "14:00",
      workDayStart: "09:00", workDayEnd: "18:00", planningStartDate: null, bufferMin: 10, bufferAdjustedAt: null,
      language: "fr", activeProjectId: 4,
    };
    expect(assainirPatchPreferences(reglages)).toEqual(reglages);
    expect(assainirPatchPreferences({ bufferAdjustedAt: "2099-01-01" })).toEqual({});
  });
});
