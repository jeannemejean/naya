import { describe, expect, it } from "vitest";
import { contexteProjet, projetAssezDecrit } from "./contexte";

const agence = {
  nom: "Agence JMD",
  description: "Je pars de ce que les gens ont envie de vivre et de ce qui rend une marque singulière pour construire un univers.",
};
const fond = {
  offre: { nom: "Aucune offre d'entrée", existe: false, description: "Un échange de cadrage offert, puis IN SITU, IN LINEA ou IN SCENA." },
  motivations: [{ cle: "vraie_valeur", nom: "Faire percevoir la vraie valeur de la marque", angle: "Une direction stratégique et éditoriale." }],
};
const dna = {
  businessName: "Jeanne — Personal branding", businessType: "Personal Brand", uniquePositioning: "Eye / Brain / Builder",
  targetAudience: "Créatifs et marques mode", offers: "Accompagnement éditorial", editorialTerritory: "Culture et mode",
  referenceBrands: ["Jacquemus", "Aesop"], geographicFocus: "France", platformPriority: "instagram",
};

describe("contexte d'un projet pour les profils de veille", () => {
  it("lit la description du projet, les Fondations (offre, motivations) sans Brand DNA", () => {
    const c = contexteProjet(agence, null, fond);
    expect(c).toContain("Marque : Agence JMD");
    expect(c).toContain("ce qui rend une marque singulière");
    expect(c).toContain("IN SITU, IN LINEA ou IN SCENA");
    expect(c).toContain("Faire percevoir la vraie valeur de la marque");
  });
  it("lit les vrais champs du Brand DNA (positionnement, cible, offres, territoire, références, zone)", () => {
    const c = contexteProjet({ nom: "Jeanne", description: null }, dna, null);
    for (const attendu of ["Personal Brand", "Eye / Brain / Builder", "Créatifs et marques mode", "Accompagnement éditorial", "Culture et mode", "Jacquemus, Aesop", "France", "instagram"]) {
      expect(c).toContain(attendu);
    }
  });
  it("un projet est assez décrit avec une description, des Fondations ou un Brand DNA ; sinon non", () => {
    expect(projetAssezDecrit(agence, null, null)).toBe(true);
    expect(projetAssezDecrit({ nom: "X", description: "" }, null, fond)).toBe(true);
    expect(projetAssezDecrit({ nom: "X", description: "" }, dna, null)).toBe(true);
    expect(projetAssezDecrit({ nom: "X", description: "  " }, null, null)).toBe(false);
  });
});
