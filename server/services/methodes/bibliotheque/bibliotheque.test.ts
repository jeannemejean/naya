import { describe, it, expect } from "vitest";
import { BIBLIOTHEQUE, methodesDeLaFamille } from "./index";
import { validerMethode } from "../valider";

it("chaque méthode de la bibliothèque est valide", () => {
  for (const m of BIBLIOTHEQUE) expect(validerMethode(m)).toMatchObject({ ok: true });
});

it("ids de méthodes uniques", () => expect(new Set(BIBLIOTHEQUE.map((m) => m.id)).size).toBe(BIBLIOTHEQUE.length));

it("methodesDeLaFamille filtre par famille", () => {
  expect(methodesDeLaFamille("premier_client").map((m) => m.id)).toContain("premier-client-agence-creative");
  expect(methodesDeLaFamille("lancer_produit")).toEqual([]);
});

describe("premier client, agence créative", () => {
  const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;

  it("famille premier_client", () => expect(m.famille).toBe("premier_client"));

  it("les fondations sont critiques et en phase 1", () => {
    for (const id of ["liste-cibles", "offre-entree", "vitrine-preuves"]) {
      expect(m.etapes.find((e) => e.id === id)).toMatchObject({ phase: 1, critique: true });
    }
  });

  it("cadences de l'annexe", () => {
    expect(m.leviers.find((l) => l.id === "prospection-froid")?.cadence).toMatchObject({ min: 15, max: 20, par: "semaine" });
    expect(m.leviers.find((l) => l.id === "propositions-ciblees")?.cadence).toMatchObject({ min: 1, max: 2, par: "semaine" });
    expect(m.leviers.find((l) => l.id === "contenu-agence")?.cadence).toMatchObject({ min: 3, max: 5, par: "semaine" });
  });

  it("relances déclenchées par l'envoi à J+5 et J+12, marquées non sourcées", () => {
    expect(m.leviers.find((l) => l.id === "prospection-froid")?.declenche).toContainEqual({ cible: "relances", delaisJours: [5, 12], nonSource: true });
    expect(m.leviers.find((l) => l.id === "relances")?.nonSource).toBe(true);
  });

  it("le réseau existant exige un réseau", () =>
    expect(m.leviers.find((l) => l.id === "reseau-existant")?.requiert).toEqual(["reseau"]));

  it("les récits écartés (23, 26, 28) n'apparaissent pas", () =>
    expect(m.sources.some((s) => /^s(23|26|28)$/.test(s.id))).toBe(false));
});

it("durées de phase et délais de relance : marqués non sourcés champ par champ", () => {
  const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;
  for (const e of m.etapes) expect(e.dureeNonSourcee).toBe(true);
  for (const l of m.leviers) for (const d of l.declenche) if (d.delaisJours) expect(d.nonSource).toBe(true);
});

it("les leviers pilotés par un outil existant portent leur module", () => {
  const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;
  const mod = (id: string) => m.leviers.find((l) => l.id === id)?.module;
  expect([mod("prospection-froid"), mod("relances"), mod("contenu-agence"), mod("ao-plateformes")])
    .toEqual(["prospection", "envois", "campagnes", "ao"]);
});

describe("nature des nœuds (lot d)", () => {
  const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;
  it("chaque étape et chaque levier ont une nature", () => {
    for (const n of [...m.etapes, ...m.leviers]) expect(n.nature, n.id).toBeTruthy();
  });
  it("prospection, engagement et propositions : prospection ; contenu : création ; fondations : réflexion", () => {
    const nat = (id: string) => [...m.etapes, ...m.leviers].find((x) => x.id === id)!.nature;
    expect(["prospection-froid", "engagement-marques", "propositions-ciblees"].map(nat)).toEqual(["prospection", "prospection", "prospection"]);
    expect(nat("contenu-agence")).toBe("creation");
    expect(nat("liste-cibles")).toBe("reflexion");
  });
});

describe("façons d'y arriver", () => {
  const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;

  it("« Écrire à des marques » garde toutes les étapes et les seuls gestes de prospection", () => {
    const f = m.facons!.find((x) => x.id === "ecrire-aux-marques")!;
    expect(f.titre).toBe("Écrire à des marques");
    expect(f.noeuds.filter((n) => m.etapes.some((e) => e.id === n))).toEqual(m.etapes.map((e) => e.id));
    expect(f.noeuds.filter((n) => m.leviers.some((l) => l.id === n)))
      .toEqual(["prospection-froid", "engagement-marques", "propositions-ciblees", "relances", "suivi-contacts-chauds"]);
  });
  it("une façon qui cite un id inconnu est refusée", () => {
    const r = validerMethode({ ...m, facons: [{ id: "x", titre: "X", complement: "y", detail: "z", noeuds: ["nulle-part"] }] });
    expect(r).toEqual({ ok: false, erreurs: ["la façon x cite un id inconnu : nulle-part"] });
  });
});
