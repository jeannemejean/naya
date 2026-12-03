import { describe, it, expect } from "vitest";
import { natureDe, fenetreDu, schemaProfilJournee } from "./profil-journee";
import { assainirPatchPreferences } from "../server/services/apparence";

describe("natureDe", () => {
  it.each([
    [{ source: "prospection" }, "prospection"], [{ source: "relance_prospect" }, "prospection"],
    [{ type: "outreach" }, "prospection"], [{ taskEnergyType: "social" }, "prospection"],
    [{ taskEnergyType: "creative" }, "creation"], [{ type: "content", taskEnergyType: "execution" }, "creation"],
    [{ taskEnergyType: "deep_work" }, "reflexion"],
    [{ taskEnergyType: "admin" }, "admin"], [{ taskEnergyType: "logistics" }, "admin"], [{ type: "admin" }, "admin"],
    [{ type: "planning" }, null],
    [{ type: "outreach", taskEnergyType: "creative" }, "prospection"],
  ])("%j → %s", (t, n) => expect(natureDe(t as any)).toBe(n));
});

describe("fenetreDu", () => {
  const j = { debut: 540, fin: 1080, dejeunerDebut: 720, dejeunerFin: 780, dejeuner: true };
  it("avec déjeuner", () => {
    expect(fenetreDu("matin", j)).toEqual({ debut: 540, fin: 720 });
    expect(fenetreDu("apres_midi", j)).toEqual({ debut: 780, fin: 1080 });
    expect(fenetreDu("indifferent", j)).toEqual({ debut: 540, fin: 1080 });
  });
  it("sans déjeuner : frontière au début du déjeuner, sans trou", () => {
    expect(fenetreDu("matin", { ...j, dejeuner: false })).toEqual({ debut: 540, fin: 720 });
    expect(fenetreDu("apres_midi", { ...j, dejeuner: false })).toEqual({ debut: 720, fin: 1080 });
  });
});

describe("schemaProfilJournee", () => {
  it("retire les clés inconnues", () => expect(schemaProfilJournee.parse({ prospection: "matin", inconnu: "x" })).toEqual({ prospection: "matin" }));
  it("refuse un moment inconnu", () => expect(schemaProfilJournee.safeParse({ creation: "soir" }).success).toBe(false));
});

describe("assainirPatchPreferences / profilJournee", () => {
  it("garde un profil valide", () => expect(assainirPatchPreferences({ profilJournee: { prospection: "matin" } })).toEqual({ profilJournee: { prospection: "matin" } }));
  it("écarte un profil invalide", () => expect(assainirPatchPreferences({ profilJournee: { prospection: "nuit" } })).toEqual({}));
});
