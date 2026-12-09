import { describe, expect, it } from "vitest";
import { appliquerRelecture, indexDeLaSemaine, piecesPlusTard } from "./appliquer";
import type { PiecePlan } from "../budget/pieces";

const piece = (o: Partial<PiecePlan> = {}): PiecePlan => ({
  phase: 1, week: "Week 2", platform: "instagram", format: "Carousel", angle: "A", pillar: "regard", goal: "", copyDirections: "consigne A", ...o,
});
const plan = (): PiecePlan[] => [
  piece({ week: "Week 1", angle: "Déjà écrite", materialisee: "2026-12-07" }),
  piece({ angle: "A" }),                                   // 1 : semaine 2
  piece({ angle: "B", platform: "linkedin", format: "Text" }), // 2 : semaine 2
  piece({ week: "Week 4", angle: "C" }),                   // 3 : plus tard, même étape, instagram
  piece({ week: "Week 5", angle: "D", phase: 2 }),         // 4 : autre étape
  piece({ week: "Week 4", angle: "E", platform: "linkedin", format: "Text" }), // 5 : plus tard, linkedin
];
const opts = { formes: ["regard", "coulisses"], formats: ["Carousel", "Text", "Reel"] };

describe("indexDeLaSemaine / piecesPlusTard", () => {
  it("les pièces non écrites de la semaine, et les plus tardives de la même étape", () => {
    expect(indexDeLaSemaine(plan(), 2)).toEqual([1, 2]);
    expect(piecesPlusTard(plan(), 2, 1)).toEqual([3]);
    expect(piecesPlusTard(plan(), 2, 2)).toEqual([5]);
  });
});

describe("appliquerRelecture", () => {
  it("garder ne change rien", () => {
    const r = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [{ index: 1, decision: "garder" }] }, opts);
    expect(r.plan).toEqual(plan());
    expect(r.changements).toEqual([]);
  });

  it("adapter remplace sujet, format et consigne, et la raison devient le pourquoi", () => {
    const r = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [{
      index: 1, decision: "adapter", angle: "A bis", format: "Reel", copyDirections: "nouvelle consigne", forme: "coulisses",
      pourquoi: "Les coulisses du 3 déc. ont ouvert 2 conversations.",
    }] }, opts);
    expect(r.plan[1]).toMatchObject({ angle: "A bis", format: "Reel", copyDirections: "nouvelle consigne", forme: "coulisses", raison: "Les coulisses du 3 déc. ont ouvert 2 conversations.", week: "Week 2", platform: "instagram", phase: 1 });
    expect(r.changements).toEqual([{ angle: "A bis", decision: "adapter", pourquoi: "Les coulisses du 3 déc. ont ouvert 2 conversations." }]);
  });

  it("adapter sans pourquoi est ignoré", () => {
    const r = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [{ index: 1, decision: "adapter", angle: "Z" }] }, opts);
    expect(r.plan).toEqual(plan());
  });

  it("un format ou une forme inconnus gardent ceux d'origine", () => {
    const r = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [{ index: 1, decision: "adapter", angle: "A2", format: "Podcast", forme: "inconnue", pourquoi: "p" }] }, opts);
    expect(r.plan[1]).toMatchObject({ angle: "A2", format: "Carousel" });
    expect(r.plan[1].forme).toBeUndefined();
  });

  it("n'adapte jamais une pièce hors de la semaine ou déjà écrite", () => {
    const r = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [
      { index: 0, decision: "adapter", angle: "Z", pourquoi: "p" },
      { index: 3, decision: "adapter", angle: "Z", pourquoi: "p" },
      { index: 99, decision: "adapter", angle: "Z", pourquoi: "p" },
    ] }, opts);
    expect(r.plan).toEqual(plan());
  });

  it("avancer échange les semaines avec une pièce plus tardive de la même étape et du même réseau", () => {
    const r = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [{ index: 1, decision: "avancer", avancer: 3, pourquoi: "Le sujet C répond aux questions reçues." }] }, opts);
    expect(r.plan[3]).toMatchObject({ angle: "C", week: "Week 2", raison: "Le sujet C répond aux questions reçues." });
    expect(r.plan[1]).toMatchObject({ angle: "A", week: "Week 4" });
    expect(r.changements).toEqual([{ angle: "C", decision: "avancer", pourquoi: "Le sujet C répond aux questions reçues." }]);
  });

  it("refuse d'avancer une pièce d'une autre étape, d'un autre réseau, ou deux fois la même", () => {
    const autreEtape = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [{ index: 1, decision: "avancer", avancer: 4, pourquoi: "p" }] }, opts);
    expect(autreEtape.plan).toEqual(plan());
    const autreReseau = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [{ index: 1, decision: "avancer", avancer: 5, pourquoi: "p" }] }, opts);
    expect(autreReseau.plan).toEqual(plan());
    const p = plan(); p[2] = piece({ angle: "B2" }); // deux pièces instagram en semaine 2
    const deuxFois = appliquerRelecture(p, 2, { lecture: "x", pieces: [
      { index: 1, decision: "avancer", avancer: 3, pourquoi: "p" },
      { index: 2, decision: "avancer", avancer: 3, pourquoi: "p" },
    ] }, opts);
    expect(deuxFois.changements).toHaveLength(1);
    expect(deuxFois.plan[2]).toMatchObject({ angle: "B2", week: "Week 2" });
  });

  it("une même pièce n'est traitée qu'une fois", () => {
    const r = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [
      { index: 1, decision: "adapter", angle: "A1", pourquoi: "p" },
      { index: 1, decision: "adapter", angle: "A2", pourquoi: "p" },
    ] }, opts);
    expect(r.plan[1].angle).toBe("A1");
    expect(r.changements).toHaveLength(1);
  });

  it("une adaptation identique à l'origine ne compte pas comme changement", () => {
    const r = appliquerRelecture(plan(), 2, { lecture: "x", pieces: [{ index: 1, decision: "adapter", angle: "A", pourquoi: "p" }] }, opts);
    expect(r.changements).toEqual([]);
    expect(r.plan).toEqual(plan());
  });

  it("ne modifie pas le plan reçu", () => {
    const p = plan();
    appliquerRelecture(p, 2, { lecture: "x", pieces: [{ index: 1, decision: "avancer", avancer: 3, pourquoi: "p" }] }, opts);
    expect(p).toEqual(plan());
  });
});
