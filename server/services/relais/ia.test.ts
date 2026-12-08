import { describe, it, expect } from "vitest";
import { promptEvaluation, promptRelais, lireEvaluation, lireRelais } from "./ia";

describe("relais : consignes IA", () => {
  it("promptEvaluation interdit qu'en penses-tu et demande une question précise", () => {
    const p = promptEvaluation({ texte: "Le concept de saison n'est pas un moodboard.", forme: "regard", reseau: "linkedin" }, "Jeanne dirige l'Agence.");
    expect(p).toContain("Le concept de saison");
    expect(p).toMatch(/never .*what do you think/i);
    expect(p).toContain('"question"');
    expect(p).toContain('"score"');
  });
  it("promptRelais exige de garder les mots et interdit le corporate", () => {
    const p = promptRelais({ texte: "Post agence" }, "Qu'est-ce qui t'a surprise ?", "Franchement j'ai vu trois marques se planter là-dessus.");
    expect(p).toContain("Franchement j'ai vu trois marques");
    expect(p).toMatch(/keep (her|the) (own )?words/i);
    expect(p).toMatch(/corporate/i);
    expect(p).toContain('"stories"');
  });
});

describe("relais : lecture des réponses IA", () => {
  it("lireRelais découpe les stories à 120 et en garde 3, retire le tiret long", () => {
    const r = lireRelais(JSON.stringify({ linkedin: "Mon avis — net.", stories: ["a".repeat(200), "b", "c", "d"] }))!;
    expect(r.stories).toHaveLength(3);
    expect(r.stories[0].length).toBeLessThanOrEqual(120);
    expect(r.linkedin).not.toContain("—");
  });
  it("lireRelais : sans texte LinkedIn → null", () => expect(lireRelais(JSON.stringify({ linkedin: " ", stories: [] }))).toBeNull());
  it("lireEvaluation borne le score et refuse une question vide", () => {
    expect(lireEvaluation(JSON.stringify({ score: 14, raison: "r", question: "Q ?" }))).toEqual({ score: 10, raison: "r", question: "Q ?" });
    expect(lireEvaluation(JSON.stringify({ score: 5, question: "" }))).toBeNull();
  });
  it("lireEvaluation : JSON cassé → null", () => expect(lireEvaluation("pas du json")).toBeNull());
  it("accepte un bloc ```json", () => expect(lireEvaluation("```json\n{\"score\":6,\"question\":\"Q ?\"}\n```")?.score).toBe(6));
});
