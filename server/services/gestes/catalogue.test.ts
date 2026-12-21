import { describe, expect, it } from "vitest";
import { ELEMENTS, GESTES_MAX, elementDe, texteCatalogue, verifierChamps, verifierLot } from "./catalogue";

const el = (nom: string) => {
  const e = elementDe(nom);
  if (!e) throw new Error(nom);
  return e;
};

describe("catalogue des gestes", () => {
  it("couvre les éléments de l'étape 1, et seulement eux", () => {
    expect([...ELEMENTS]).toEqual(["projet", "objectif", "jalon", "tache", "liste", "element_liste", "note", "contenu", "campagne"]);
    expect(elementDe("persona")).toBeNull();
    expect(elementDe("abonnement")).toBeNull();
  });

  it("ferme ranger là où Naya n'a pas de corbeille, et la création des contenus", () => {
    for (const n of ["projet", "objectif", "jalon", "liste", "element_liste", "campagne"]) expect(el(n).gestes.ranger).toMatch(/\S/);
    for (const n of ["tache", "note", "contenu"]) expect(el(n).gestes.ranger).toBeNull();
    expect(el("contenu").gestes.creer).toMatch(/naya_ajouter_contenus/);
    expect(el("liste").gestes.modifier).toMatch(/element_liste/);
  });

  it("le texte du catalogue nomme chaque élément, ses champs et ce qui reste fermé", () => {
    const t = texteCatalogue();
    for (const n of ELEMENTS) expect(t).toContain(n);
    expect(t).toContain("mode_reussite");
    expect(t).toContain("abonnement");
    expect(t).toContain(String(GESTES_MAX));
  });
});

describe("verifierChamps", () => {
  it("rend les valeurs nettoyées d'une tâche à créer", () => {
    const r = verifierChamps(el("tache"), "creer", { titre: "  Écrire le brief ", jour: "2026-12-23", heure: "09:30", duree: 45, jalon: 7, priorite: 1 });
    expect(r).toEqual({ ok: true, valeurs: { titre: "Écrire le brief", jour: "2026-12-23", heure: "09:30", duree: 45, jalon: 7, priorite: 1 } });
  });

  it("refuse un champ requis absent, un champ inconnu, un champ fermé au geste", () => {
    expect(verifierChamps(el("tache"), "creer", { jour: "2026-12-23" })).toEqual({ ok: false, erreur: expect.stringContaining("« titre » manque") });
    const inconnu = verifierChamps(el("projet"), "modifier", { abonnement: "pro" });
    expect(inconnu).toEqual({ ok: false, erreur: expect.stringContaining("« abonnement » n'est pas un champ d'un projet") });
    expect((inconnu as any).erreur).toContain("note_statut");
    expect(verifierChamps(el("objectif"), "modifier", { projet: 3 })).toEqual({ ok: false, erreur: expect.stringContaining("« projet » ne se modifie pas") });
    expect(verifierChamps(el("tache"), "modifier", { jalon: 3 })).toEqual({ ok: false, erreur: expect.stringContaining("« jalon » ne se modifie pas") });
  });

  it("vérifie les types : jour, heure, choix, entier, booléen, référence", () => {
    expect(verifierChamps(el("tache"), "modifier", { jour: "23/12/2026" })).toMatchObject({ ok: false, erreur: expect.stringContaining("AAAA-MM-JJ") });
    expect(verifierChamps(el("tache"), "modifier", { jour: "2026-02-30" })).toMatchObject({ ok: false });
    expect(verifierChamps(el("tache"), "modifier", { heure: "24:00" })).toMatchObject({ ok: false, erreur: expect.stringContaining("HH:MM") });
    expect(verifierChamps(el("projet"), "modifier", { statut: "archived" })).toMatchObject({ ok: false, erreur: expect.stringContaining("active, paused, incubating") });
    expect(verifierChamps(el("tache"), "modifier", { duree: 0 })).toMatchObject({ ok: false });
    expect(verifierChamps(el("tache"), "modifier", { terminee: "oui" })).toMatchObject({ ok: false });
    expect(verifierChamps(el("tache"), "creer", { titre: "x", projet: "Atelier" })).toMatchObject({ ok: false, erreur: expect.stringContaining("identifiant") });
  });

  it("efface un champ effaçable avec null, jamais un champ qui ne l'est pas", () => {
    expect(verifierChamps(el("objectif"), "modifier", { echeance: null, description: "" })).toEqual({ ok: true, valeurs: { echeance: null, description: null } });
    expect(verifierChamps(el("tache"), "modifier", { titre: null })).toMatchObject({ ok: false });
    expect(verifierChamps(el("tache"), "modifier", { titre: "   " })).toMatchObject({ ok: false });
  });

  it("refuse un texte trop long et une modification vide", () => {
    expect(verifierChamps(el("tache"), "modifier", { titre: "a".repeat(201) })).toMatchObject({ ok: false, erreur: expect.stringContaining("200") });
    expect(verifierChamps(el("note"), "modifier", {})).toMatchObject({ ok: false, erreur: expect.stringContaining("aucun champ") });
    expect(verifierChamps(el("note"), "modifier", null)).toMatchObject({ ok: false });
  });

  it("une tâche à créer avec une heure demande un jour", () => {
    expect(verifierChamps(el("tache"), "creer", { titre: "x", heure: "10:00" })).toMatchObject({ ok: false, erreur: expect.stringContaining("une heure demande un jour") });
  });

  it("une liste se crée avec ses éléments ; un élément vide est refusé", () => {
    expect(verifierChamps(el("liste"), "creer", { titre: "Courses", elements: [" pain ", "lait"] }))
      .toEqual({ ok: true, valeurs: { titre: "Courses", elements: ["pain", "lait"] } });
    expect(verifierChamps(el("liste"), "creer", { titre: "Courses", elements: ["pain", " "] })).toMatchObject({ ok: false });
  });

  it("le statut d'un jalon ne se donne pas à la création (il naît verrouillé)", () => {
    expect(verifierChamps(el("jalon"), "creer", { projet: 1, titre: "Lancement", statut: "active" })).toMatchObject({ ok: false, erreur: expect.stringContaining("« statut »") });
    expect(verifierChamps(el("jalon"), "modifier", { statut: "unlocked" })).toEqual({ ok: true, valeurs: { statut: "unlocked" } });
  });

  it("un contenu ne s'ouvre jamais à la validation ni à la programmation", () => {
    for (const champ of ["valide", "autoPost", "contentStatus", "compte", "statut"]) {
      expect(verifierChamps(el("contenu"), "modifier", { [champ]: true })).toMatchObject({ ok: false });
    }
  });

  it("une campagne ne prend jamais de statut", () => {
    expect(verifierChamps(el("campagne"), "creer", { nom: "Noël", objectif: "Vendre", statut: "active" })).toMatchObject({ ok: false });
  });
});

describe("verifierLot", () => {
  it("demande entre 1 et 50 éléments", () => {
    expect(verifierLot([], "tâche")).toMatch(/au moins un/);
    expect(verifierLot(Array(51).fill({}), "tâche")).toMatch(/50/);
    expect(verifierLot("x" as any, "tâche")).toMatch(/liste/);
    expect(verifierLot([{}], "tâche")).toBeNull();
  });
});
