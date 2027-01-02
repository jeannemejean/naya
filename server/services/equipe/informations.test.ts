// Ce que Naya doit savoir d'un projet : ce qui manque, et LA question du jour. PUR.
import { describe, it, expect } from "vitest";
import { MASQUE_DU_JOUR, cleMasque, consigneManques, manques, questionDuJour, type EtatProjet } from "./informations";
import { CHEFS, consigneEquipe } from "./roles";
import { CLES_INFORMATION, lireResultat } from "@shared/equipe";

const maintenant = new Date("2026-12-16T09:00:00Z");
const JOUR = "2026-12-16";
const plein = { offre: "Audit éditorial", tarifs: "1 200 €", cible: "Marques beauté", douleur: "Pas de ligne", positionnement: "Éditorial", parcours: "Appel puis devis", succes: "Cas Lune", contraintes: "3 jours par semaine", revenu: "6 000 €" };
const projet = (over: Partial<EtatProjet> = {}): EtatProjet => ({
  id: 7, nom: "Lune", priorite: "primary", statut: "active", intention: "revenue-now", note: "Deux devis en attente", noteLe: new Date("2026-12-10"),
  adn: plein, preuves: 1, objectifs: [], reponses: new Map(), ...over,
});
const objectif = (over = {}) => ({ id: 12, titre: "Signer 3 clients", type: "revenue", mode: "revenue", cible: "3", actuel: "1", echeance: new Date("2027-01-31"), ...over });
const cles = (p: EtatProjet) => manques(p, maintenant).map((m) => m.cle);

describe("manques", () => {
  it("objectif porté par une stratégie : but, date et chiffre se règlent dans son onglet, pas de question ici", () =>
    expect(cles(projet({ objectifs: [objectif({ cible: null, actuel: null, echeance: null, strategie: true })] }))).toEqual([]));
  it("tout est connu : rien à demander", () => expect(cles(projet())).toEqual([]));
  it("une valeur de remplissage ne compte pas comme connue", () => {
    expect(cles(projet({ adn: { ...plein, tarifs: "à définir", offre: "Non renseigné" } }))).toEqual(["offre", "tarifs"]);
  });
  it("une réponse déjà donnée n'est pas redemandée, même si le champ est resté vide", () => {
    expect(cles(projet({ adn: { ...plein, tarifs: null }, reponses: new Map([["tarifs", { texte: "900 €", le: maintenant }]]) }))).toEqual([]);
  });
  it("le chiffre d'un objectif se redemande après deux semaines, pas avant", () => {
    const avec = (le: string) => cles(projet({ objectifs: [objectif()], reponses: new Map([["objectif_actuel:o12", { texte: "1", le: new Date(le) }]]) }));
    expect(avec("2026-12-10")).toEqual([]);
    expect(avec("2026-11-20")).toEqual(["objectif_actuel"]);
  });
  it("sans chiffre à atteindre, on demande la cible avant le chiffre du jour", () => {
    expect(cles(projet({ objectifs: [objectif({ cible: null })] }))).toEqual(["objectif_cible"]);
  });
  it("un projet sans visée commerciale ne s'entend pas demander ses prix", () => {
    expect(cles(projet({ intention: "none", adn: { ...plein, tarifs: null, revenu: null, parcours: null } }))).toEqual([]);
  });
});

describe("questionDuJour", () => {
  const p = projet({ adn: { ...plein, tarifs: null, succes: null } });
  it("la plus utile, sur le projet prioritaire, avec le nom du projet", () => {
    const fond = projet({ id: 8, nom: "Fond", priorite: "background", adn: { ...plein, offre: null } });
    expect(questionDuJour([fond, p], {}, JOUR, maintenant, "fr")).toMatchObject({ projetId: 7, cle: "tarifs", question: "À quels prix vends-tu Lune ?" });
  });
  it("une seule par jour ; remise à plus tard, elle laisse la place à la suivante", () => {
    expect(questionDuJour([p], { [MASQUE_DU_JOUR]: "2026-12-17" }, JOUR, maintenant, "fr")).toBeNull();
    expect(questionDuJour([p], { [cleMasque(7, "tarifs", null)]: "2027-01-06" }, JOUR, maintenant, "fr")?.cle).toBe("succes");
    expect(questionDuJour([p], { [cleMasque(7, "tarifs", null)]: JOUR }, JOUR, maintenant, "fr")?.cle).toBe("tarifs");
  });
  it("un projet en pause ne pose pas de question", () => expect(questionDuJour([{ ...p, statut: "paused" }], {}, JOUR, maintenant, "fr")).toBeNull());
  it("dans la langue du compte", () => expect(questionDuJour([p], {}, JOUR, maintenant, "en")?.question).toBe("What are your prices for Lune?"));
  it("sur un objectif : la question le porte, pour pouvoir dire qu'il a changé ; sur le reste, non", () => {
    const o = projet({ objectifs: [objectif({ titre: "Publier régulièrement, avec des photos. ", mode: "exploration", cible: null, echeance: null })] });
    const q = questionDuJour([o], {}, JOUR, maintenant, "fr");
    expect(q).toMatchObject({ cle: "objectif_echeance", objectifId: 12, objectif: { titre: "Publier régulièrement, avec des photos. ", echeance: null } });
    // Entre guillemets insécables, sans le point de la phrase : « … photos » : pour quelle date ?
    expect(q?.question).toBe("«\u00a0Publier régulièrement, avec des photos\u00a0»\u00a0: pour quelle date\u00a0?");
    expect(questionDuJour([projet({ objectifs: [objectif({ cible: null })] })], {}, JOUR, maintenant, "fr")).toMatchObject({ cle: "objectif_cible", objectif: { echeance: "2027-01-31" } });
    expect(questionDuJour([p], {}, JOUR, maintenant, "fr")).not.toHaveProperty("objectif");
  });
  it("un nom de projet avec un « $& » reste tel quel", () => {
    expect(questionDuJour([{ ...p, nom: "A$&B" }], {}, JOUR, maintenant, "fr")?.question).toBe("À quels prix vends-tu A$&B ?");
  });
});

describe("consignes de l'équipe", () => {
  it("dix chefs, et chaque information a son chef", () => {
    expect(CHEFS).toHaveLength(10);
    const couvertes = new Set(CHEFS.flatMap((c) => c.informations));
    for (const c of CLES_INFORMATION) expect(couvertes.has(c), c).toBe(true);
    expect(consigneEquipe(4)).toContain("au plus 4 tâches");
  });
  it("rien ne manque : pas de bloc vide", () => expect(consigneManques([])).toBe(""));
});

describe("lireResultat (sortie de l'IA)", () => {
  it("garde la question et une clé connue ; une clé inventée devient null", () => {
    expect(lireResultat({ question: "Quel prix as-tu retenu ?", cle: "tarifs" })).toEqual({ question: "Quel prix as-tu retenu ?", cle: "tarifs" });
    expect(lireResultat({ question: "Quel prix as-tu retenu ?", cle: "prix_inconnu" })?.cle).toBeNull();
  });
  it("illisible : null, jamais d'erreur", () => { for (const v of [null, "x", [], {}, { question: 3 }, { question: "court" }]) expect(lireResultat(v)).toBeNull(); });
});
