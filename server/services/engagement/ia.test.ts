import { describe, expect, it } from "vitest";
import { lireFormes, lireQuiDerriere, lireTri, promptFormes, promptQuiDerriere, promptTri } from "./ia";

describe("forme des posts", () => {
  it("forme inconnue → autre", () => {
    const m = lireFormes(`{"posts":[{"cle":"a","forme":"regard"},{"cle":"b","forme":"tutoriel"},{"cle":"c"}]}`);
    expect(m.get("a")).toBe("regard");
    expect(m.get("b")).toBe("autre");
    expect(m.get("c")).toBe("autre");
  });
  it("le prompt liste chaque post avec sa clé", () => {
    const p = promptFormes([{ cle: "mc:1", texte: "Notre regard sur la saison" }]);
    expect(p).toContain("mc:1");
    expect(p).toContain("regard | coulisses | news | lifestyle | autre");
  });
});

describe("tri", () => {
  const cles = new Set(["li:1", "li:2", "li:3"]);
  const camps = new Set([6]);
  it("tri : une campagne inexistante rend la personne hors cible", () => {
    const r = lireTri(`{"personnes":[{"cle":"li:1","dedans":true,"campagneId":99,"rang":1,"raison":"x"}]}`, cles, camps);
    expect(r[0]).toMatchObject({ cle: "li:1", dedans: false, campagneId: null });
  });
  it("tri : une clé inventée est ignorée", () => {
    const r = lireTri(`{"personnes":[{"cle":"li:9","dedans":true,"campagneId":6,"rang":1,"raison":"x"},{"cle":"li:2","dedans":true,"campagneId":6,"rang":2,"raison":"Fondatrice d'une marque de mode"}]}`, cles, camps);
    expect(r.map((x) => x.cle)).toEqual(["li:2"]);
    expect(r[0]).toEqual({ cle: "li:2", dedans: true, campagneId: 6, rang: 2, raison: "Fondatrice d'une marque de mode" });
  });
  it("tri : JSON abîmé → liste vide", () => {
    expect(lireTri("rien", cles, camps)).toEqual([]);
  });
  it("le prompt de tri écarte dans le doute", () => {
    const p = promptTri([{ cle: "li:1", nom: "Ana", titre: "CEO" }], [{ id: 6, nom: "Saisons", cible: "marques de mode" }]);
    expect(p).toMatch(/doute/i);
    expect(p).toMatch(/agence/i);
    expect(p).toMatch(/étudiant/i);
    expect(p).toContain("li:1");
  });
});

describe("qui est derrière", () => {
  it("qui est derrière : JSON abîmé → null", () => {
    expect(lireQuiDerriere("pas du json")).toBeNull();
  });
  it("lit marque, personne, rôle", () => {
    expect(lireQuiDerriere(`{"marque":"Maison Lu","personne":"Lucie Durand","role":"fondatrice"}`)).toEqual({ marque: "Maison Lu", personne: "Lucie Durand", role: "fondatrice" });
    expect(lireQuiDerriere(`{"marque":"Maison Lu","personne":"","role":null}`)).toEqual({ marque: "Maison Lu", personne: null, role: null });
  });
});

it("aucun prompt n'impose une langue", () => {
  const tous = [
    promptFormes([{ cle: "a", texte: "t" }]),
    promptTri([{ cle: "li:1", nom: "A", titre: null }], [{ id: 1, nom: "c", cible: "x" }]),
    promptQuiDerriere("maison", "bio", "site"),
  ].join("\n");
  expect(tous).not.toMatch(/in French|en français|in English|en anglais/i);
});
