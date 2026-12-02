import { describe, it, expect } from "vitest";
import { suggererProjet, garderLiens, appliquerLiens } from "./liens";

const PROJETS = [
  { id: 15, name: "Agence JMD" }, { id: 16, name: "Jeanne — Personal branding" },
  { id: 17, name: "Naya" }, { id: 18, name: "Encore Merci" },
];

describe("suggererProjet (une marque Metricool → son projet Naya)", () => {
  it("par le nom : même nom, ou un mot en commun", () => {
    expect(suggererProjet("Agence JMD", PROJETS)).toBe(15);
    expect(suggererProjet("Encore Merci", PROJETS)).toBe(18);
    expect(suggererProjet("jeanne__md", PROJETS)).toBe(16);
  });
  it("aucun rapprochement, ou deux projets possibles : rien n'est deviné", () => {
    expect(suggererProjet("Boulangerie Paul", PROJETS)).toBeNull();
    expect(suggererProjet("Merci Naya", PROJETS)).toBeNull();
  });
});

describe("garderLiens (les marques cochées à nouveau)", () => {
  it("garde le projet déjà choisi, propose pour une nouvelle marque", () => {
    const r = garderLiens([{ blogId: "1", nom: "Agence JMD" }, { blogId: "2", nom: "Encore Merci" }], [{ blogId: "1", nom: "Agence JMD", projectId: 17 }], PROJETS);
    expect(r).toEqual([{ blogId: "1", nom: "Agence JMD", projectId: 17 }, { blogId: "2", nom: "Encore Merci", projectId: 18 }]);
  });
});

describe("appliquerLiens", () => {
  it("relie, délie (null), ignore une marque inconnue ou un projet qui n'est pas à elle", () => {
    const marques = [{ blogId: "1", nom: "A", projectId: 15 }, { blogId: "2", nom: "B" }];
    expect(appliquerLiens(marques, { "1": null, "2": 16, "9": 15 }, PROJETS)).toEqual([{ blogId: "1", nom: "A", projectId: null }, { blogId: "2", nom: "B", projectId: 16 }]);
    expect(appliquerLiens(marques, { "2": 999 }, PROJETS)).toEqual(marques);
  });
});
