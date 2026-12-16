import { describe, it, expect, vi, beforeEach } from "vitest";

const callClaude = vi.fn();
vi.mock("../claude", () => ({ callClaude: (...a: any[]) => callClaude(...a), CLAUDE_MODELS: { fast: "rapide", smart: "malin" } }));
const embedding = vi.fn(async (): Promise<number[] | null> => [0.1, 0.2]);
vi.mock("./embed", () => ({ embedText: () => embedding(), toVectorLiteral: () => "[0.1,0.2]" }));
const inserees: any[] = [];
vi.mock("../../db", () => ({
  db: {
    execute: async () => ({ rows: [] }),
    insert: () => ({ values: (v: any) => { inserees.push(v); return { returning: async () => [{ id: inserees.length }] }; } }),
  },
}));

import { extractToMemory } from "./extract";
import { resoudreMarqueSujet } from "./brand-resolve";

const PROJETS = [
  { id: 1, name: "Agence JMD" }, { id: 2, name: "Jeanne — Personal branding" }, { id: 3, name: "Encore Merci" }, { id: 4, name: "Naya" },
];
const MAINTENANT = new Date("2026-12-14T10:00:00Z");
const ilYA = (heures: number) => new Date(MAINTENANT.getTime() - heures * 3600_000);

// 10 au 14 décembre 2026 : l'historique du companion est devenu les 20 derniers messages
// SAUVEGARDÉS (plusieurs jours). La marque-sujet se cherchait dans tout ce texte à la fois : trois
// marques y étaient toujours nommées, donc « ambigu » à chaque tour et tous les faits sautés.
describe("resoudreMarqueSujet : la marque du message, sinon la dernière nommée dans la conversation", () => {
  it("le message nomme une marque : c'est elle, même si l'historique en nomme d'autres", () => {
    const tours = [
      { content: "on regarde Encore Merci", createdAt: ilYA(3) },
      { content: "et Jeanne — Personal branding", createdAt: ilYA(2) },
    ];
    expect(resoudreMarqueSujet("la promesse de l'Agence JMD change", tours, PROJETS, MAINTENANT))
      .toEqual({ projectId: 1, matched: ["Agence JMD"], ambiguous: false });
  });

  it("le message n'en nomme pas : la marque du tour le plus récent qui en nomme une", () => {
    const tours = [
      { content: "on regarde Encore Merci", createdAt: ilYA(3) },
      { content: "passons à l'Agence JMD", createdAt: ilYA(1) },
      { content: "d'accord, je t'écoute", createdAt: ilYA(1) },
    ];
    expect(resoudreMarqueSujet("l'offre passe à 2000 €", tours, PROJETS, MAINTENANT).projectId).toBe(1);
  });

  it("plusieurs marques dans le même message : on ne devine pas", () => {
    const r = resoudreMarqueSujet("compare Encore Merci et Agence JMD", [{ content: "Agence JMD", createdAt: ilYA(1) }], PROJETS, MAINTENANT);
    expect(r).toMatchObject({ projectId: null, ambiguous: true });
  });

  it("le dernier tour qui nomme des marques en nomme deux : on ne remonte pas plus loin, on ne devine pas", () => {
    const tours = [
      { content: "on regarde Encore Merci", createdAt: ilYA(3) },
      { content: "tu as Encore Merci et Agence JMD en cours", createdAt: ilYA(1) },
    ];
    expect(resoudreMarqueSujet("et le ton de voix ?", tours, PROJETS, MAINTENANT).projectId).toBe(null);
  });

  it("une marque nommée un autre jour n'est plus le sujet de la conversation", () => {
    const tours = [{ content: "on regarde Encore Merci", createdAt: ilYA(48) }];
    expect(resoudreMarqueSujet("l'offre passe à 2000 €", tours, PROJETS, MAINTENANT).projectId).toBe(null);
  });
});

describe("extractToMemory : un fait qui nomme lui-même sa marque n'est pas perdu", () => {
  beforeEach(() => { inserees.length = 0; callClaude.mockReset(); });
  const faits = (...contenus: string[]) =>
    callClaude.mockResolvedValue(JSON.stringify(contenus.map((content) => ({ fil: "cap", entryType: "décision", content, importance: 8 }))));
  const extraire = (subjectProjectId: number | null) =>
    extractToMemory({ userId: "u1", subjectProjectId, projets: PROJETS, sourceText: "…", sourceType: "companion" });

  it("sujet ambigu : le fait va à la marque qu'il nomme, les autres restent sautés", async () => {
    faits("Promesse centrale de l'Agence JMD : la constance", "L'offre passe à 2000 €");
    await extraire(null);
    expect(inserees.map((x) => [x.projectId, x.content])).toEqual([[1, "Promesse centrale de l'Agence JMD : la constance"]]);
  });

  it("le fait nomme une autre marque que le sujet : il va à la sienne", async () => {
    faits("Encore Merci vise le haut de gamme", "Ton direct");
    await extraire(1);
    expect(inserees.map((x) => x.projectId)).toEqual([3, 1]);
  });

  it("le fait nomme deux marques : la marque-sujet, sinon rien", async () => {
    faits("Agence JMD gère Encore Merci");
    await extraire(1);
    await extraire(null);
    expect(inserees.map((x) => x.projectId)).toEqual([1]);
  });
});

// Le bouton « réindexer » (indexer-manquants.ts) sait rattraper un souvenir sans vecteur, mais il
// n'y avait rien à rattraper : pendant une panne d'embeddings, tout ce qu'elle disait était jeté.
describe("extractToMemory pendant une panne d'embeddings", () => {
  it("le fait est gardé sans vecteur, pour être rattrapé ensuite", async () => {
    inserees.length = 0;
    embedding.mockResolvedValueOnce(null);
    callClaude.mockResolvedValueOnce('[{"fil":"founder","entryType":"fait","content":"Elle ne prend plus de rendez-vous le lundi","importance":8}]');
    vi.spyOn(console, "warn").mockImplementation(() => {});
    await extractToMemory({ userId: "u1", sourceText: "plus de rendez-vous le lundi", sourceType: "companion" });
    expect(inserees).toHaveLength(1);
    expect(inserees[0]).toMatchObject({ content: "Elle ne prend plus de rendez-vous le lundi", embedding: null, fil: "founder", projectId: null });
  });
  it("une panne de l'extraction laisse une trace (avant : silence complet)", async () => {
    const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
    callClaude.mockRejectedValueOnce(new Error("529 overloaded_error"));
    await extractToMemory({ userId: "u1", sourceText: "x", sourceType: "companion" });
    expect(erreur).toHaveBeenCalledWith(expect.stringContaining("[memoire]"), expect.stringContaining("529"));
  });
});
