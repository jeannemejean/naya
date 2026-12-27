import { describe, expect, it } from "vitest";
import { etatStrategie, type EntreeEtat } from "./etat";
import type { MiseEnPlace } from "./mise-en-place";
import { jourPlus } from "./jours";

const AUJ = "2027-01-22";
const mep = (o: Partial<MiseEnPlace> = {}): MiseEnPlace => ({ faites: 18, total: 34, prevues: 18, laissees: 0, retard: 0, bloquees: 0, aCote: 0, semaines: [], aVenir: [], ...o });
type S = NonNullable<EntreeEtat["strategie"]>;
const etat = (s: Partial<S> | null = {}, e: Partial<EntreeEtat> = {}) => etatStrategie({
  aujourdhui: AUJ, vacancesJusquau: null, brouillon: false, joursSansNouvelles: 1,
  strategie: s === null ? null : {
    mesure: "clients", cible: 3, valeur: 1, echeance: "2027-06-07", poseeLe: "2026-12-14", etapesFinies: false,
    arret: { date: "2027-03-08", seuil: 3, valeur: 1 }, chiffreAttendu: false, rattrapage: null, mep: mep(), ...s,
  }, ...e,
});
const retard = (faites: number, prevues: number, bloquees = 0) => mep({ faites, prevues, retard: Math.max(0, prevues - faites), bloquees });

describe("etatStrategie, dans l'ordre", () => {
  it("ce qui a été laissé de côté ne compte pas dans le seuil de retard", () => {
    // 20 prévues, 3 laissées : 15 faites sur 17 attendues, au-dessus de 85 %.
    expect(etat({ mep: mep({ faites: 15, prevues: 20, laissees: 3, retard: 2 }) }).code).not.toBe("a_surveiller");
    expect(etat({ mep: mep({ faites: 14, prevues: 20, laissees: 3, retard: 3 }) }).code).toBe("a_surveiller");
  });
  it("les vacances passent devant tout", () => {
    expect(etat(null, { vacancesJusquau: "2027-01-30" })).toMatchObject({ code: "vacances", besoin: false });
    expect(etat({ mep: retard(2, 20) }, { vacancesJusquau: "2027-01-30" }).code).toBe("vacances");
  });
  it("sans stratégie : à poser, ou à finir s'il y a un brouillon", () => {
    expect(etat(null)).toEqual({ code: "a_poser", besoin: true, geste: "poser" });
    expect(etat(null, { brouillon: true })).toEqual({ code: "a_finir", besoin: true, geste: "finir" });
  });
  it("sans mesure ou sans cible : à compléter", () => {
    expect(etat({ mesure: null, cible: null })).toEqual({ code: "a_completer", besoin: true, geste: "completer" });
    expect(etat({ cible: null }).code).toBe("a_completer");
  });
  it("cible atteinte, même date passée : but atteint", () => {
    expect(etat({ valeur: 3, echeance: "2027-01-01" })).toEqual({ code: "but_atteint", besoin: true, geste: "conclure" });
  });
  it("date passée ou étapes finies : à conclure", () => {
    expect(etat({ echeance: "2027-01-21" })).toEqual({ code: "a_conclure", besoin: true, geste: "conclure" });
    expect(etat({ echeance: AUJ }).code).not.toBe("a_conclure");
    expect(etat({ etapesFinies: true }).code).toBe("a_conclure");
  });
  it("point d'arrêt : date arrivée et seuil non atteint", () => {
    expect(etat({ arret: { date: AUJ, seuil: 3, valeur: 2 } })).toEqual({ code: "arret_atteint", besoin: true, geste: "conclure" });
    expect(etat({ arret: { date: AUJ, seuil: 3, valeur: 3 } }).code).toBe("en_bonne_voie");
    expect(etat({ arret: { date: "2027-01-23", seuil: 3, valeur: 0 } }).code).toBe("en_bonne_voie");
    expect(etat({ arret: { date: AUJ, seuil: 3, valeur: null } }).code).toBe("en_bonne_voie");
  });
  it("chiffre de la semaine", () => {
    expect(etat({ chiffreAttendu: true })).toEqual({ code: "chiffre_attendu", besoin: true, geste: "donner_chiffre" });
  });
  it("rattrapage en cours : on ne juge pas, jusqu'au dernier jour compris", () => {
    const r = (jusquau: string) => ({ le: "2027-01-20", jusquau, cles: ["a|etape"] });
    expect(etat({ mep: retard(16, 20), rattrapage: r(AUJ) })).toMatchObject({ code: "rattrapage", besoin: false });
    expect(etat({ mep: retard(16, 20), rattrapage: r("2027-01-21") }).code).toBe("a_surveiller");
  });
  it("à surveiller : au moins 2 de retard et 85 % au plus", () => {
    expect(etat({ mep: retard(16, 20) })).toEqual({ code: "a_surveiller", besoin: true, geste: "replacer" });
    expect(etat({ mep: retard(17, 20) }).code).toBe("a_surveiller");
    expect(etat({ mep: retard(17, 19) }).code).toBe("en_bonne_voie");
    expect(etat({ mep: retard(1, 2) }).code).toBe("en_bonne_voie");
  });
  it("retard surtout dû à une étape fermée : décaler, pas replacer", () => {
    expect(etat({ mep: retard(5, 10, 4) }).geste).toBe("decaler");
    expect(etat({ mep: retard(5, 10, 2) }).geste).toBe("replacer");
  });
  it("sans nouvelles depuis 10 jours", () => {
    expect(etat({}, { joursSansNouvelles: 9 }).code).toBe("en_bonne_voie");
    expect(etat({}, { joursSansNouvelles: 10 })).toMatchObject({ code: "sans_nouvelles", besoin: true, jours: 10 });
    expect(etat({}, { joursSansNouvelles: null }).code).toBe("en_bonne_voie");
  });
  it("trop tôt pour savoir avant 14 jours", () => {
    expect(etat({ poseeLe: jourPlus(AUJ, -13) })).toMatchObject({ code: "trop_tot", besoin: false });
    expect(etat({ poseeLe: jourPlus(AUJ, -14) })).toMatchObject({ code: "en_bonne_voie", besoin: false });
  });
  it("un chiffre indisponible n'alerte pas", () => {
    expect(etat({ valeur: null }).code).toBe("en_bonne_voie");
  });
});
