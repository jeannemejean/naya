import { describe, it, expect } from "vitest";
import { cleImport, lireMemoireCodex, marqueDeCampagne } from "./importer";

describe("marqueDeCampagne", () => {
  it.each([
    ["Prada — L’Écho", "Prada"], ["COS × Cai Xukun", "COS"], ["Kiabi: Qui a dit ?", "Kiabi"], ["Self-Portrait × Jisoo - Portraits", "Self-Portrait"],
    ["Give It Some Boots", ""], ["Un cœur d’enfant depuis plus de cinquante ans — Noël", ""],
  ])("%s → « %s »", (c, m) => expect(marqueDeCampagne(c)).toBe(m));
});

describe("lireMemoireCodex", () => {
  const json = {
    updated_at: "2026-12-23T09:22:13+01:00",
    entries: [
      { date: "2026-12-23", campaign: "Spring Festival 2027", article_id: 193, mechanism: "Montrer la coupe", theme: "COS de dos" },
      { date: "2026-10-02", campaign: "Lierac — duo", mechanism: { objectif: "Rayonner.", hypothese: "Le soin devient abordable." }, thesis: null },
      { date: "2026-12-23", campaign: "Spring  Festival 2027" }, // doublon
      { date: "2026-09-12", theme: "sans campagne" }, { campaign: "sans date" }, null, "x",
    ],
    blog_deliveries: [{ articles: [{ id: 193, title: "Chez COS, de dos", brand: "COS" }] }, {}],
    upcoming_watchlist: [
      { campaign: "Le Smoking — Hiver", reviewed_on: "2026-12-01", next_check: { date: "2027-01-15", purpose: "…" }, early_angle: "Un anniversaire" },
      { campaign: "Kith — Echoes", next_check: "Quand la marque annoncera la suite" },
      { campaign: "Gap × VB", added_on: "2026-10-01", next_check: null, next_announced_date: "2026-10-23" },
    ],
  };
  const r = lireMemoireCodex(json);
  it("garde les sujets datés et nommés, une fois", () => {
    expect(r.sujets.map((s) => [s.jour, s.marque, s.titre])).toEqual([["2026-12-23", "COS", "Chez COS, de dos"], ["2026-10-02", "Lierac", null]]);
    expect(r.sujets[1].mecanisme).toBe("Rayonner. Le soin devient abordable.");
  });
  it("une relance en toutes lettres n'est pas une date", () => {
    expect(r.anticipations.map((a) => [a.jour, a.dateRelance])).toEqual([["2026-12-01", "2027-01-15"], ["2026-12-23", null], ["2026-10-01", "2026-10-23"]]);
    expect(r.anticipations[0].mecanisme).toBe("Un anniversaire");
  });
  it("deux lectures rendent les mêmes clés", () => {
    expect(lireMemoireCodex(json).sujets.map(cleImport)).toEqual(r.sujets.map(cleImport));
  });
  it.each([null, {}, { entries: "x" }])("un fichier inattendu (%j) ne casse rien", (j) => {
    expect(lireMemoireCodex(j)).toEqual({ sujets: [], anticipations: [] });
  });
  it("la date d'un sujet porte parfois un autre nom ; un essai de format sans campagne n'est pas repris", () => {
    const { sujets } = lireMemoireCodex({ entries: [{ campaign: "Ralph Lauren — Pink Pony 2026", assessed_on: "2026-10-05" }, { campaign: "Davines — Plantons l'Avenir", research_date: "2026-10-05" }, { date: "2026-09-11", theme: "Un essai" }] });
    expect(sujets.map((s) => [s.jour, s.marque])).toEqual([["2026-10-05", "Ralph Lauren"], ["2026-10-05", "Davines"]]);
  });
});
