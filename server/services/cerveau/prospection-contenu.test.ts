import { describe, it, expect } from "vitest";
import { languesPermises, sectionProspection, sectionThemeLie, type CampagneProspectionContenu } from "./prospection-contenu";

const c = (o: Partial<CampagneProspectionContenu> = {}): CampagneProspectionContenu => ({
  nom: "UK fashion founders", cible: "Marques de mode britanniques", offre: "Concept de saison", brief: null,
  angle: "Leur saison en Angleterre", marche: "GB", langue: "en", dernieresVagues: ["2026-12-01"], prochainesVagues: [], ...o,
});

describe("section prospection du plan de contenu", () => {
  it("aucune campagne et aucune forme : null", () => expect(sectionProspection([], [], "2026-12-08")).toBeNull());
  it("une campagne UK en anglais : la section la nomme, avec son marché GB et sa langue en", () => {
    const s = sectionProspection([c()], [], "2026-12-08")!;
    expect(s).toContain("PROSPECTION IN PROGRESS");
    expect(s).toContain("UK fashion founders");
    expect(s).toContain("GB");
    expect(s).toContain("language: en");
    expect(s).toContain("2026-12-01");
  });
  it("languesPermises ne garde que les langues autres que fr", () => {
    expect(languesPermises([c({ langue: "en" }), c({ langue: "fr" }), c({ langue: null })])).toEqual(new Set(["en"]));
  });
  it("les formes regard/coulisses sont décrites", () => {
    const s = sectionProspection([], ["regard", "coulisses"], "2026-12-08")!;
    expect(s).toContain("regard (the brand's point of view)");
    expect(s).toContain("coulisses (the work shown");
    expect(s).toContain('"forme"');
  });
  it("une forme inconnue est affichée seule", () => expect(sectionProspection([], ["manifeste"], "2026-12-08")).toContain("manifeste"));
  it("sans vague : no wave sent yet", () => expect(sectionProspection([c({ dernieresVagues: [] })], [], "2026-12-08")).toContain("no wave sent yet"));
  it("la règle de compliment et les garde-fous sont présents", () => {
    const s = sectionProspection([c()], [], "2026-12-08")!;
    expect(s).toContain("only to compliment");
    expect(s).toContain("French voice");
    expect(s).toContain("purely commercial");
    expect(s).toContain('"raison"');
  });
  it("sectionThemeLie : sujets seulement, dans la langue de la marque", () => {
    const s = sectionThemeLie([c()])!;
    expect(s).toContain("subject matter only");
    expect(s).toContain("own language");
    expect(sectionThemeLie([])).toBeNull();
  });
});

import { formesDuPlan } from "./prospection-contenu";
import { BIBLIOTHEQUE } from "../methodes/bibliotheque";

describe("formes de contenu de la méthode", () => {
  it("formesDuPlan lit le levier campagnes", () => {
    const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;
    expect(formesDuPlan(m)).toEqual(["regard", "coulisses"]);
  });
  it("sans méthode : []", () => expect(formesDuPlan(null)).toEqual([]));
  it("méthode sans formes : []", () => {
    const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;
    expect(formesDuPlan({ ...m, leviers: m.leviers.map(({ formes, ...l }: any) => l) })).toEqual([]);
  });
});

import { normaliserMarche, normaliserLangue, marcheDepuisIcp } from "./prospection-contenu";

describe("marché et langue d'une campagne de prospection", () => {
  it("gb devient GB", () => expect(normaliserMarche("gb")).toBe("GB"));
  it("France n'est pas un code : null", () => expect(normaliserMarche("France")).toBeNull());
  it("vide : null", () => expect(normaliserMarche("")).toBeNull());
  it("EN devient en", () => expect(normaliserLangue("EN")).toBe("en"));
  it("de devient null", () => expect(normaliserLangue("de")).toBeNull());
  it("l'ICP remplit seulement le marché vide, jamais la langue", () => {
    expect(marcheDepuisIcp({ marche: null, langue: null }, { searchCountry: "GB", searchLanguage: "en" })).toEqual({ marche: "GB" });
    expect(marcheDepuisIcp({ marche: "FR", langue: null }, { searchCountry: "GB", searchLanguage: "en" })).toBeNull();
  });
  it("des profils en anglais sur un marché français n'ouvrent jamais l'anglais aux posts", () => {
    expect(marcheDepuisIcp({ marche: null, langue: null }, { searchCountry: "FR", searchLanguage: "en" })).toEqual({ marche: "FR" });
  });
  it("un code pays illisible ne remplit rien", () => {
    expect(marcheDepuisIcp({ marche: null, langue: null }, { searchCountry: "France" })).toBeNull();
  });
});

describe("vagues à venir (lot 2)", () => {
  it("la section nomme les prochaines vagues", () => {
    expect(sectionProspection([c({ prochainesVagues: ["2027-02-15", "2027-03-01"] })], [], "2026-12-08")).toContain("next waves: 2027-02-15, 2027-03-01");
  });
  it("sans vague prévue : la règle retombe sur la plus récente", () => {
    expect(sectionProspection([c()], [], "2026-12-08")).toContain("if none is planned, the most recent one");
  });
});
