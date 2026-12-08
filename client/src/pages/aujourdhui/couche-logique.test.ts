import { describe, it, expect } from "vitest";
import { etiquette, vaguesLisibles, lignesParDefaut, basculerLigne, type CoucheVue } from "./couche-logique";

const couche: CoucheVue = { proposeeLe: "2026-12-08", campagnes: [
  { cle: "c6", origine: "existante", prospectionCampaignId: 6, nom: "Saisons", cible: null, offre: null, angle: null, marche: null, langue: null, raison: "R", vagues: [] },
  { cle: "uk", origine: "nouvelle", prospectionCampaignId: null, nom: "UK", cible: null, offre: null, angle: null, marche: "GB", langue: "en", raison: "R", vagues: [{ date: "2027-02-15", nombre: 15 }] },
  { cle: "be", origine: "piste", prospectionCampaignId: null, nom: "BE", cible: null, offre: null, angle: null, marche: null, langue: null, raison: "R", vagues: [] },
] };

describe("couche-logique", () => {
  it("etiquette par origine", () => {
    expect(etiquette("existante")).toBe("cerveauCouche.rattachee");
    expect(etiquette("nouvelle")).toBe("cerveauCouche.nouvelle");
    expect(etiquette("piste")).toBe("cerveauCouche.piste");
  });
  it("vaguesLisibles en fr et en", () => {
    expect(vaguesLisibles([{ date: "2027-02-15", nombre: 15 }], "fr")).toEqual([{ date: "15 févr.", nombre: 15 }]);
    expect(vaguesLisibles([{ date: "2027-02-15", nombre: 15 }], "en")).toEqual([{ date: "Feb 15", nombre: 15 }]);
  });
  it("lignesParDefaut : toutes cochées", () => expect([...lignesParDefaut(couche)]).toEqual([0, 1, 2]));
  it("basculerLigne retire puis remet", () => {
    const a = basculerLigne(new Set([0, 1, 2]), 1);
    expect([...a]).toEqual([0, 2]);
    expect([...basculerLigne(a, 1)].sort()).toEqual([0, 1, 2]);
  });
});
