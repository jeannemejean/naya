import { describe, it, expect } from "vitest";
import { lignesNaya } from "./lignes";

const prop = (id: number, outil: string, o: any = {}) => ({ id, outil, changements: [], objectif: null, ...o });
const vide = { propositions: [] as any[], allegementId: null, demanderProfil: false, cloture: null, reconciliation: null };

describe("lignesNaya", () => {
  it("un titre exact et une durée par question", () => {
    const l = lignesNaya({
      ...vide,
      propositions: [
        prop(1, "proposer_etapes", { objectif: { titre: "Refaire le site" } }),
        prop(2, "proposer_plan", { objectif: { titre: "Lancer l'offre" } }),
        prop(3, "rattacher_chaine"),
        prop(4, "corriger_profil"),
        prop(5, "basculer_campagnes"),
        prop(6, "retenir_regle", { changements: [{ libelle: "Règle", avant: null, apres: "Ton direct" }] }),
        prop(7, "reprendre_regles"),
        prop(8, "trier_taches"),
      ],
      allegementId: 9, demanderProfil: true,
    });
    expect(l.map((x) => x.titre)).toEqual([
      "Répondre à Naya : les étapes de « Refaire le site »",
      "Répondre à Naya : les étapes de « Lancer l'offre »",
      "Répondre à Naya : rattacher une chaîne",
      "Répondre à Naya : ton profil",
      "Répondre à Naya : alléger tes campagnes",
      "Répondre à Naya : retenir « Ton direct »",
      "Répondre à Naya : ce que tu m'as déjà dit",
      "Répondre à Naya : trier ce qui traîne",
      "Répondre à Naya : alléger ta journée ?",
      "Répondre à Naya : quand travailles-tu le mieux ?",
    ]);
    expect(l.every((x) => x.duree === 2 && x.genre === "question")).toBe(true);
    expect(l[0].action).toEqual({ kind: "proposition", id: 1, outil: "proposer_etapes" });
    expect(l.find((x) => x.cle === "allegement-9")?.action).toEqual({ kind: "proposition", id: 9, outil: "alleger_journee" });
    expect(l.find((x) => x.cle === "profil")?.action).toEqual({ kind: "profil" });
  });
  it("une règle proposée emporte sa marque, sa portée et son texte (la carte s'affiche telle quelle, même règle de réponse)", () => {
    const ch = [{ libelle: "Règle", avant: null, apres: "Pas d'échange de contenu en commentaire" }];
    const l = lignesNaya({ ...vide, propositions: [prop(20, "retenir_regle", { projetId: 16 }), prop(21, "retenir_regle", { portee: "communaute", projetId: 16, changements: ch }), prop(7, "reprendre_regles")] });
    expect(l.map((x) => x.action)).toEqual([
      { kind: "proposition", id: 20, outil: "retenir_regle", projetId: 16, portee: "contenu", changements: [] },
      { kind: "proposition", id: 21, outil: "retenir_regle", projetId: 16, portee: "communaute", changements: ch },
      { kind: "proposition", id: 7, outil: "reprendre_regles" },
    ]);
  });
  it("un outil inconnu est ignoré", () => {
    expect(lignesNaya({ ...vide, propositions: [prop(1, "inconnu")] })).toEqual([]);
  });
  it("gestes : liste du vendredi et ce qui attend une suite, 5 min, après les questions", () => {
    const l = lignesNaya({ ...vide, propositions: [prop(3, "rattacher_chaine")], cloture: [{}, {}], reconciliation: [{}, {}, {}] });
    expect(l.map((x) => [x.titre, x.duree, x.genre])).toEqual([
      ["Répondre à Naya : rattacher une chaîne", 2, "question"],
      ["Trancher la liste du vendredi", 5, "geste"],
      ["Décider de ce qui attend une suite (3)", 5, "geste"],
    ]);
  });
  it("listes vides : aucune ligne", () => {
    expect(lignesNaya({ ...vide, cloture: [], reconciliation: [] })).toEqual([]);
  });
  it("clés uniques et stables", () => {
    const l = lignesNaya({ ...vide, propositions: [prop(1, "rattacher_chaine")], allegementId: 2, demanderProfil: true, cloture: [{}], reconciliation: [{}] });
    expect(l.map((x) => x.cle)).toEqual(["proposition-1", "allegement-2", "profil", "cloture", "reconciliation"]);
  });
  it("chaque ligne a une raison", () => {
    const l = lignesNaya({ ...vide, propositions: [prop(1, "rattacher_chaine")], cloture: [{}] });
    expect(l.every((x) => x.raison.length > 0)).toBe(true);
  });
});

describe("lignesNaya — bilan d'un essai (atelier v2)", () => {
  it("un essai en bilan → une question qui mène à l'atelier", () => {
    expect(lignesNaya({ ...vide, essaisEnBilan: [{ id: 3, titre: "Carrousels décryptage" }] })).toEqual([{
      cle: "essai-3", genre: "question", titre: "Répondre à Naya : bilan de ton essai « Carrousels décryptage »",
      raison: "Naya attend ta réponse · 2 min", duree: 2, action: { kind: "lien", href: "/atelier#envies" },
    }]);
  });
});

describe("lignesNaya — la question du jour", () => {
  const question = { projetId: 7, cle: "tarifs" as const, objectifId: null, question: "À quels prix vends-tu Lune ?", sert: "Sert aux devis", saisie: "texte" as const };
  it("le titre est la question elle-même, et la ligne dit à quoi elle sert", () => {
    expect(lignesNaya({ ...vide, question })).toEqual([{
      cle: "question-7-tarifs", genre: "question", titre: "À quels prix vends-tu Lune ?", raison: "Sert aux devis · 1 min", duree: 2, action: { kind: "repondre", question },
    }]);
  });
  it("déjà trois choses à trancher : elle attend demain", () => {
    const l = lignesNaya({ ...vide, question, propositions: [prop(1, "rattacher_chaine"), prop(2, "corriger_profil"), prop(3, "reprendre_regles")] });
    expect(l.some((x) => x.action.kind === "repondre")).toBe(false);
  });
});
