import { describe, expect, it } from "vitest";
import { lireRelecture, promptRelecture } from "./ia";
import type { PiecePlan } from "../budget/pieces";

const piece = (o: Partial<PiecePlan> = {}): PiecePlan => ({
  phase: 1, week: "Week 2", platform: "instagram", format: "Carousel", angle: "A", pillar: "regard", goal: "notoriété", copyDirections: "consigne A", ...o,
});

describe("promptRelecture", () => {
  const p = promptRelecture({
    campagne: { nom: "Saisons, regards, désirs", objectif: "Signer 3 clients", messageCentral: "Le regard qui fait vendre", etape: { numero: 1, nom: "Éveil", objectif: "Se faire remarquer" }, messagesCles: ["preuve 1"] },
    semaine: 2,
    pieces: [{ index: 1, piece: piece() }],
    plusTard: [{ pour: 1, index: 3, piece: piece({ week: "Week 4", angle: "C" }) }],
    receptions: ["« X » (Carousel, instagram, 3 déc.) : 2 conversations"],
    metricool: "illisible",
    formes: ["regard", "coulisses"],
    formats: ["Carousel", "Reel"],
  });
  it("donne le fil, la semaine, la réception et les pièces avec leurs index", () => {
    expect(p).toContain("Saisons, regards, désirs");
    expect(p).toContain("Le regard qui fait vendre");
    expect(p).toContain("Éveil");
    expect(p).toContain("2 conversations");
    expect(p).toContain('"index": 1');
    expect(p).toContain('"index": 3');
  });
  it("pose les règles : conversations d'abord, jamais les vues seules, ne pas casser le fil, citer le signal", () => {
    expect(p).toMatch(/conversations/i);
    expect(p).toMatch(/jamais.*vues seules/i);
    expect(p).toMatch(/fil/);
    expect(p).toMatch(/pourquoi/);
    expect(p).toMatch(/garder/);
    expect(p).toMatch(/avancer/);
  });
  it("dit quand les chiffres Metricool manquent", () => {
    expect(p).toMatch(/Metricool/);
  });
});

describe("lireRelecture", () => {
  it("lit le JSON, même entouré de texte", () => {
    const r = lireRelecture('Voici :\n```json\n{"lecture":"Les coulisses ouvrent des conversations.","pieces":[{"index":1,"decision":"adapter","angle":"A bis","pourquoi":"p"}]}\n```');
    expect(r).toEqual({ lecture: "Les coulisses ouvrent des conversations.", pieces: [{ index: 1, decision: "adapter", angle: "A bis", pourquoi: "p" }] });
  });
  it("écarte les entrées mal formées", () => {
    const r = lireRelecture('{"lecture":"x","pieces":[{"index":"1","decision":"adapter"},{"index":2,"decision":"supprimer"},{"index":3,"decision":"avancer","avancer":5,"pourquoi":"q"}]}');
    expect(r?.pieces).toEqual([{ index: 3, decision: "avancer", avancer: 5, pourquoi: "q" }]);
  });
  it("null si illisible", () => {
    expect(lireRelecture("rien")).toBeNull();
    expect(lireRelecture('{"pieces":"non"}')).toBeNull();
  });
});
