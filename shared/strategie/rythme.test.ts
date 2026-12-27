import { describe, expect, it } from "vitest";
import { arretPropose, chiffreAttendu, departDeBarre, partDeBarre, rythmeNecessaire, seuilPropose } from "./rythme";
import { jourPlus } from "./jours";

describe("rythmeNecessaire", () => {
  it("760 abonnés en 20 semaines : 38 par semaine", () => {
    expect(rythmeNecessaire({ valeur: 1240, cible: 2000, aujourdhui: "2027-01-25", echeance: jourPlus("2027-01-25", 140) })).toBe(38);
  });
  it("date passée ou du jour : rien à dire", () => {
    expect(rythmeNecessaire({ valeur: 0, cible: 3, aujourdhui: "2027-01-25", echeance: "2027-01-24" })).toBeNull();
    expect(rythmeNecessaire({ valeur: 0, cible: 3, aujourdhui: "2027-01-25", echeance: "2027-01-25" })).toBeNull();
  });
  it("cible déjà atteinte : zéro, jamais négatif", () => {
    expect(rythmeNecessaire({ valeur: 2100, cible: 2000, aujourdhui: "2027-01-25", echeance: "2027-06-07" })).toBe(0);
  });
});

describe("arretPropose", () => {
  it("à mi-chemin", () => expect(arretPropose("2027-01-25", "2027-06-07")).toBe("2027-04-01"));
  it("jamais avant quatre semaines", () => expect(arretPropose("2027-01-25", jourPlus("2027-01-25", 35))).toBe(jourPlus("2027-01-25", 28)));
  it("jamais après la fin", () => expect(arretPropose("2027-01-25", jourPlus("2027-01-25", 21))).toBe(jourPlus("2027-01-25", 21)));
});

describe("seuilPropose", () => {
  it("un tiers du chemin à mi-parcours, un nombre entier, jamais au-dessus du but", () => {
    expect(seuilPropose(0, 3)).toBe(1); expect(seuilPropose(1240, 2000)).toBe(1494); expect(seuilPropose(0, 1)).toBe(1); expect(seuilPropose(0, 40)).toBe(14); expect(seuilPropose(0, 0.5)).toBe(0.5);
  });
});

describe("partDeBarre", () => {
  it("part du départ, reste entre 0 et 1", () => {
    expect(partDeBarre(1240, 1620, 2000)).toBe(0.5);
    expect(partDeBarre(1240, 1200, 2000)).toBe(0);
    expect(partDeBarre(0, 5, 3)).toBe(1);
  });
  it("sans division par zéro ni chiffre inventé", () => {
    expect(partDeBarre(5, 5, 5)).toBe(1);
    expect(partDeBarre(0, 2, null)).toBe(0);
    expect(partDeBarre(0, null, 3)).toBe(0);
    expect(partDeBarre(5, 4, 5)).toBe(0);
  });
  it("les chiffres déjà comptés depuis la pose partent de zéro", () => {
    expect(departDeBarre("clients", 4)).toBe(0);
    expect(departDeBarre("rendez_vous", null)).toBe(0);
    expect(departDeBarre("abonnes:12", 1240)).toBe(1240);
    expect(departDeBarre("main", 10)).toBe(10);
  });
});

describe("chiffreAttendu", () => {
  it("dès le vendredi, si rien n'a été donné depuis le lundi", () => {
    expect(chiffreAttendu([], "2027-01-21")).toBe(false); // jeudi
    expect(chiffreAttendu([], "2027-01-22")).toBe(true);
    expect(chiffreAttendu([{ jour: "2027-01-18" }], "2027-01-24")).toBe(false);
    expect(chiffreAttendu([{ jour: "2027-01-17" }], "2027-01-24")).toBe(true);
  });
});
