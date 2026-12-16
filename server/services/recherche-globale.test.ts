import { describe, expect, it } from "vitest";
import { classer, motsDeRecherche, PAR_TYPE, urlDuPost, urlDuProspect, type ResultatRecherche } from "./recherche-globale";

const r = (x: Partial<ResultatRecherche>): ResultatRecherche =>
  ({ type: "tache", id: 1, titre: "", extrait: "", projet: null, jour: null, url: null, score: 1, ...x });

describe("motsDeRecherche", () => {
  it("sans accents ni mots de liaison", () => expect(motsDeRecherche("Répondre à la galerie")).toEqual(["repondre", "galerie"]));
  it("deux lettres suffisent quand il n'y a rien d'autre (AO, RH)", () => expect(motsDeRecherche("AO")).toEqual(["ao"]));
  it("mais elles ne brouillent pas un vrai mot", () => expect(motsDeRecherche("ao mairie")).toEqual(["mairie"]));
  it("rien à chercher", () => expect(motsDeRecherche("  ? ")).toEqual([]));
});

describe("classer", () => {
  it("ce qui a tous les mots écarte ce qui n'en a qu'un", () => {
    const l = classer([r({ id: 1, titre: "Relancer la mairie", score: 0.5 }), r({ id: 2, titre: "Relancer la galerie", score: 1 })], ["relancer", "galerie"]);
    expect(l.map((x) => x.id)).toEqual([2]);
  });
  it("si rien n'a tous les mots, le plus proche reste montré", () => {
    expect(classer([r({ id: 1, titre: "Relancer la mairie", score: 0.5 })], ["relancer", "galerie"])).toHaveLength(1);
  });
  it("le titre d'abord, puis ce qui reste à faire", () => {
    const l = classer([
      r({ id: 1, titre: "Autre chose", score: 1 }),
      r({ id: 2, titre: "Galerie", score: 1, fait: true, jour: "2026-12-20" }),
      r({ id: 3, titre: "Galerie", score: 1, jour: "2026-12-01" }),
    ], ["galerie"]);
    expect(l.map((x) => x.id)).toEqual([3, 2, 1]);
  });
  it("une sorte de résultat ne cache pas les autres", () => {
    const l = classer([...Array.from({ length: 20 }, (_, i) => r({ id: i + 1, titre: "Galerie" })), r({ type: "prospect", id: 99, titre: "Galerie Sud" })], ["galerie"]);
    expect(l.filter((x) => x.type === "tache")).toHaveLength(PAR_TYPE);
    expect(l.some((x) => x.type === "prospect")).toBe(true);
  });
});

describe("où chaque résultat s'ouvre", () => {
  it("un post, dans l'atelier de sa semaine", () => expect(urlDuPost(7, "2026-12-16")).toBe("/atelier?semaine=2026-12-14&post=7"));
  it("sans date, dans le bac ; publié sans date prévue, au calendrier", () => {
    expect(urlDuPost(7, null)).toBe("/atelier?sansDate=1");
    expect(urlDuPost(7, null, true)).toBe("/content-calendar");
  });
  it("un prospect, dans sa campagne", () => {
    expect(urlDuProspect(4, 9)).toBe("/outreach/campaigns/9?ids=4");
    expect(urlDuProspect(4, null)).toBe("/outreach");
  });
});
