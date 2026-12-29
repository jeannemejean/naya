import { describe, expect, it } from "vitest";
import { PROFIL_DEFAUT } from "@shared/vie-perso";
import type { Occupes } from "../vie-perso/placement";
import { DUREE_COURSES, dureeCreneau, placerCourses, verifierHeure } from "./creneaux";

const p = PROFIL_DEFAUT; // soirs 18:30-22:00, week-end 09:00-20:00
const VENDREDI = "2027-01-08", SAMEDI = "2027-01-09", DIMANCHE = "2027-01-10";
const vendredi16h = { jour: VENDREDI, min: 16 * 60 };
const h = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
const occupes = (...plages: [string, string, string][]): Occupes => {
  const m: Occupes = new Map();
  for (const [jour, de, a] of plages) m.set(jour, [...(m.get(jour) ?? []), { start: h(de), end: h(a) }]);
  return m;
};

describe("dureeCreneau", () => {
  const idee = { titre: "Gnocchis", dureeMin: 75, pourquoi: "" };
  const avecIa = { sansIa: false, dureeMax: null };

  it("cuisiner : la recette plus trente minutes", () => {
    expect(dureeCreneau("cuisiner", idee, avecIa)).toBe(105);
  });
  it("cuisiner sans IA : 90 min, ou 30 après « trop gros »", () => {
    expect(dureeCreneau("cuisiner", idee, { sansIa: true, dureeMax: null })).toBe(90);
    expect(dureeCreneau("cuisiner", undefined, { sansIa: true, dureeMax: 30 })).toBe(30);
  });
  it("les autres choix ont une durée fixe", () => {
    expect(dureeCreneau("monde", undefined, avecIa)).toBe(120);
    expect(dureeCreneau("bouger", undefined, avecIa)).toBe(60);
    expect(dureeCreneau("autre", undefined, avecIa)).toBe(15);
    expect(DUREE_COURSES).toBe(45);
  });
});

describe("verifierHeure", () => {
  const c = { jour: SAMEDI, heure: "11:00", duree: 60 };

  it("heure libre", () => {
    expect(verifierHeure(c, new Map(), p, vendredi16h)).toEqual({ ok: true });
  });
  it("heure prise : propose la suivante, sans déplacer", () => {
    expect(verifierHeure(c, occupes([SAMEDI, "10:30", "12:00"]), p, vendredi16h))
      .toEqual({ ok: false, raison: "prise", proposition: { jour: SAMEDI, heure: "12:00" } });
  });
  it("rien de libre plus tard : pas de proposition, même si le matin l'est", () => {
    expect(verifierHeure(c, occupes([SAMEDI, "10:30", "20:00"]), p, vendredi16h))
      .toEqual({ ok: false, raison: "prise", proposition: null });
  });
  it("heure déjà passée", () => {
    expect(verifierHeure(c, new Map(), p, { jour: SAMEDI, min: h("11:02") }))
      .toEqual({ ok: false, raison: "passee", proposition: { jour: SAMEDI, heure: "11:05" } });
    expect(verifierHeure(c, new Map(), p, { jour: DIMANCHE, min: 0 }))
      .toEqual({ ok: false, raison: "passee", proposition: null });
  });
  it("hors de ses plages mais libre : c'est elle qui décide", () => {
    expect(verifierHeure({ ...c, heure: "22:30" }, new Map(), p, vendredi16h)).toEqual({ ok: true });
  });
  it("le créneau doit finir avant minuit", () => {
    expect(verifierHeure({ ...c, heure: "23:30" }, new Map(), p, vendredi16h))
      .toEqual({ ok: false, raison: "prise", proposition: null });
  });
});

describe("placerCourses", () => {
  const principal = { jour: SAMEDI, heure: "11:00" };

  it("la veille au soir quand elle est libre", () => {
    expect(placerCourses(principal, new Map(), p, vendredi16h)).toEqual({ jour: VENDREDI, heure: "18:30" });
  });
  it("vendredi soir déjà entamé : le prochain repère de cinq minutes", () => {
    expect(placerCourses(principal, new Map(), p, { jour: VENDREDI, min: h("19:02") }))
      .toEqual({ jour: VENDREDI, heure: "19:05" });
  });
  it("vendredi pris : le samedi, finies avant le créneau principal", () => {
    expect(placerCourses(principal, occupes([VENDREDI, "18:30", "22:00"], [SAMEDI, "09:00", "10:15"]), p, vendredi16h))
      .toEqual({ jour: SAMEDI, heure: "10:15" });
  });
  it("principal le dimanche : le samedi d'abord", () => {
    expect(placerCourses({ jour: DIMANCHE, heure: "11:00" }, new Map(), p, vendredi16h))
      .toEqual({ jour: SAMEDI, heure: "09:00" });
  });
  it("rien ne tient : null, jamais après le créneau principal", () => {
    const occ = occupes([VENDREDI, "18:30", "22:00"], [SAMEDI, "09:00", "10:20"]);
    expect(placerCourses(principal, occ, p, vendredi16h)).toBeNull();
  });
  it("jamais dans le passé", () => {
    expect(placerCourses(principal, new Map(), p, { jour: SAMEDI, min: h("10:30") })).toBeNull();
  });
});
