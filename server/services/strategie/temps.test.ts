import { describe, expect, it } from "vitest";
import { friseDuPlan } from "../methodes/preparer";
import type { Frise } from "../methodes/frise";
import { heuresConseillees, heuresLibres, minutesParSemaine, reglagesPourTemps } from "./temps";

const levier = (id: string, min: number, plus: Record<string, unknown> = {}) => ({
  id, nom: id, cadence: { min, max: min, par: "semaine", unite: "fois" }, dependDe: [], declenche: [], critique: false, sources: [], phaseDebut: 1, dependants: 0, ...plus,
});
const frise = (leviers: unknown[], etapes = 4, semaines = 4) => ({
  phases: [{ numero: 1, debut: "2027-01-04", fin: "2027-01-31", semaines, etapes: Array.from({ length: etapes }, (_, i) => ({ id: `e${i}` })), leviers, critique: false }],
}) as unknown as Frise;

describe("minutesParSemaine", () => {
  it("3 gestes par semaine et 1 tâche par semaine : 180 min", () => {
    expect(minutesParSemaine(frise([levier("a", 1), levier("b", 1), levier("c", 1)]))).toBe(180);
  });
  it("les outils de Naya ont leur propre durée : 15 messages, 60 min ; 3 posts, 135 min", () => {
    expect(minutesParSemaine(frise([levier("m", 15, { module: "prospection" })], 0))).toBe(60);
    expect(minutesParSemaine(frise([levier("p", 3, { module: "campagnes" })], 0))).toBe(135);
  });
  it("sans rythme, rien n'est compté ; l'étape la plus chargée fait le chiffre", () => {
    expect(minutesParSemaine(frise([levier("r", 1, { cadence: null })], 0))).toBe(0);
    const f = frise([levier("a", 1)], 4, 4);
    f.phases.push({ ...f.phases[0], numero: 2, etapes: [], semaines: 2 });
    expect(minutesParSemaine(f)).toBe(90);
  });
  it("la méthode documentée donne un chiffre fini", () => {
    const f = friseDuPlan({ methodeId: "premier-client-agence-creative", methodeVersion: 1, provisoire: false, methode: null, pointDeDepart: {}, ajouts: [], reglages: [], echeance: "2027-06-07", echeanceProposee: false, aujourdhui: "2026-12-07" });
    expect(minutesParSemaine(f)).toBeGreaterThan(60);
  });
});

describe("reglagesPourTemps", () => {
  it("assez de temps : rien ne change", () => {
    expect(reglagesPourTemps(frise([levier("a", 2)], 0), 2)).toEqual({ reglages: [], minutes: 90, depasse: false });
  });
  it("baisse les rythmes non critiques, jamais sous un par période", () => {
    const r = reglagesPourTemps(frise([levier("a", 3), levier("b", 2, { critique: true }), levier("c", 1)], 0), 3);
    expect(r).toEqual({ reglages: [{ id: "a", actif: true, cadenceMin: 1 }], minutes: 180, depasse: false });
  });
  it("dit quand ça ne suffit pas", () => {
    const r = reglagesPourTemps(frise([levier("a", 1), levier("b", 1), levier("c", 1)]), 2);
    expect(r).toEqual({ reglages: [], minutes: 180, depasse: true });
  });
  it("garde les réglages déjà choisis", () => {
    const r = reglagesPourTemps(frise([levier("a", 2)], 0), 1, [{ id: "z", actif: false }, { id: "a", actif: true, cadenceMin: 2 }]);
    expect(r.reglages).toEqual([{ id: "z", actif: false }, { id: "a", actif: true, cadenceMin: 1 }]);
  });
});

describe("heuresLibres", () => {
  it("médiane des semaines passées, jamais négative", () => {
    expect(heuresLibres([{ capacite: 1800, occupe: 1500 }, { capacite: 1800, occupe: 1200 }, { capacite: 1800, occupe: 1980 }])).toBe(5);
    expect(heuresLibres([{ capacite: 600, occupe: 900 }])).toBe(0);
    expect(heuresLibres([{ capacite: 600, occupe: 300 }, { capacite: 600, occupe: 0 }])).toBe(7.5);
  });
  it("sans semaine passée : inconnu", () => expect(heuresLibres([])).toBeNull());
});

describe("heuresConseillees", () => {
  it("le plus grand choix qui tient dans le temps libre ; inconnu : 5 h", () => {
    expect([null, 2, 3, 4.5, 6, 8, 20].map(heuresConseillees)).toEqual([5, 3, 3, 3, 5, 8, 8]);
  });
});
