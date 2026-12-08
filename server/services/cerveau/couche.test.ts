import { describe, it, expect } from "vitest";
import { normaliserCouche, VOLUME_DEFAUT } from "./couche";

const ouvre = (iso: string) => { const j = new Date(iso + "T12:00:00Z").getUTCDay(); return j !== 0 && j !== 6; };
const ctx = (o: any = {}) => ({
  aujourdhui: "2026-12-08", echeance: "2027-03-04", joursTravailles: ouvre,
  campagnesExistantes: [{ id: 6, nom: "Saisons, regards, désirs" }], volume: { min: 15, max: 20 }, ...o,
});
const camp = (o: any = {}) => ({ cle: "uk", origine: "nouvelle", nom: "UK", cible: "Mode UK", offre: null, angle: null, marche: "gb", langue: "en", raison: "Sert l'objectif.", vagues: [{ date: "2027-02-15", nombre: 18 }], ...o });

describe("normaliserCouche", () => {
  it("une existante inconnue est retirée", () => {
    const c = normaliserCouche({ campagnes: [camp({ origine: "existante", prospectionCampaignId: 999, cle: "c999" })] }, ctx());
    expect(c.campagnes).toEqual([]);
  });
  it("une existante connue garde son id et sa clé c<id>", () => {
    const c = normaliserCouche({ campagnes: [camp({ origine: "existante", prospectionCampaignId: 6 })] }, ctx());
    expect(c.campagnes[0]).toMatchObject({ prospectionCampaignId: 6, cle: "c6" });
  });
  it("une date passée ou à moins de 7 jours est retirée", () => {
    const c = normaliserCouche({ campagnes: [camp({ vagues: [{ date: "2026-12-10", nombre: 15 }, { date: "2026-12-15", nombre: 15 }] })] }, ctx());
    expect(c.campagnes[0].vagues.map((v) => v.date)).toEqual(["2026-12-15"]);
  });
  it("une date après l'échéance est retirée", () => {
    const c = normaliserCouche({ campagnes: [camp({ vagues: [{ date: "2027-03-10", nombre: 15 }] })] }, ctx());
    expect(c.campagnes[0].vagues).toEqual([]);
  });
  it("un samedi devient le lundi suivant", () => {
    const c = normaliserCouche({ campagnes: [camp({ vagues: [{ date: "2027-02-13", nombre: 15 }] })] }, ctx());
    expect(c.campagnes[0].vagues[0].date).toBe("2027-02-15");
  });
  it("deux vagues la même semaine : la première seulement", () => {
    const c = normaliserCouche({ campagnes: [camp({ vagues: [{ date: "2027-02-15", nombre: 15 }, { date: "2027-02-17", nombre: 15 }] })] }, ctx());
    expect(c.campagnes[0].vagues.map((v) => v.date)).toEqual(["2027-02-15"]);
  });
  it("une piste n'a jamais de vague ni d'id", () => {
    const c = normaliserCouche({ campagnes: [camp({ origine: "piste", prospectionCampaignId: 6 })] }, ctx());
    expect(c.campagnes[0]).toMatchObject({ origine: "piste", vagues: [], prospectionCampaignId: null });
  });
  it("le nombre suit la cadence du levier (15-20), 15 par défaut", () => {
    const n = (v: number, volume: any) => normaliserCouche({ campagnes: [camp({ vagues: [{ date: "2027-02-15", nombre: v }] })] }, ctx({ volume })).campagnes[0].vagues[0].nombre;
    expect(n(50, { min: 15, max: 20 })).toBe(20);
    expect(n(3, { min: 15, max: 20 })).toBe(15);
    expect(n(50, null)).toBe(VOLUME_DEFAUT);
  });
  it("sans raison : campagne retirée", () => expect(normaliserCouche({ campagnes: [camp({ raison: " " })] }, ctx()).campagnes).toEqual([]));
  it("langue DE devient null, marché gb devient GB", () => {
    expect(normaliserCouche({ campagnes: [camp({ langue: "de" })] }, ctx()).campagnes[0]).toMatchObject({ langue: null, marche: "GB" });
  });
  it("doublons de clé : le premier gardé", () => {
    expect(normaliserCouche({ campagnes: [camp(), camp({ nom: "Autre" })] }, ctx()).campagnes.map((c) => c.nom)).toEqual(["UK"]);
  });
  it("entrée illisible : couche vide", () => expect(normaliserCouche("x", ctx()).campagnes).toEqual([]));
});
