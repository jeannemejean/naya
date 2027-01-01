import { describe, expect, it } from "vitest";
import type { FicheSalon } from "./geste";
import { blocSalons, lignesSalons } from "./dire";

const f = (x: Partial<FicheSalon> = {}): FicheSalon => ({ id: 1, nom: "Who's Next", genre: "salon", debut: "2027-01-16", fin: "2027-01-18", jours: ["2027-01-16"], statut: "suivi", campagnes: [{ id: 11, extrait: "x" }], suite: { lignes: [] }, changement: null, signal: null, ...x });
const seule = (fiche: FicheSalon, jour: string, notes = false) => lignesSalons([{ ...fiche, aDesNotes: notes }], jour, new Map([[11, "Salons de janvier"]]))[0];

describe("sur l'accueil", () => {
  it("une seule ligne par salon, qui mène à sa page", () => {
    expect(seule(f({ statut: "propose" }), "2026-12-28")).toEqual({ cle: "salon-1", genre: "question", titre: "Who's Next : valider ce que Naya a préparé", raison: "Tu y vas samedi 16 janvier · 3 min", duree: 3, action: { kind: "lien", href: "/salons/1", mot: "valider" } });
    expect(seule(f({ statut: "propose", jours: [] }), "2026-12-28").titre).toBe("Who's Next : dire quel jour tu y vas");
    expect(seule(f({ signal: { jours: ["2027-01-17"], campagneId: 11 } }), "2026-12-28")).toMatchObject({ titre: "Who's Next : confirmer ton jour", raison: "« Salons de janvier » annonce dimanche 17 janvier · 1 min" });
    expect(seule(f(), "2027-01-16")).toMatchObject({ titre: "Who's Next : noter qui tu vois", action: { mot: "noter" } });
  });
  it("la veille, un autre salon déjà validé : la ligne dit que c'est la suite, pas une deuxième fois", () => {
    const mo = { ...f({ id: 7, nom: "Maison&Objet", jours: ["2027-01-15"] }), aDesNotes: false }, wn = { ...f({ statut: "propose" }), aDesNotes: false };
    expect(lignesSalons([mo, wn], "2027-01-01", new Map())).toMatchObject([{ cle: "salon-1", titre: "Who's Next : valider ce qui s'ajoute à Maison&Objet", raison: "Tu y vas samedi 16 janvier · 3 min" }]);
    expect(lignesSalons([{ ...mo, statut: "propose" }, wn], "2027-01-01", new Map()).map((l) => l.titre)).toEqual(["Maison&Objet : valider ce que Naya a préparé", "Who's Next : valider ce que Naya a préparé"]);
  });
  it("le jour même, noter passe avant une question sur le jour", () => {
    expect(seule(f({ signal: { jours: ["2027-01-17"], campagneId: 11 } }), "2027-01-16").titre).toBe("Who's Next : noter qui tu vois");
  });
  it("après : rappelée une semaine, tant que rien n'est noté", () => {
    expect(seule(f(), "2027-01-18").titre).toBe("Who's Next : noter qui tu as vu");
    expect(seule(f(), "2027-01-18", true)).toBeUndefined();
    expect(seule(f(), "2027-01-25")).toBeUndefined();
  });
  it("rien à faire : rien", () => {
    expect(seule(f(), "2027-01-10")).toBeUndefined();
    expect(seule(f({ statut: "propose", suite: null }), "2026-12-28")).toBeUndefined(); // pas encore préparée
    expect(seule(f({ statut: "annule" }), "2027-01-16")).toBeUndefined();
    expect(seule(f({ statut: "propose" }), "2027-01-17")).toBeUndefined(); // passé sans être validé
  });
});

describe("dans le contexte de Naya", () => {
  it("les salons à venir et leurs jours, seulement validés ; rien après deux semaines", () => {
    expect(blocSalons([f(), f({ id: 2, nom: "Autre", statut: "propose" })], "2027-01-10", false)).toContain("Who's Next : samedi 16 janvier");
    expect(blocSalons([f({ statut: "propose" })], "2027-01-10", false)).toBeNull();
    expect(blocSalons([f()], "2027-02-10", false)).toBeNull();
  });
  it("jour changé ou salon annulé : l'emporte sur les anciens textes, prospection comprise", () => {
    const change = f({ jours: ["2027-01-17"], changement: { genre: "jour", le: "x", anciens: ["2027-01-16"] } });
    expect(blocSalons([change], "2027-01-10", true)).toMatch(/dimanche 17 janvier.*plus samedi 16 janvier/s);
    expect(blocSalons([f({ statut: "annule", changement: { genre: "annulation", le: "x", anciens: ["2027-01-16"] } })], "2027-01-10", true)).toMatch(/Who's Next : annulé/);
    expect(blocSalons([f()], "2027-01-10", true)).toBeNull(); // rien n'a changé : le texte de la campagne suffit
  });
});
