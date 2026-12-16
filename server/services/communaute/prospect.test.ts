import { describe, expect, it } from "vitest";
import { fichePourMessage, prospectExistant } from "./prospect";

const auteur = (o: any = {}) => ({
  projectId: 15, socialAccountId: 6, type: "commentaire", auteurHandle: "lea.martin", auteurId: "lea.martin", auteurNom: null, texte: "c'est combien ?", ...o,
});
const linkedin = (nom: string) => auteur({ socialAccountId: -2, auteurHandle: nom, auteurId: nom });
const fiche = (o: any = {}) => ({ id: 1, name: "Léa", linkedinProviderId: null, linkedinUrl: null, instagramUrl: null, profileUrl: null, archivedAt: null, tags: null, ...o });

describe("prospectExistant", () => {
  it("même compte Instagram, quelle que soit la forme de l'adresse", () => {
    for (const f of [
      { instagramUrl: "https://www.instagram.com/Lea.Martin/" }, { instagramUrl: "instagram.com/lea.martin?hl=fr" }, { profileUrl: "https://instagram.com/lea.martin" },
    ]) expect(prospectExistant(auteur(), [fiche({ id: 4, name: "Autre" }), fiche({ id: 8, ...f })]), JSON.stringify(f)).toBe(8);
  });
  it("un compte voisin, une fiche archivée : personne", () => {
    expect(prospectExistant(auteur(), [fiche({ instagramUrl: "https://instagram.com/lea.martin2" })])).toBeNull();
    expect(prospectExistant(auteur(), [fiche({ instagramUrl: "https://instagram.com/lea.martin", archivedAt: new Date() })])).toBeNull();
  });
  it("Instagram : jamais rapproché par le seul nom", () => {
    expect(prospectExistant(auteur({ type: "message_prive", auteurNom: "Léa Martin" }), [fiche({ name: "Léa Martin" })])).toBeNull();
  });
  it("LinkedIn ne donne que le nom : une seule fiche à ce nom complet", () => {
    expect(prospectExistant(linkedin("Camille Durand"), [fiche({ id: 5, name: "camille  durand" })])).toBe(5);
    expect(prospectExistant(linkedin("Camille Durand"), [fiche({ id: 5, name: "Camille Durand" }), fiche({ id: 6, name: "Camille Durand" })])).toBeNull();
    expect(prospectExistant(linkedin("Camille"), [fiche({ id: 5, name: "Camille" })])).toBeNull();
  });
});

describe("fichePourMessage", () => {
  it("Instagram : le compte et son adresse", () => {
    expect(fichePourMessage("u", auteur())).toEqual({
      userId: "u", projectId: 15, name: "@lea.martin", instagramUrl: "https://instagram.com/lea.martin", profileUrl: "https://instagram.com/lea.martin",
      status: "discovered", platform: "instagram", notes: "Vu dans la Communauté (commentaire) : « c'est combien ? »",
    });
  });
  it("page LinkedIn : son nom, aucune adresse inventée", () => {
    const f = fichePourMessage("u", linkedin("Camille Durand"));
    expect(f).toMatchObject({ name: "Camille Durand", platform: "linkedin", instagramUrl: null, profileUrl: null });
    expect(fichePourMessage("u", linkedin("Acme"))).toMatchObject({ name: "Acme", instagramUrl: null, profileUrl: null });
  });
  it("Instagram sans identifiant lisible (nom affiché ou numéro) : pas d'adresse non plus", () => {
    expect(fichePourMessage("u", auteur({ type: "message_prive", auteurHandle: "Léa Martin", auteurNom: "Léa Martin", auteurId: "178414" })))
      .toMatchObject({ name: "Léa Martin", platform: "instagram", instagramUrl: null, profileUrl: null });
    expect(fichePourMessage("u", auteur({ type: "message_prive", auteurHandle: "17841400000000000", auteurId: "17841400000000000" })).instagramUrl).toBeNull();
  });
  it("un long message est coupé", () => {
    expect(fichePourMessage("u", auteur({ texte: "a".repeat(200) })).notes!.length).toBeLessThan(130);
  });
});
