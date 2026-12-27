import { describe, expect, it } from "vitest";
import { validerArret, validerBut } from "./valider";

const but = { but: "Signer 3 clients", mesure: "clients" as const, unite: "", cible: 3, valeur: 0, echeance: "2027-03-31", aujourdhui: "2027-01-22" };

describe("validerBut", () => {
  it("complet : rien à dire", () => expect(validerBut(but)).toBeNull());
  it.each([
    [{ but: "  " }, "but_vide"], [{ mesure: null }, "mesure_manque"], [{ mesure: "main" as const, unite: " " }, "unite_manque"],
    [{ cible: null }, "cible_manque"], [{ cible: 0 }, "cible_manque"], [{ cible: Number.NaN }, "cible_manque"],
    [{ mesure: "abonnes:12" as const, cible: 1200, valeur: 1240 }, "cible_atteinte"], [{ cible: 3, valeur: 3 }, "cible_atteinte"],
    [{ echeance: null }, "date_manque"], [{ echeance: "2027-01-22" }, "date_passee"], [{ echeance: "2026-12-01" }, "date_passee"],
  ])("%o : %s", (o, code) => expect(validerBut({ ...but, ...o })).toBe(code));
  it("un chiffre encore inconnu ne bloque pas", () => expect(validerBut({ ...but, valeur: null })).toBeNull());
});

describe("validerArret", () => {
  const o = { aujourdhui: "2027-01-22", echeance: "2027-03-31", mesure: "clients" as const, cible: 3 };
  it("dans la période, avec un seuil : rien à dire", () => {
    expect(validerArret({ date: "2027-02-15", mesure: "rendez_vous", seuil: 3 }, o)).toBeNull();
    expect(validerArret(null, o)).toBeNull();
  });
  it("date passée, après la fin, seuil vide, ou plus haut que le but", () => {
    expect(validerArret({ date: "2027-01-22", mesure: "rendez_vous", seuil: 3 }, o)).toBe("arret_date");
    expect(validerArret({ date: "2027-04-01", mesure: "rendez_vous", seuil: 3 }, o)).toBe("arret_date");
    expect(validerArret({ date: "2027-02-15", mesure: "rendez_vous", seuil: 0 }, o)).toBe("arret_seuil");
    expect(validerArret({ date: "2027-02-15", mesure: "clients", seuil: 4 }, o)).toBe("arret_seuil");
  });
});
