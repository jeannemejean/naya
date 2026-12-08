import { describe, expect, it } from "vitest";
import { ticsIA } from "./tics";

const codes = (t: string) => ticsIA(t).map((x) => x.code);

describe("tics d'IA", () => {
  it(`"ce n'est pas une tendance, c'est un symptôme" est repéré`, () => {
    expect(codes("Ce n'est pas une tendance, c'est un symptôme de la saison.")).toContain("ce_nest_pas");
    expect(codes("Ce n’était pas un caprice : c’était une stratégie.")).toContain("ce_nest_pas");
  });
  it(`"pas seulement X, mais Y" est repéré`, () => {
    expect(codes("Une marque ne vend pas seulement un produit, mais une manière de vivre.")).toContain("pas_mais");
  });
  it("une liste de trois puces est repérée, une liste de quatre non", () => {
    expect(codes("Intro.\n\n- un\n- deux\n- trois\n\nSuite.")).toContain("triade");
    expect(codes("Intro.\n\n- un\n- deux\n- trois\n- quatre\n\nSuite.")).not.toContain("triade");
  });
  it("deux énumérations X, Y et Z passent, trois sont un tic", () => {
    const une = "Les maisons cherchent clarté, désir et cohérence dans leurs campagnes.";
    const deux = `${une} Les marques de mode, beauté et lifestyle le savent.`;
    expect(codes(deux)).not.toContain("triade");
    expect(codes(`${deux} Leurs équipes veulent temps, budget et liberté pour créer.`)).toContain("triade");
  });
  it("une négation suivie de « mais » n'est pas le tic « pas X, mais Y »", () => {
    expect(codes("Je ne sais pas pourquoi, mais cette campagne reste.")).not.toContain("pas_mais");
    expect(codes("Elle n'a pas vendu grand-chose, mais elle a installé un ton.")).not.toContain("pas_mais");
    expect(codes("Ce n'est pas que du style, mais une méthode.")).toContain("pas_mais");
  });
  it("deux questions de suite sont repérées", () => {
    expect(codes("Pourquoi maintenant ? Et pourquoi elles ? La réponse est simple.")).toContain("questions");
    expect(codes("Pourquoi maintenant ? La réponse est simple.")).not.toContain("questions");
  });
  it(`"En somme," en début de paragraphe est repéré`, () => {
    expect(codes("Un paragraphe.\n\nEn somme, tout se joue avant.")).toContain("formule");
  });
  it("un texte propre ne renvoie rien", () => {
    const propre = [
      "Jacquemus a sorti sa collection d'été sur un champ de lavande, et tout le monde en a parlé pendant trois semaines.",
      "Ce que j'en retiens pour une directrice marketing : le lieu a fait le travail que la publicité ne fait plus.",
      "Chez nous, on commence chaque saison par chercher ce lieu-là avant de penser aux images.",
    ].join("\n\n");
    expect(ticsIA(propre)).toEqual([]);
  });
  it("chaque tic porte son extrait", () => {
    const t = ticsIA("Ce n'est pas une tendance, c'est un symptôme.")[0];
    expect(t.extrait).toMatch(/tendance/);
  });
});
