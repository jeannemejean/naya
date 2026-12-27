import { describe, it, expect } from "vitest";
import { ongletDe, lienOnglet, ongletPourAutreProjet } from "./onglets";

describe("onglets de la page projet", () => {
  it("lit l'onglet dans l'URL ; inconnu ou absent → vue d'ensemble", () => {
    expect(ongletDe("?onglet=mesure", { estClient: false })).toBe("mesure");
    expect(ongletDe("onglet=fondations", { estClient: false })).toBe("fondations");
    expect(ongletDe("", { estClient: false })).toBe("ensemble");
    expect(ongletDe("?onglet=nimporte", { estClient: false })).toBe("ensemble");
  });
  it("« client » seulement pour un projet client", () => {
    expect(ongletDe("?onglet=client", { estClient: true })).toBe("client");
    expect(ongletDe("?onglet=client", { estClient: false })).toBe("ensemble");
  });
  it("liens : la vue d'ensemble n'a pas de paramètre", () => {
    expect(lienOnglet(7, "veille")).toBe("/projects/7?onglet=veille");
    expect(lienOnglet(7, "ensemble")).toBe("/projects/7");
  });
  it("changer de projet garde l'onglet, sauf « client » vers un projet perso", () => {
    expect(ongletPourAutreProjet("mesure", { estClient: false })).toBe("mesure");
    expect(ongletPourAutreProjet("client", { estClient: false })).toBe("ensemble");
    expect(ongletPourAutreProjet("client", { estClient: true })).toBe("client");
  });
});

import { cibleRedirection } from "./onglets";
describe("cibleRedirection — anciennes adresses", () => {
  it("attend les préférences du serveur avant de décider", () => {
    expect(cibleRedirection({ chargees: false, projetActif: null }, "mesure")).toBeNull();
  });
  it("projet actif connu → son onglet ; aucun → la liste des projets", () => {
    expect(cibleRedirection({ chargees: true, projetActif: 7 }, "mesure")).toBe("/projects/7?onglet=mesure");
    expect(cibleRedirection({ chargees: true, projetActif: null }, "veille")).toBe("/projects");
  });
});

import { lienDansProjet } from "./onglets";
describe("lienDansProjet — un lien vers une ancienne page devient l'onglet DU projet affiché", () => {
  it("/veille, /mesure, /fondations → onglet du projet ; autre page inchangée", () => {
    expect(lienDansProjet("/veille", 9)).toBe("/projects/9?onglet=veille");
    expect(lienDansProjet("/mesure", 9)).toBe("/projects/9?onglet=mesure");
    expect(lienDansProjet("/content-calendar", 9)).toBe("/content-calendar");
  });
});

import { cibleAppelsOffres, ongletsDuProjet } from "./onglets";
describe("avec les stratégies", () => {
  const perso = { estClient: false, strategies: true, appelsOffres: false }, concerne = { ...perso, appelsOffres: true };
  it("Stratégie est l'onglet par défaut, et remplace la vue d'ensemble", () => {
    for (const r of ["", "?onglet=ensemble", "?onglet=nimporte", "?onglet=strategie"]) expect(ongletDe(r, perso)).toBe("strategie");
    expect(ongletDe("?onglet=mesure", perso)).toBe("mesure");
    expect(ongletDe("?onglet=strategie", { estClient: false })).toBe("ensemble");
    expect(lienOnglet(7, "strategie")).toBe("/projects/7");
  });
  it("les onglets, dans l'ordre", () => {
    expect(ongletsDuProjet(perso)).toEqual(["strategie", "fondations", "reseaux", "veille", "mesure"]);
    expect(ongletsDuProjet({ ...concerne, estClient: true })).toEqual(["strategie", "fondations", "client", "veille", "mesure", "appels-offres"]);
    expect(ongletsDuProjet({ estClient: false })).toEqual(["ensemble", "fondations", "veille", "mesure", "reseaux"]);
    expect(ongletsDuProjet({ estClient: true, appelsOffres: true })).toEqual(["ensemble", "fondations", "veille", "mesure", "client"]);
  });
  it("Appels d'offres : seulement dans un projet concerné", () => {
    expect(ongletDe("?onglet=appels-offres", concerne)).toBe("appels-offres");
    expect(ongletDe("?onglet=appels-offres", perso)).toBe("strategie");
    expect(ongletDe("?onglet=appels-offres", { estClient: false, appelsOffres: true })).toBe("ensemble");
    expect(ongletPourAutreProjet("appels-offres", perso)).toBe("strategie");
    expect(ongletPourAutreProjet("reseaux", { ...perso, estClient: true })).toBe("client");
  });
  it("l'ancienne adresse des appels d'offres ouvre le projet concerné, avec l'appel demandé", () => {
    const projets = [{ id: 16, isPrimary: true, appelsOffres: false }, { id: 18, appelsOffres: true }, { id: 15, appelsOffres: true }];
    expect(cibleAppelsOffres(projets, "12")).toBe("/projects/15?onglet=appels-offres&ao=12");
    expect(cibleAppelsOffres([...projets, { id: 20, isPrimary: true, appelsOffres: true }], null)).toBe("/projects/20?onglet=appels-offres");
    expect(cibleAppelsOffres([{ id: 1, isPrimary: true }], "12")).toBe("/projects");
    expect(cibleAppelsOffres(projets, "12&x=1")).toBe("/projects/15?onglet=appels-offres");
  });
});
