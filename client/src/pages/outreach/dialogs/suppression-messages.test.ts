import { describe, it, expect } from "vitest";
import {
  messagesSuppression, lotsDe, LOT_SUPPRESSION, urlSuppressionCampagne, issueSuppressionCampagneDepuisErreur, messageSuppressionCampagne,
} from "./suppression-messages";

describe("messagesSuppression", () => {
  it("un prospect supprimé", () => {
    expect(messagesSuppression({ supprimes: 1, refuses: [] })).toEqual([{ cle: "outreach.suppression.succesUn", count: 1 }]);
  });
  it("plusieurs, avec refus comptés par raison", () => {
    expect(messagesSuppression({
      supprimes: 3,
      refuses: [{ id: 1, raison: "envoi_en_cours" }, { id: 2, raison: "introuvable" }, { id: 4, raison: "introuvable" }, { id: 5, raison: "erreur" }],
    })).toEqual([
      { cle: "outreach.suppression.succesPlusieurs", count: 3 },
      { cle: "outreach.suppression.envoiEnCours", count: 1, erreur: true },
      { cle: "outreach.suppression.introuvables", count: 2, erreur: true },
      { cle: "outreach.suppression.erreur", count: 1, erreur: true },
    ]);
  });
  it("rien supprimé, tout refusé : pas de message de succès", () => {
    expect(messagesSuppression({ supprimes: 0, refuses: [{ id: 1, raison: "envoi_en_cours" }] }).map((m) => m.cle))
      .toEqual(["outreach.suppression.envoiEnCours"]);
  });
});

describe("lotsDe (sélection > 100 prospects)", () => {
  it("lots de 100 au plus, dans l'ordre, rien de perdu", () => {
    const ids = Array.from({ length: 250 }, (_, i) => i + 1);
    const lots = lotsDe(ids);
    expect(LOT_SUPPRESSION).toBe(100);
    expect(lots.map((l) => l.length)).toEqual([100, 100, 50]);
    expect(lots.flat()).toEqual(ids);
    expect(lotsDe([])).toEqual([]);
  });
});

describe("suppression d'une campagne de prospection", () => {
  it("adresse : prospects archivés par défaut, supprimés si la case est cochée", () => {
    expect(urlSuppressionCampagne(7, false)).toBe("/api/prospection/campaigns/7");
    expect(urlSuppressionCampagne(7, true)).toBe("/api/prospection/campaigns/7?prospects=supprimer");
  });

  it("refus du serveur (409) : des prospects restent, la campagne est gardée", () => {
    const e = new Error('409: {"message":"prospects_restants","supprimes":2,"refuses":[{"id":154,"raison":"envoi_en_cours"}]}');
    expect(issueSuppressionCampagneDepuisErreur(e)).toEqual({
      ok: false, raison: "prospects_restants", supprimes: 2, refuses: [{ id: 154, raison: "envoi_en_cours" }],
    });
    expect(issueSuppressionCampagneDepuisErreur(new Error('500: {"message":"delete_failed"}'))).toEqual({ ok: false, raison: "echec" });
    expect(issueSuppressionCampagneDepuisErreur(new Error("Failed to fetch"))).toEqual({ ok: false, raison: "echec" });
  });

  it("ce qu'elle lit après coup", () => {
    expect(messageSuppressionCampagne({ ok: true, prospects: "archives" }))
      .toEqual({ cle: "outreach.suppressionCampagne.succesArchives", count: 0 });
    expect(messageSuppressionCampagne({ ok: true, prospects: "supprimes", supprimes: 3, bloques: 0 }))
      .toEqual({ cle: "outreach.suppressionCampagne.succesSupprimes", count: 3 });
    expect(messageSuppressionCampagne({ ok: false, raison: "prospects_restants", supprimes: 2, refuses: [{ id: 154, raison: "envoi_en_cours" }] }))
      .toEqual({ cle: "outreach.suppressionCampagne.restants", count: 1, erreur: true });
    expect(messageSuppressionCampagne({ ok: false, raison: "echec" }))
      .toEqual({ cle: "outreach.suppressionCampagne.erreur", count: 0, erreur: true });
  });
});

describe("textes de la suppression d'une campagne : ils disent ce qui reste vraiment", () => {
  it("archivés : leurs conversations restent dans Réponses ; refus : la campagne reste en pause ; compte illisible : dit", async () => {
    const fr = (await import("@/locales/fr")).default as any;
    const en = (await import("@/locales/en")).default as any;
    expect(fr.outreach.suppressionCampagne.archives_other).toContain("Réponses");
    expect(fr.outreach.suppressionCampagne.archives_one).toContain("Réponses");
    expect(en.outreach.suppressionCampagne.archives_other).toContain("Replies");
    expect(fr.outreach.suppressionCampagne.restants).toContain("en pause");
    expect(en.outreach.suppressionCampagne.restants).toContain("paused");
    expect(fr.outreach.suppressionCampagne.comptageErreur).toBeTruthy();
    expect(en.outreach.suppressionCampagne.comptageErreur).toBeTruthy();
  });
});
