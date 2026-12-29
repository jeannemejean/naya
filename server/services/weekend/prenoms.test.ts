import { describe, expect, it } from "vitest";
import { destinataire, membresAnonymes, poserPrenom, PRENOM } from "./prenoms";

const membre = (prenom: string, o = {}) => ({ prenom, estMoi: false, regime: "", exclusions: "", aime: "", aimePas: "", repasMaison: "les_deux", ...o });

describe("destinataire du message", () => {
  it("un prénom ou plusieurs : le jeton, et les espaces réduits", () => {
    expect(destinataire(" Milan \n", null, "fr")).toEqual({ nom: "Milan", plusieurs: false, quoi: null });
    for (const q of ["Milan et Léa", "Milan, Léa", "Milan & Léa", "Milan and Léa"]) expect(destinataire(q, null, "fr")).toMatchObject({ nom: q, plusieurs: true });
    for (const q of ["Anne-Marie", "Léa M.", "D'Arcy", "Élodie"]) expect(destinataire(q, null, "fr").nom).toBe(q);
  });
  it("ce qui n'est pas un prénom ne sert jamais de nom", () => {
    for (const q of ["mes parents", "Mes parents", "ma sœur", "Ma Sœur", "ma sœur Julie", "milan", "", "  ", "Les Voisins", "Milan [x]", `Milan ${"A".repeat(80)}`])
      expect([q, destinataire(q, null, "fr").nom]).toEqual([q, null]);
    expect(destinataire(null, "un café", "fr")).toEqual({ nom: null, plusieurs: false, quoi: "un café" });
  });
  it("le prénom sort aussi du « quoi » : casse, accents, mots entiers", () => {
    expect(destinataire("Léa", "ciné avec léa, puis LEA et Léana", "fr").quoi).toBe(`ciné avec ${PRENOM}, puis ${PRENOM} et Léana`);
    expect(destinataire("Milan et Léa", "ciné, Léa et Milan", "fr").quoi).toBe(`ciné, ${PRENOM}`);
    expect(destinataire("Milan et Léa", "ciné avec Léa", "fr").quoi).toBe(`ciné avec ${PRENOM}`);
    expect(destinataire("A.B (x", "voir a.b (x", "fr").quoi).toBe("voir toi");
  });
  it("sans prénom reconnu, rien de « qui » ne reste dans le « quoi »", () => {
    expect(destinataire("milan", "un café avec Milan", "fr").quoi).toBe("un café avec toi");
    expect(destinataire("ma sœur Julie", "un café avec Julie dans ma ville", "fr").quoi).toBe("un café avec toi dans ma ville");
    expect(destinataire("my sister", "coffee with my sister", "en").quoi).toBe("coffee with you");
  });
});

describe("poserPrenom", () => {
  it("remet le nom tel quel, même avec « $& »", () => {
    expect(poserPrenom(`Coucou ${PRENOM}, un café ?`, "Mi$&lan")).toBe("Coucou Mi$&lan, un café ?");
  });
  it("jeton absent, répété ou abîmé : rien", () => {
    for (const m of ["Coucou, un café ?", `${PRENOM} ${PRENOM}`, "Coucou [Prénom] !", `${PRENOM}, dis [prenom]`, "Coucou PRENOM", `[${PRENOM}]`]) expect([m, poserPrenom(m, "Milan")]).toEqual([m, null]);
  });
  it("sans nom attendu : aucun jeton toléré", () => {
    expect(poserPrenom("Coucou, un café ?", null)).toBe("Coucou, un café ?");
    expect(poserPrenom(`Coucou ${PRENOM} !`, null)).toBeNull();
  });
  it("300 caractères ou plus une fois le nom posé : rien", () => {
    expect(poserPrenom(`${PRENOM}${"a".repeat(290)}`, "Milan")).toHaveLength(295);
    expect(poserPrenom(`${PRENOM}${"a".repeat(295)}`, "Milan")).toBeNull();
  });
});

describe("membresAnonymes", () => {
  it("numérotés, et leurs prénoms retirés des textes de tous", () => {
    const [a, b] = membresAnonymes([membre("Jeanne", { exclusions: "arachides (Jeanne et Milan)" }), membre("Milan", { aime: "les pâtes de jeanne", aimePas: "MILAN déteste le chou" })]);
    expect(a).toMatchObject({ prenom: "Personne 1", exclusions: "arachides (Personne 1 et Personne 2)" });
    expect(b).toMatchObject({ prenom: "Personne 2", aime: "les pâtes de Personne 1", aimePas: "Personne 2 déteste le chou" });
  });
  it("un prénom qui est aussi un aliment ne fait jamais perdre une exclusion", () => {
    const [a] = membresAnonymes([membre("Clémentine", { exclusions: "Clémentine, kiwi, jus de clémentine", regime: "sans clémentine" })]);
    expect(a).toMatchObject({ exclusions: "Clémentine, kiwi, jus de clémentine", regime: "sans clémentine" });
  });
  it("un prénom vide ne casse rien", () => {
    expect(membresAnonymes([membre(" ", { exclusions: "noix" })])[0]).toMatchObject({ prenom: "Personne 1", exclusions: "noix" });
  });
});
