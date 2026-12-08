import { describe, expect, it } from "vitest";
import { lireArticle, promptArticle, promptReecriture } from "./ia";

const mots = (n: number) => Array.from({ length: n }, (_, i) => `mot${i}`).join(" ");

describe("article", () => {
  it("lireArticle : deux titres, sous-titre, corps ; trop court → null", () => {
    const a = lireArticle(JSON.stringify({ titres: [" Titre A ", "Titre B"], sousTitre: "Sous", corps: mots(400) }));
    expect(a).toEqual({ titres: ["Titre A", "Titre B"], sousTitre: "Sous", corps: mots(400) });
    expect(lireArticle(JSON.stringify({ titres: ["A", "B"], sousTitre: "S", corps: mots(100) }))).toBeNull();
    expect(lireArticle(JSON.stringify({ titres: ["A"], sousTitre: "S", corps: mots(400) }))).toBeNull();
    expect(lireArticle("pas du json")).toBeNull();
  });
  it("le prompt nomme la lectrice et interdit les tics", () => {
    const p = promptArticle({ script: "Le script du Reel", legende: "La légende" });
    expect(p).toContain("directrices communication et marketing des marques lifestyle, mode et beauté");
    expect(p).toContain("Le script du Reel");
    expect(p).toMatch(/ce n'est pas/i);
    expect(p).toMatch(/trois/i);
    expect(p).toMatch(/1 ?200/);
    expect(p).toMatch(/complimenter/i);
  });
  it("la réécriture liste les passages en cause", () => {
    const p = promptReecriture("Le corps", [{ code: "ce_nest_pas", extrait: "Ce n'est pas X, c'est Y" }]);
    expect(p).toContain("Ce n'est pas X, c'est Y");
    expect(p).toContain("Le corps");
  });
  it("aucun prompt n'impose une langue", () => {
    const t = promptArticle({ script: "s", legende: "l" }) + promptReecriture("c", []);
    expect(t).not.toMatch(/in French|en français|in English|en anglais/i);
  });
});
