import { describe, expect, it } from "vitest";
import { miseEnPlace, joursEffectifs, type TacheDuPlan } from "./mise-en-place";
import type { ItemPhoto } from "./types";
import { jourPlus } from "./jours";

const AUJ = "2027-01-22"; // vendredi
const etape = (n: number, jour: string, e = 1): ItemPhoto => ({ noeud: `t${n}`, cle: `t${n}|etape`, titre: `Tâche ${n}`, etape: e, jour });
const fois = (noeud: string, jour: string, e = 1): ItemPhoto => ({ noeud, cle: `${noeud}|${jour}`, titre: noeud, etape: e, jour });
const faite = (i: ItemPhoto, faiteLe: string | null = i.jour): TacheDuPlan => ({ cle: i.cle, noeud: i.noeud, faite: true, faiteLe, retiree: false });
const calcul = (o: Partial<Parameters<typeof miseEnPlace>[0]>) =>
  miseEnPlace({ photo: [], taches: [], aCote: 0, aujourdhui: AUJ, vacances: new Set(), etapeOuverte: 1, ...o });

describe("miseEnPlace", () => {
  const photo = Array.from({ length: 34 }, (_, i) => etape(i, i < 20 ? jourPlus("2027-01-01", i) : jourPlus("2027-02-01", i)));
  const taches = photo.slice(0, 16).map((i) => faite(i));

  it("16 faites, 20 prévues avant aujourd'hui, 34 en tout", () => {
    expect(calcul({ photo, taches })).toMatchObject({ faites: 16, total: 34, prevues: 20, retard: 4, bloquees: 0 });
  });
  it("une tâche prévue aujourd'hui n'est pas en retard", () => {
    expect(calcul({ photo: [etape(1, AUJ)] })).toMatchObject({ prevues: 0, retard: 0, total: 1 });
  });
  it("ce qui a été laissé en passant à l'étape suivante reste au compte, sans être en retard", () => {
    expect(calcul({ photo, taches, laissees: 3 })).toMatchObject({ faites: 16, total: 34, prevues: 20, laissees: 3, retard: 1 });
    expect(calcul({ photo, taches, laissees: 9 }).retard).toBe(0);
  });
  it("une tâche retirée sort de tous les comptes", () => {
    const p = photo.map((i, k) => (k === 33 ? { ...i, retiree: true as const } : i));
    expect(calcul({ photo: p, taches }).total).toBe(33);
  });
  it("cocher une tâche hors photo ne change ni le total ni les faites, seulement « à côté »", () => {
    const hors: TacheDuPlan = { cle: "dec|4|relances|3", noeud: "relances", faite: true, faiteLe: AUJ, retiree: false };
    expect(calcul({ photo, taches: [...taches, hors], aCote: 6 })).toMatchObject({ faites: 16, total: 34, aCote: 6 });
  });
  it("une répétition compte par nombre de fois, sans dépasser le nombre prévu", () => {
    const p = [fois("relances", "2027-01-05"), fois("relances", "2027-01-12"), fois("relances", "2027-01-19")];
    const t = ["2027-01-03", "2027-01-08", "2027-01-15", "2027-01-20"].map((d) => faite(fois("relances", d)));
    expect(calcul({ photo: p, taches: t })).toMatchObject({ faites: 3, total: 3, retard: 0 });
  });
  it("les répétitions tombées en vacances sortent du compte", () => {
    const p = [fois("relances", "2027-01-05"), fois("relances", "2027-01-12"), fois("relances", "2027-01-19")];
    expect(calcul({ photo: p, vacances: new Set(["2027-01-12", "2027-01-19"]) })).toMatchObject({ total: 1, prevues: 1 });
  });
  it("les tâches de méthode glissent de la durée des vacances", () => {
    const vacances = new Set(Array.from({ length: 7 }, (_, i) => jourPlus("2027-01-11", i)));
    const p = [etape(0, "2027-01-04"), etape(1, "2027-01-12"), etape(2, "2027-01-20")];
    expect(joursEffectifs(p, vacances)).toEqual(new Map([["t0|etape", "2027-01-04"], ["t1|etape", "2027-01-19"], ["t2|etape", "2027-01-27"]]));
    expect(calcul({ photo: p, vacances })).toMatchObject({ prevues: 2, total: 3 });
  });
  it("dit combien de tâches en retard attendent une étape pas encore ouverte", () => {
    const p = [etape(0, "2027-01-04"), etape(1, "2027-01-12", 2), etape(2, "2027-01-13", 2), etape(3, "2027-01-14", 2)];
    expect(calcul({ photo: p, taches: [faite(p[0])] })).toMatchObject({ retard: 3, bloquees: 3 });
    expect(calcul({ photo: p, taches: [faite(p[0])], etapeOuverte: 2 }).bloquees).toBe(0);
  });
  it("sans rien : tout à zéro, aucune semaine", () => {
    expect(calcul({})).toEqual({ faites: 0, total: 0, prevues: 0, laissees: 0, retard: 0, bloquees: 0, aCote: 0, semaines: [], aVenir: [] });
  });
  it("les semaines s'additionnent, du lundi de la première tâche à celui d'aujourd'hui", () => {
    const p = [etape(0, "2027-01-06"), etape(1, "2027-01-07"), etape(2, "2027-01-14"), etape(3, "2027-01-21"), etape(4, "2027-01-28")];
    const t = [faite(p[0], "2027-01-08"), faite(p[1], "2027-01-15")];
    expect(calcul({ photo: p, taches: t }).semaines).toEqual([
      { lundi: "2027-01-04", faites: 1, prevues: 2 },
      { lundi: "2027-01-11", faites: 2, prevues: 3 },
      { lundi: "2027-01-18", faites: 2, prevues: 4 },
    ]);
  });
  it("les semaines d'après : ce qui sera prévu, jusqu'à la dernière tâche", () => {
    const p = [etape(0, "2027-01-20"), etape(1, "2027-01-26"), etape(2, "2027-02-09")];
    expect(calcul({ photo: p }).aVenir).toEqual([{ lundi: "2027-01-25", prevues: 2 }, { lundi: "2027-02-01", prevues: 2 }, { lundi: "2027-02-08", prevues: 3 }]);
    expect(calcul({ photo: [etape(0, "2027-01-20")] }).aVenir).toEqual([]);
  });
  it("une stratégie pas encore commencée n'a pas de semaine", () => {
    expect(calcul({ photo: [etape(0, "2027-02-03")] }).semaines).toEqual([]);
  });
});
