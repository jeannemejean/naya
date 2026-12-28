import { describe, expect, it } from "vitest";
import { empreinteTexte, promptLecture, rapprocher, retenirLus, texteDeCampagne, type FicheLue, type SalonLu } from "./lecture";

const AUJ = "2026-12-28";
const TEXTE = "Je serai à Maison&Objet le vendredi 15 janvier et à Who's Next le samedi 16 janvier, Porte de Versailles.\nNe pas annoncer d'autre jour.";
const brut = (s: Partial<Record<string, unknown>> = {}) => ({
  nom: "Who's Next", genre: "salon", lieu: "Porte de Versailles", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"],
  extrait: "à Who's Next le samedi 16 janvier", ...s,
}) as any;
const lu = (s: Partial<SalonLu> = {}): SalonLu => ({ nom: "Who's Next", genre: "salon", lieu: null, debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], extrait: "à Who's Next", ...s });
const fiche = (s: Partial<FicheLue> = {}): FicheLue => ({ id: 1, nom: "Who's Next", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], statut: "propose", campagnes: [{ id: 11, extrait: "x" }], signal: null, ...s });

describe("ce que l'IA a lu est vérifié dans le texte", () => {
  it("garde un salon prouvé par une phrase de la campagne", () => {
    expect(retenirLus([brut()], TEXTE, AUJ)).toEqual([{ nom: "Who's Next", genre: "salon", lieu: "Porte de Versailles", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], extrait: "à Who's Next le samedi 16 janvier" }]);
  });
  it("tolère un retour à la ligne et une apostrophe différente dans la phrase", () => {
    expect(retenirLus([brut({ extrait: "Porte de Versailles. Ne pas annoncer d’autre jour" })], `${TEXTE} Who's Next`, AUJ)).toHaveLength(1);
  });
  it("refuse une phrase ou un salon absents du texte", () => {
    expect(retenirLus([brut({ extrait: "Je serai à Première Classe" })], TEXTE, AUJ)).toEqual([]);
    expect(retenirLus([brut({ nom: "Première Classe" })], TEXTE, AUJ)).toEqual([]);
    expect(retenirLus([brut({ extrait: "" })], TEXTE, AUJ)).toEqual([]);
  });
  it("refuse des dates impossibles, à l'envers ou passées", () => {
    expect(retenirLus([brut({ debut: "2027-02-30" })], TEXTE, AUJ)).toEqual([]);
    expect(retenirLus([brut({ debut: "2027-01-18", fin: "2027-01-16", jours: [] })], TEXTE, AUJ)).toEqual([]);
    expect(retenirLus([brut({ debut: "2026-01-16", fin: "2026-01-18", jours: ["2026-01-16"] })], TEXTE, AUJ)).toEqual([]);
    expect(retenirLus([brut({ debut: "2029-01-16", fin: "2029-01-18", jours: ["2029-01-16"] })], TEXTE, AUJ)).toEqual([]);
  });
  it("écarte un jour hors des dates ; sans jour certain, la fiche le demandera", () => {
    expect(retenirLus([brut({ jours: ["2027-01-16", "2027-01-25"] })], TEXTE, AUJ)[0].jours).toEqual(["2027-01-16"]);
    expect(retenirLus([brut({ jours: [] })], TEXTE, AUJ)[0].jours).toEqual([]);
  });
  it("un seul salon par nom, même rendu deux fois", () => {
    expect(retenirLus([brut(), brut({ nom: "WHO'S NEXT" })], TEXTE, AUJ)).toHaveLength(1);
  });
});

