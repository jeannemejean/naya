import { describe, expect, it } from "vitest";
import { bilanDu, bilanEssai, essaiActifSemaine, lundiDeDebut, reseauDeLEssai } from "./pur";
import type { Mesure } from "../atelier/ce-qui-marche";

describe("lundiDeDebut", () => {
  it("un vendredi : le lundi après la semaine déjà écrite", () => {
    expect(lundiDeDebut("2026-12-11")).toBe("2026-12-21");
    expect(lundiDeDebut("2026-12-13")).toBe("2026-12-21");
  });
  it("un mardi : le lundi suivant", () => {
    expect(lundiDeDebut("2026-12-08")).toBe("2026-12-14");
    expect(lundiDeDebut("2026-12-07")).toBe("2026-12-14");
  });
});

describe("essaiActifSemaine", () => {
  const e = { statut: "en_cours", lundiDebut: "2026-12-14", semaines: 3 };
  it("trois semaines à partir du lundi de début", () => {
    expect(["2026-12-07", "2026-12-14", "2026-12-21", "2026-12-28", "2027-01-04"].map((l) => essaiActifSemaine(e, l))).toEqual([false, true, true, true, false]);
  });
  it("un essai proposé n'occupe aucune semaine", () => {
    expect(essaiActifSemaine({ ...e, statut: "propose" }, "2026-12-14")).toBe(false);
  });
});

describe("bilanDu", () => {
  const e = { lundiDebut: "2026-12-14", semaines: 3 };
  const pub = (j: string) => ({ publishedAt: `${j}T10:00:00.000Z`, scheduledFor: `${j}T10:00:00.000Z` });
  it("3 publiés, le dernier il y a 6 jours → pas encore ; 7 jours → oui", () => {
    const posts = [pub("2026-12-15"), pub("2026-12-22"), pub("2026-12-29")];
    expect(bilanDu(e, posts, "2027-01-04")).toBe(false);
    expect(bilanDu(e, posts, "2027-01-05")).toBe(true);
  });
  it("2 publiés : 7 jours après la fin prévue", () => {
    const posts = [pub("2026-12-15"), pub("2026-12-22"), { publishedAt: null, scheduledFor: "2026-12-29T10:00:00.000Z" }];
    expect(bilanDu(e, posts, "2027-01-10")).toBe(false);
    expect(bilanDu(e, posts, "2027-01-11")).toBe(true);
  });
});

describe("bilanEssai", () => {
  const m = (engagement: number): Mesure => ({ reseau: "instagram", format: "carrousel", pilier: null, essaiId: 2, engagement, publieLe: "2026-12-15" });
  it("essai 5 % contre 3 % → mieux", () => {
    expect(bilanEssai([m(0.05)], [m(0.03), m(0.03)], 3, 3)).toEqual({ publies: 3, prevus: 3, engagement: 0.05, moyenne: 0.03, verdict: "mieux" });
  });
  it("pareil entre 0,8 et 1,2 ; moins sous 0,8", () => {
    expect(bilanEssai([m(0.03)], [m(0.03)], 3, 3).verdict).toBe("pareil");
    expect(bilanEssai([m(0.02)], [m(0.03)], 3, 3).verdict).toBe("moins");
  });
  it("aucune mesure de l'essai → sans chiffres", () => {
    expect(bilanEssai([], [m(0.03)], 3, 3)).toEqual({ publies: 3, prevus: 3, engagement: null, moyenne: 0.03, verdict: "sans_chiffres" });
  });
});

describe("reseauDeLEssai", () => {
  it("LinkedIn seul → LinkedIn, non mesurable", () => {
    expect(reseauDeLEssai(["linkedin"], null)).toEqual({ reseau: "linkedin", mesurable: false });
  });
  it("un réseau mesurable l'emporte sur un proposé qui ne l'est pas", () => {
    expect(reseauDeLEssai(["linkedin", "instagram"], "linkedin")).toEqual({ reseau: "instagram", mesurable: true });
  });
  it("le proposé mesurable est gardé", () => {
    expect(reseauDeLEssai(["instagram", "tiktok"], "tiktok")).toEqual({ reseau: "tiktok", mesurable: true });
  });
  it("aucun compte → null", () => {
    expect(reseauDeLEssai([], "instagram")).toBeNull();
  });
});
