import { describe, it, expect } from "vitest";
import { scoreFinal, choisirRelais, aArchiver, jourDeLaQuestion, type Candidat } from "./choisir";

const semaine = (iso: string) => { const j = new Date(iso + "T12:00:00Z").getUTCDay(); return j !== 0 && j !== 6; };
const c = (o: Partial<Candidat> = {}): Candidat => ({
  cle: "m1", instagramUrl: "https://www.instagram.com/p/x/", linkedinUrn: "urn:li:share:1", publieLe: "2026-12-07", forme: null,
  scoreIa: 5, raison: "R", procheVague: false, interactionsIg: null, medianeIg: null, ...o,
});

describe("choisir les relais", () => {
  it("un regard proche d'une vague passe devant", () => {
    const r = choisirRelais([c({ cle: "m1", scoreIa: 6 }), c({ cle: "m2", scoreIa: 5, forme: "regard", procheVague: true })], 0);
    expect(r.map((x) => x.cle)).toEqual(["m2", "m1"]);
    expect(scoreFinal(c({ scoreIa: 5, forme: "regard", procheVague: true }))).toBe(7);
  });
  it("le chiffre Instagram absent ne pénalise pas, un bon chiffre ajoute 1", () => {
    expect(scoreFinal(c({ scoreIa: 6 }))).toBe(6);
    expect(scoreFinal(c({ scoreIa: 6, interactionsIg: 30, medianeIg: 20 }))).toBe(7);
    expect(scoreFinal(c({ scoreIa: 6, interactionsIg: 10, medianeIg: 20 }))).toBe(6);
  });
  it("plafonné à 10", () => expect(scoreFinal(c({ scoreIa: 10, forme: "regard", procheVague: true }))).toBe(10));
  it("sous le seuil : rien, une semaine vide est normale", () => expect(choisirRelais([c({ scoreIa: 4 })], 0)).toEqual([]));
  it("déjà 1 cette semaine : 1 seul de plus", () => {
    expect(choisirRelais([c({ cle: "m1", scoreIa: 8 }), c({ cle: "m2", scoreIa: 7 })], 1).map((x) => x.cle)).toEqual(["m1"]);
    expect(choisirRelais([c({ scoreIa: 9 })], 2)).toEqual([]);
  });
  it("ni URN LinkedIn ni Instagram : écarté", () => expect(choisirRelais([c({ scoreIa: 9, linkedinUrn: null, instagramUrl: null })], 0)).toEqual([]));
  it("lundi → question mercredi ; vendredi → mardi", () => {
    expect(jourDeLaQuestion("2026-12-07", semaine)).toBe("2026-12-09");
    expect(jourDeLaQuestion("2026-12-11", semaine)).toBe("2026-12-15");
  });
  it("archive après 5 jours ouvrés, pas avant", () => {
    expect(aArchiver("2026-12-07", "2026-12-14", semaine)).toBe(false); // 5 jours ouvrés
    expect(aArchiver("2026-12-07", "2026-12-15", semaine)).toBe(true);
  });
});
