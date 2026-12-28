import { describe, expect, it } from "vitest";
import { ditLeJour, estRaisonSalon, raisonSalon, type SalonDeRetenue } from "./retenue";

const salon = (s: Partial<SalonDeRetenue> = {}): SalonDeRetenue => ({ nom: "Who's Next", statut: "suivi", jours: ["2027-01-16"], debut: "2027-01-16", fin: "2027-01-18", changement: null, ...s });
const deplace = salon({ jours: ["2027-01-17"], changement: { genre: "jour", le: "2027-01-05T09:00:00Z", anciens: ["2027-01-16"] } });
const o = { premierContact: true, aujourdhui: "2027-01-06" };
const TEXTE = "Bonjour Léa, je serai à Who's Next le samedi 16 janvier. On s'y croise ?";

describe("un texte dit-il ce jour ?", () => {
  it("dans toutes les écritures courantes, en français et en anglais", () => {
    for (const t of ["samedi 16 janvier", "le 16 janvier", "samedi 16", "sam. 16", "le 16/01", "Saturday 16 January", "January 16th", "on the 16th", "Saturday the 16th", "Sat 16 Jan", "samedi"]) expect([t, ditLeJour(`Je passe ${t}, à bientôt`, "2027-01-16")]).toEqual([t, true]);
  });
  it("pas un autre jour, ni un nombre sans rapport", () => {
    for (const t of ["dimanche 17 janvier", "le 6 janvier", "116 marques", "16 idées", "hall 16", "January 17th", "16 février"]) expect([t, ditLeJour(`Je passe ${t}`, "2027-01-16")]).toEqual([t, false]);
  });
});

describe("retenir un message juste avant l'envoi", () => {
  it("un salon suivi, à venir : le message part", () => {
    expect(raisonSalon(TEXTE, [salon()], o)).toBeNull();
  });
  it("elle n'y va plus : tout message qui le nomme est retenu, relance comprise", () => {
    const s = [salon({ statut: "annule", changement: { genre: "annulation", le: "2027-01-05T09:00:00Z", anciens: ["2027-01-16"] } })];
    expect(raisonSalon(TEXTE, s, { ...o, premierContact: false })).toMatch(/Tu ne vas plus à Who's Next/);
    expect(raisonSalon("Bonjour Léa, une idée pour ta marque.", s, o)).toBeNull();
  });
  it("le jour a changé : l'ancien jour est retenu, le nouveau part", () => {
    expect(raisonSalon(TEXTE, [deplace], o)).toMatch(/samedi 16 janvier/);
    expect(raisonSalon("Je serai à Who's Next le dimanche 17 janvier.", [deplace], o)).toBeNull();
    expect(raisonSalon("Je serai à Who's Next, on s'y voit ?", [deplace], o)).toBeNull();
    expect(raisonSalon("Je t'appelle le samedi 16 janvier ?", [deplace], o)).toBeNull();
  });
  it("salon passé : un premier contact qui l'annonce encore est retenu, une relance part", () => {
    expect(raisonSalon(TEXTE, [salon()], { premierContact: true, aujourdhui: "2027-01-17" })).toMatch(/est passé/);
    expect(raisonSalon(TEXTE, [salon()], { premierContact: false, aujourdhui: "2027-01-17" })).toBeNull();
    expect(raisonSalon(TEXTE, [salon()], { premierContact: true, aujourdhui: "2027-01-16" })).toBeNull();
  });
  it("une proposition pas encore validée ne retient que le salon passé ; une écartée, rien", () => {
    expect(raisonSalon(TEXTE, [salon({ statut: "propose" })], { premierContact: true, aujourdhui: "2027-01-20" })).toMatch(/est passé/);
    expect(raisonSalon(TEXTE, [salon({ statut: "ecarte" })], { premierContact: true, aujourdhui: "2027-01-20" })).toBeNull();
  });
  it("un autre salon, ou une autre édition à venir, ne retient rien", () => {
    expect(raisonSalon("Je serai à Maison&Objet", [salon({ statut: "annule" })], o)).toBeNull();
    const septembre = salon({ jours: ["2027-09-04"], debut: "2027-09-04", fin: "2027-09-06" });
    expect(raisonSalon("Je serai à Who's Next en septembre", [salon(), septembre], { premierContact: true, aujourdhui: "2027-08-20" })).toBeNull();
  });
});

describe("reprendre après correction", () => {
  it("reconnaît ses propres raisons, pas les autres", () => {
    expect(estRaisonSalon(raisonSalon(TEXTE, [deplace], o))).toBe(true);
    expect(estRaisonSalon("Ce prospect n'est plus validé : séquence en pause, rien n'est envoyé.")).toBe(false);
    expect(estRaisonSalon(null)).toBe(false);
  });
});