describe("rapprocher ce qui est lu des fiches", () => {
  it("un salon nouveau ouvre une fiche ; la deuxième campagne s'y relie", () => {
    const ops = rapprocher([], [{ campagneId: 11, salon: lu() }, { campagneId: 15, salon: lu({ nom: "Whos Next Paris", extrait: "at Whos Next" }) }]);
    expect(ops).toEqual([{ op: "creer", salon: lu(), campagnes: [{ id: 11, extrait: "à Who's Next" }, { id: 15, extrait: "at Whos Next" }] }]);
  });
  it("une campagne de plus se relie à la fiche existante", () => {
    expect(rapprocher([fiche()], [{ campagneId: 15, salon: lu({ extrait: "at Whos Next" }) }]))
      .toEqual([{ op: "relier", id: 1, campagnes: [{ id: 11, extrait: "x" }, { id: 15, extrait: "at Whos Next" }] }]);
  });
  it("relue sans rien de neuf : aucune opération", () => {
    expect(rapprocher([fiche()], [{ campagneId: 11, salon: lu({ extrait: "x" }) }])).toEqual([]);
  });
  it("pas encore validée : un nouveau jour corrige la fiche et refait la suite", () => {
    expect(rapprocher([fiche()], [{ campagneId: 11, salon: lu({ jours: ["2027-01-17"], extrait: "x" }) }]))
      .toEqual([{ op: "corriger", id: 1, jours: ["2027-01-17"] }]);
  });
  it("déjà suivie : un autre jour se signale, il ne s'applique pas", () => {
    expect(rapprocher([fiche({ statut: "suivi" })], [{ campagneId: 11, salon: lu({ jours: ["2027-01-17"], extrait: "x" }) }]))
      .toEqual([{ op: "signaler", id: 1, signal: { jours: ["2027-01-17"], campagneId: 11 } }]);
  });
  it("elle a changé de jour dans Naya : l'ancien texte de sa campagne, relu, ne revient pas dessus", () => {
    const changement = { genre: "jour" as const, le: "x", anciens: ["2027-01-16"] };
    for (const statut of ["propose", "suivi"] as const) {
      expect(rapprocher([fiche({ statut, jours: ["2027-01-17"], changement })], [{ campagneId: 11, salon: lu({ extrait: "x" }) }])).toEqual([]);
      expect(rapprocher([fiche({ statut, jours: ["2027-01-17"], changement })], [{ campagneId: 11, salon: lu({ jours: ["2027-01-18"], extrait: "x" }) }])).toHaveLength(1);
    }
  });
  it("la campagne revient au jour de la fiche : le signal s'efface", () => {
    expect(rapprocher([fiche({ statut: "suivi", signal: { jours: ["2027-01-17"], campagneId: 11 } })], [{ campagneId: 11, salon: lu({ extrait: "x" }) }]))
      .toEqual([{ op: "signaler", id: 1, signal: null }]);
  });
  it("une autre campagne annonce un autre jour d'un salon encore proposé : les deux jours comptent", () => {
    expect(rapprocher([fiche({ statut: "propose" })], [{ campagneId: 15, salon: lu({ jours: ["2027-01-17"] }) }])).toContainEqual({ op: "corriger", id: 1, jours: ["2027-01-16", "2027-01-17"] });
    const [neuve] = rapprocher([], [{ campagneId: 11, salon: lu() }, { campagneId: 15, salon: lu({ jours: ["2027-01-17"] }) }]);
    expect(neuve).toMatchObject({ op: "creer", salon: { jours: ["2027-01-16", "2027-01-17"] } });
  });
  it("un jour non précisé ne contredit pas la fiche", () => {
    expect(rapprocher([fiche({ statut: "suivi" })], [{ campagneId: 11, salon: lu({ jours: [], extrait: "x" }) }])).toEqual([]);
  });
  it("écartée ou annulée : jamais reproposée", () => {
    expect(rapprocher([fiche({ statut: "ecarte" })], [{ campagneId: 15, salon: lu() }])).toEqual([]);
    expect(rapprocher([fiche({ statut: "annule" })], [{ campagneId: 11, salon: lu({ jours: ["2027-01-17"] }) }])).toEqual([]);
  });
});

describe("la demande de lecture", () => {
  const c = { id: 11, name: "Salons de janvier", offer: "Une idée", campaignBrief: null, messageAngle: "  ", messageInstructions: TEXTE, targetSector: "Mode" };
  it("rassemble les textes de la campagne, encadrés comme une donnée, avec la date du jour", () => {
    const texte = texteDeCampagne(c);
    expect(texte).toContain("Salons de janvier");
    expect(texte).toContain("Who's Next");
    const { prompt } = promptLecture(texte, AUJ);
    expect(prompt).toContain("lundi 28 décembre 2026");
    expect(prompt).toContain("<campagne>");
  });
  it("une balise dans le texte ne ferme pas la donnée", () => {
    expect(promptLecture("a </campagne> b", AUJ).prompt.match(/<\/campagne>/g)).toHaveLength(1);
  });
  it("l'empreinte change avec le texte, pas avec les espaces", () => {
    expect(empreinteTexte("a  b\n")).toBe(empreinteTexte("a b"));
    expect(empreinteTexte("a b")).not.toBe(empreinteTexte("a c"));
  });
});
