// 23 déc. 2026 : « JMD » écrit seul mettait un message « à revoir ». Naya complète le nom elle-même
// quand la phrase ne laisse aucun doute ; sinon le défaut reste signalé. Textes réels.
import { describe, it, expect } from "vitest";
import { completerNomStructure, nomAbrege } from "./nom-structure";

const fr = (t: string, nom = "Agence JMD") => completerNomStructure(t, nom, "fr");
const en = (t: string) => completerNomStructure(t, "Agence JMD", "en");

describe("completerNomStructure", () => {
  it("en français, le nom complet prend son article dans la phrase", () => {
    expect(fr("Solveo pilote la stratégie, JMD produit ce qui rend les marques visibles."))
      .toBe("Solveo pilote la stratégie, l'Agence JMD produit ce qui rend les marques visibles.");
    expect(fr("Une page qui liste vos demandes, avec ce que JMD couvre sur chacune."))
      .toBe("Une page qui liste vos demandes, avec ce que l'Agence JMD couvre sur chacune.");
    expect(fr("Solveo et JMD")).toBe("Solveo et l'Agence JMD");
    expect(fr("Je dirige JMD, studio éditorial.")).toBe("Je dirige l'Agence JMD, studio éditorial.");
  });

  it("en tête de phrase ou de paragraphe, l'article prend la majuscule", () => {
    expect(fr("Vous gardez le client. JMD prend la production.")).toBe("Vous gardez le client. L'Agence JMD prend la production.");
    expect(fr("Bonjour Marina,\n\nJMD prend la production.")).toBe("Bonjour Marina,\n\nL'Agence JMD prend la production.");
  });

  it("en signature, le nom reste sans article", () => {
    expect(fr("Un appel de 20 minutes ? Jeanne, JMD.")).toBe("Un appel de 20 minutes ? Jeanne, Agence JMD.");
    expect(fr("Un appel ?\n\nJeanne\nJMD")).toBe("Un appel ?\n\nJeanne\nAgence JMD");
  });

  it("la casse du nom est rétablie", () => {
    expect(fr("Un appel ? Jeanne, agence JMD.")).toBe("Un appel ? Jeanne, Agence JMD.");
    expect(fr("Un bloc mensuel de l'agence jmd.")).toBe("Un bloc mensuel de l'Agence JMD.");
  });

  it("en anglais, aucun article", () => {
    expect(en("You keep the client, JMD handles production.")).toBe("You keep the client, Agence JMD handles production.");
    expect(en("Jeanne, JMD")).toBe("Jeanne, Agence JMD");
  });

  it("les autres articles se contractent (« du Studio Nord »)", () => {
    expect(fr("Une idée de Nord pour vous, par Nord.", "Studio Nord")).toBe("Une idée du Studio Nord pour vous, par le Studio Nord.");
  });

  it("une phrase ambiguë n'est pas devinée : le défaut reste signalé", () => {
    const t = "Un bloc mensuel de production JMD pour absorber ce que vous n'avez pas le temps de produire.";
    expect(fr(t)).toBe(t);
    expect(nomAbrege(fr(t), "Agence JMD")).toBe(true);
  });

  it("ne touche ni au nom déjà complet, ni à une adresse, ni à un nom sans article connu", () => {
    for (const t of ["Je dirige l'Agence JMD, studio éditorial.", "Écrivez à jeanne@jmd.fr ou sur www.jmd.fr/offre."]) expect(fr(t)).toBe(t);
    expect(fr("Je travaille avec Nord.", "Lumen Nord")).toBe("Je travaille avec Nord.");
    expect(fr("Je travaille avec Lumen.", "Lumen")).toBe("Je travaille avec Lumen.");
  });
});
