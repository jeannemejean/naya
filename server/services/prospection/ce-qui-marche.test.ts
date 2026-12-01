import { describe, it, expect } from "vitest";
import { accrocheDuBrief, bilanAccroches, blocCeQuiMarche, lireTonalite, MIN_ENVOIS } from "./ce-qui-marche";

const NOW = new Date("2026-12-01T10:00:00Z");

describe("accrocheDuBrief", () => {
  it("note la source, l'âge du déclencheur, la proposition et le rôle", () => {
    const a = accrocheDuBrief({
      declencheur: { fait: "Nouvelle collection", source: "actualite", date: "2026-11-21" },
      proposition: { type: "idee", contenu: "" },
    } as any, "premier_message", NOW);
    expect(a).toEqual({ source: "actualite", ageJours: 10, proposition: "idee", role: "premier_message" });
  });
  it("sans brief : tout à null sauf le rôle", () => {
    expect(accrocheDuBrief(null, "relance", NOW)).toEqual({ source: null, ageJours: null, proposition: null, role: "relance" });
  });
});

describe("lireTonalite", () => {
  it("lit le mot rendu, même entouré de texte ou accentué", () => {
    expect(lireTonalite("positive")).toBe("positive");
    expect(lireTonalite("Réponse : NÉGATIVE.")).toBe("negative");
    expect(lireTonalite("neutre")).toBe("neutre");
  });
  it("illisible : null (jamais deviné)", () => {
    expect(lireTonalite("je ne sais pas")).toBeNull();
  });
});

const ligne = (source: string | null, proposition: string, tonalite: string | null, repondu = tonalite != null, ageJours = 10) =>
  ({ accroche: { source, proposition, ageJours, role: "premier_message" }, responseReceived: repondu, reponseTonalite: tonalite });

describe("bilanAccroches", () => {
  it("compte envois, réponses et réponses positives par source, proposition et fraîcheur", () => {
    const b = bilanAccroches([
      ligne("actualite", "idee", "positive"), ligne("actualite", "idee", null), ligne("post", "preuve", "negative"),
      { accroche: null, responseReceived: true, reponseTonalite: "positive" }, // envoi sans accroche : ignoré
    ]);
    expect(b.total).toBe(3);
    expect(b.parSource.find((g) => g.cle === "actualite")).toEqual({ cle: "actualite", envoyes: 2, reponses: 1, positives: 1 });
    expect(b.parSource.find((g) => g.cle === "post")).toEqual({ cle: "post", envoyes: 1, reponses: 1, positives: 0 });
    expect(b.parProposition.find((g) => g.cle === "idee")?.positives).toBe(1);
    expect(b.parFraicheur.find((g) => g.cle === "moins_14j")?.envoyes).toBe(3);
  });
});

describe("blocCeQuiMarche", () => {
  it("rien tant qu'il n'y a pas assez d'envois", () => {
    const peu = bilanAccroches(Array.from({ length: MIN_ENVOIS - 1 }, () => ligne("actualite", "idee", "positive")));
    expect(blocCeQuiMarche(peu)).toBe("");
  });
  it("assez d'envois : compare les accroches, comme une tendance, sans pousser à inventer", () => {
    const rows = [
      ...Array.from({ length: 10 }, (_, i) => ligne("actualite", "idee", i < 4 ? "positive" : null)),
      ...Array.from({ length: 10 }, (_, i) => ligne("profil", "preuve", i < 1 ? "positive" : null)),
    ];
    const bloc = blocCeQuiMarche(bilanAccroches(rows));
    expect(bloc).toMatch(/20 messages/);
    expect(bloc).toMatch(/actualité de la marque : 4 sur 10/);
    expect(bloc).toMatch(/profil : 1 sur 10/);
    expect(bloc).toMatch(/tendance/);
    expect(bloc).toMatch(/n'invente jamais/i);
  });
  it("un groupe trop petit n'est pas cité", () => {
    const rows = [
      ...Array.from({ length: 20 }, () => ligne("actualite", "idee", null)),
      ...Array.from({ length: 2 }, () => ligne("post", "idee", "positive")),
    ];
    expect(blocCeQuiMarche(bilanAccroches(rows))).not.toMatch(/post récent/);
  });
});
