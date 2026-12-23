import { describe, expect, it } from "vitest";
import { aReecrirePourLangue, langueDuProspect, langueDuTexte } from "./langue-prospect";

const natif = (title: string) => ({ title, subtitle: "Native or bilingual proficiency" });
const parle = (title: string) => ({ title, subtitle: "Full professional proficiency" });
const lead = (raw: any = {}, o: any = {}) => ({ linkedinUrl: "https://www.linkedin.com/in/x/", enrichedProfile: { linkedin: { raw } }, ...o });
const FR = { langue: "fr" }, EN = { langue: "en" };

describe("langueDuProspect : chacun reçoit ses messages dans sa langue, quelle que soit la campagne", () => {
  it("le choix fait sur la fiche passe avant tout (Alistair McCallum, britannique, saisi avec le pays FR)", () => {
    const l = lead({ country_code: "FR" });
    expect(langueDuProspect(l, FR)).toEqual({ langue: "fr", source: "pays", pays: "FR" });
    expect(langueDuProspect({ ...l, enrichedProfile: { ...l.enrichedProfile, langueMessages: "en" } }, FR)).toEqual({ langue: "en", source: "choix" });
  });

  it("langue maternelle du profil avant le pays : un francophone à Amsterdam, un anglophone à Paris", () => {
    expect(langueDuProspect(lead({ country_code: "NL", languages: [parle("Anglais"), natif("Français")] }), EN)).toEqual({ langue: "fr", source: "profil" });
    expect(langueDuProspect(lead({ country_code: "FR", languages: [natif("Arabic"), natif("English"), parle("French")] }), FR)).toEqual({ langue: "en", source: "profil" });
    expect(langueDuProspect(lead({ country_code: "FR", languages: [parle("Francês"), natif("Português"), natif("English")] }), null)).toEqual({ langue: "en", source: "profil" });
  });

  it("ni français ni anglais de naissance : l'anglais si le français n'est pas cité, sinon le pays décide", () => {
    expect(langueDuProspect(lead({ country_code: "FR", languages: [natif("Swedish"), parle("English")] }), FR)).toEqual({ langue: "en", source: "profil" });
    expect(langueDuProspect(lead({ country_code: "FR", languages: [natif("Espagnol"), parle("Français")] }), EN)).toEqual({ langue: "fr", source: "pays", pays: "FR" });
  });

  it("un Français qui ne cite que ses langues étrangères n'est pas pris pour un anglophone", () => {
    expect(langueDuProspect(lead({ country_code: "FR", languages: [parle("Anglais")] }), FR).langue).toBe("fr");
  });

  it("deux langues maternelles : le pays départage", () => {
    const deux = [natif("French"), natif("English")];
    expect(langueDuProspect(lead({ country_code: "GB", languages: deux }), FR)).toEqual({ langue: "en", source: "pays", pays: "GB" });
    expect(langueDuProspect(lead({ country_code: "FR", languages: deux }), EN)).toEqual({ langue: "fr", source: "pays", pays: "FR" });
  });

  it("le « moyen français » ou un créole n'est pas du français", () => {
    expect(langueDuProspect(lead({ country_code: "GB", languages: [natif("French, Middle (ca.1400-1600)"), natif("Creoles and pidgins, French-based")] }), FR).langue).toBe("en");
  });

  it("pays : États-Unis, Inde, Pays-Bas en anglais ; La Réunion, Luxembourg, Maroc en français", () => {
    for (const p of ["US", "IN", "NL", "gb"]) expect(langueDuProspect(lead({ country_code: p }), FR).langue).toBe("en");
    for (const p of ["RE", "LU", "MA"]) expect(langueDuProspect(lead({ country_code: p }), EN).langue).toBe("fr");
  });

  it("sans pays enregistré, l'adresse LinkedIn le donne (uk. = Royaume-Uni)", () => {
    expect(langueDuProspect({ linkedinUrl: "https://uk.linkedin.com/in/x" }, FR)).toEqual({ langue: "en", source: "pays", pays: "GB" });
    expect(langueDuProspect({ linkedinUrl: "https://fr.linkedin.com/in/x" }, EN)).toEqual({ langue: "fr", source: "pays", pays: "FR" });
  });

  it("Suisse, Belgique, Canada ne disent rien : la campagne décide", () => {
    for (const p of ["CH", "BE", "CA"]) {
      expect(langueDuProspect(lead({ country_code: p }), FR)).toEqual({ langue: "fr", source: "campagne" });
      expect(langueDuProspect(lead({ country_code: p }), EN)).toEqual({ langue: "en", source: "campagne" });
    }
  });

  it("rien sur la personne : la langue de la campagne, sinon aucune", () => {
    expect(langueDuProspect({ linkedinUrl: "https://www.linkedin.com/in/x" }, EN)).toEqual({ langue: "en", source: "campagne" });
    expect(langueDuProspect({}, null)).toEqual({ langue: null, source: null });
    expect(langueDuProspect(undefined, undefined)).toEqual({ langue: null, source: null });
  });

  it("données abîmées : jamais d'exception", () => {
    for (const enrichedProfile of [null, "x", [], { linkedin: null }, { linkedin: { raw: { languages: "French", country_code: 33 } } }, { linkedin: { raw: { languages: [null, {}] } } }]) {
      expect(langueDuProspect({ enrichedProfile }, FR)).toEqual({ langue: "fr", source: "campagne" });
    }
  });
});

describe("langueDuTexte : la langue d'un texte précis l'emporte (réponse reçue, message réécrit à la main)", () => {
  it("son dernier message l'emporte sur son profil", () => {
    expect(langueDuTexte("Thank you for your message, could you send me your portfolio?", "fr")).toBe("en");
    expect(langueDuTexte("Bonjour, merci pour votre message, pouvez-vous me rappeler en janvier ?", "en")).toBe("fr");
  });
  it("message trop court pour juger, ou absent : la langue du prospect", () => {
    expect(langueDuTexte("Ok", "en")).toBe("en");
    expect(langueDuTexte(null, "fr")).toBe("fr");
    expect(langueDuTexte("Ok", null)).toBeNull();
  });
});

describe("aReecrirePourLangue : un texte de Naya dans la mauvaise langue ne se garde pas", () => {
  const texte = "Bonjour Alistair, vous arrivez chez Givenchy et la maison a une idée à jouer.";
  const l = { enrichedProfile: { langueMessages: "en" } };
  it("oui pour un texte généré, non pour un texte écrit à la main, déjà signalé, ou d'un prospect validé", () => {
    expect(aReecrirePourLangue({ body: texte, edited: false }, l, FR)).toBe(true);
    expect(aReecrirePourLangue({ body: texte, edited: true }, l, FR)).toBe(false);
    expect(aReecrirePourLangue({ body: texte, edited: false, defauts: [{ code: "langue" }] }, l, FR)).toBe(false);
    expect(aReecrirePourLangue({ body: texte, edited: false }, { ...l, validatedAt: new Date() }, FR)).toBe(false);
    expect(aReecrirePourLangue({ body: "Hello Alistair, a quick idea for Givenchy.", edited: false }, l, FR)).toBe(false);
    expect(aReecrirePourLangue({ body: texte, edited: false }, {}, null)).toBe(false);
  });
});
