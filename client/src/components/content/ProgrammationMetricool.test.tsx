import { createElement } from "react";
import { describe, expect, it } from "vitest";
import { rendre } from "@/test/rendu";
import ProgrammationMetricool, { manquesFenetre, type PostAnnonce } from "./ProgrammationMetricool";

const DEMAIN = new Date(Date.now() + 2 * 86_400_000);
const post: PostAnnonce = { id: 283, reseau: "linkedin", postFormat: "document", medias: Array(9).fill("image"), aRediger: false, texte: "Le texte", publieLe: null };
const carte = { etat: null, message: null, musique: undefined, identifications: [], enBrouillon: false } as const;
const bloc = (o: Record<string, any> = {}) => rendre(createElement(ProgrammationMetricool, {
  annonce: { par: "metricool", marque: "Agence JMD", compte: "page", carte }, post, body: "Le texte", title: "Titre", scheduledFor: DEMAIN,
  quand: () => "jeudi 31 décembre à 08:30", onChange: () => {}, onValide: () => {}, onModifier: () => {}, ...o,
} as any));
const bouton = (html: string) => /<button[^>]*data-testid="programmer-metricool"[^>]*>/.exec(html)?.[0] ?? "";

describe("programmer depuis le calendrier un post qui passe par Metricool", () => {
  it("dit la page de l'agence, le format et le nombre de visuels", () => {
    const html = bloc();
    expect(html).toContain("Il partira par Metricool jeudi 31 décembre à 08:30 sur la page LinkedIn Agence JMD. Document PDF, 9 visuels.");
    expect(html).toContain("Programmer la publication");
    expect(bouton(html)).not.toContain("disabled=\"\"");
  });
  it("un profil, un autre réseau, un brouillon : chacun sa phrase", () => {
    expect(bloc({ annonce: { par: "metricool", marque: "jeanne__md", compte: "profil", carte } })).toContain("sur le profil LinkedIn jeanne__md");
    const html = bloc({ annonce: { par: "metricool", marque: "Agence JMD", compte: null, carte: { ...carte, enBrouillon: true } }, post: { ...post, reseau: "instagram", postFormat: "carousel" } });
    expect(html).toContain("Il arrivera en brouillon dans Metricool, sur Instagram, marque Agence JMD.");
    expect(html).toContain("Envoyer en brouillon");
  });
  it("pas encore rédigé : le bouton attend un vrai texte", () => {
    const aRediger = { ...post, aRediger: true, texte: "Montrer les trois offres" };
    const html = bloc({ post: aRediger, body: "Montrer les trois offres" });
    expect(html).toContain("n&#x27;est pas encore rédigé");
    expect(bouton(html)).toContain("disabled=\"\"");
    expect(manquesFenetre(aRediger, "Un vrai texte", DEMAIN, new Date())).toEqual([]);
    expect(manquesFenetre({ ...aRediger, texte: "" }, "", DEMAIN, new Date())).toEqual(["redaction"]);
  });
  it("déjà programmé : son état et « Modifier », plus de bouton pour programmer", () => {
    const html = bloc({ annonce: { par: "metricool", marque: "Agence JMD", compte: "page", carte: { ...carte, etat: "programme" } } });
    expect(html).toContain("Programmé dans Metricool pour jeudi 31 décembre à 08:30.");
    expect(html).toContain("Modifier");
    expect(bouton(html)).toBe("");
  });
  it("déjà publié : le réseau, et le compte seulement s'il est connu", () => {
    const publie = { ...post, publieLe: "2026-12-20T08:00:00.000Z" };
    expect(bloc({ post: publie })).toContain("Publié jeudi 31 décembre à 08:30 sur la page LinkedIn Agence JMD.");
    expect(bloc({ post: publie, annonce: { par: "publie" } })).toContain("Publié jeudi 31 décembre à 08:30 sur LinkedIn.");
  });
  it("refusé, à la main, écrit dans Metricool : la raison, sans bouton", () => {
    for (const [annonce, texte] of [
      [{ par: "refus", message: "LinkedIn n'est pas connecté" }, "LinkedIn n&#x27;est pas connecté"],
      [{ par: "a_la_main" }, "se publie à la main"], [{ par: "externe" }, "écrit dans Metricool"],
    ] as const) {
      const html = bloc({ annonce });
      expect(html).toContain(texte);
      expect(html).not.toContain("<button");
    }
  });
});
