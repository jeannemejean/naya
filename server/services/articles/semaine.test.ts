import { describe, expect, it, vi } from "vitest";
import { articleDeLaSemaine, type DepsArticles } from "./semaine";

const MAINTENANT = new Date("2026-12-10T07:00:00Z"); // jeudi
const ilYa = (j: number) => new Date(MAINTENANT.getTime() - j * 86400000).toISOString();
const mots = (n: number) => Array.from({ length: n }, (_, i) => `mot${i}`).join(" ");
const ARTICLE = JSON.stringify({ titres: ["Titre A", "Titre B"], sousTitre: "Sous-titre", corps: `## Partie\n\n${mots(1300)}` });

function d(x: Partial<DepsArticles> = {}) {
  const creerArticle = vi.fn(async () => ({ id: 77 }));
  const archiver = vi.fn(async () => {});
  const ecrire = vi.fn(async () => ARTICLE);
  const deps: DepsArticles = {
    actif: () => true,
    projetsPerso: async () => [16],
    articlesOuverts: async () => [],
    articleCetteSemaine: async () => false,
    reels: async () => [{ id: 5, publieLe: ilYa(5), script: "Mon script", platformPostId: null, legende: "Le moodboard rassure tout le monde", dejaDecline: false }],
    stats: async () => [],
    ecrire, creerArticle, archiver,
    aujourdhui: () => "2026-12-10",
    jourOuvreDans: vi.fn(async (_u: string, _a: string, n: number) => (n === 3 ? "2026-12-15" : "2026-12-11")),
    decaler: vi.fn(async () => {}),
    ...x,
  };
  return { deps, creerArticle, archiver, ecrire };
}

describe("articleDeLaSemaine", () => {
  it("inactif", async () => {
    const { deps, creerArticle } = d({ actif: () => false });
    expect((await articleDeLaSemaine("u", MAINTENANT, deps)).statut).toBe("inactif");
    expect(creerArticle).not.toHaveBeenCalled();
  });
  it("un article en cours : rien de neuf", async () => {
    const { deps, creerArticle } = d({ articlesOuverts: async () => [{ id: 3, creeLe: ilYa(4), jour: "2026-12-12" }] });
    expect((await articleDeLaSemaine("u", MAINTENANT, deps)).statut).toBe("en_cours");
    expect(creerArticle).not.toHaveBeenCalled();
  });
  it("un brouillon de plus de 14 jours est archivé puis la semaine continue", async () => {
    const { deps, archiver, creerArticle } = d({ articlesOuverts: async () => [{ id: 3, creeLe: ilYa(20), jour: "2026-12-01" }] });
    expect((await articleDeLaSemaine("u", MAINTENANT, deps)).statut).toBe("ecrit");
    expect(archiver).toHaveBeenCalledWith("u", 3);
    expect(creerArticle).toHaveBeenCalled();
  });
  it("déjà un article cette semaine", async () => {
    const { deps } = d({ articleCetteSemaine: async () => true });
    expect((await articleDeLaSemaine("u", MAINTENANT, deps)).statut).toBe("deja_cette_semaine");
  });
  it("aucun Reel avec script : rien, sans erreur", async () => {
    const { deps, ecrire } = d({ reels: async () => [] });
    expect((await articleDeLaSemaine("u", MAINTENANT, deps)).statut).toBe("aucun_reel");
    expect(ecrire).not.toHaveBeenCalled();
  });
  it("écrit : ligne substack, déclinaison du Reel, jamais autoPost", async () => {
    const { deps, creerArticle } = d();
    const r = await articleDeLaSemaine("u", MAINTENANT, deps);
    expect(r).toEqual({ statut: "ecrit", contentId: 77 });
    const ligne = creerArticle.mock.calls[0][0] as any;
    expect(ligne).toMatchObject({
      userId: "u", projectId: 16, platform: "substack", postFormat: "article", contentType: "article",
      title: "Titre A", sourceId: 5, contentStatus: "draft", autoPost: false,
    });
    expect(ligne.body).toMatch(/^## Partie/);
    expect(ligne.consigne).toContain("Sous-titre");
    expect(ligne.consigne).toContain("Autre titre : Titre B");
    expect(ligne.raison).toContain("Le moodboard rassure");
    expect(new Date(ligne.scheduledFor).toISOString()).toBe("2026-12-15T08:00:00.000Z");
    expect(ligne.origine).toBe("article");
  });
  it("des tics : une réécriture, puis les restes notés à revoir", async () => {
    const tic = JSON.stringify({ titres: ["A", "B"], sousTitre: "S", corps: `Ce n'est pas une tendance, c'est un symptôme. ${mots(1300)}` });
    const ecrire = vi.fn().mockResolvedValueOnce(tic).mockResolvedValueOnce(tic);
    const { deps, creerArticle } = d({ ecrire });
    await articleDeLaSemaine("u", MAINTENANT, deps);
    expect(ecrire).toHaveBeenCalledTimes(2);
    expect((creerArticle.mock.calls[0][0] as any).consigne).toMatch(/À revoir : ce_nest_pas — « Ce n'est pas une tendance/);
  });
  it("une réécriture propre : rien à revoir", async () => {
    const tic = JSON.stringify({ titres: ["A", "B"], sousTitre: "S", corps: `Ce n'est pas une tendance, c'est un symptôme. ${mots(1300)}` });
    const ecrire = vi.fn().mockResolvedValueOnce(tic).mockResolvedValueOnce(ARTICLE);
    const { deps, creerArticle } = d({ ecrire });
    await articleDeLaSemaine("u", MAINTENANT, deps);
    expect((creerArticle.mock.calls[0][0] as any).consigne).not.toMatch(/À revoir/);
  });
  it("réponse illisible : rien n'est créé", async () => {
    const { deps, creerArticle } = d({ ecrire: vi.fn(async () => "rien") });
    expect((await articleDeLaSemaine("u", MAINTENANT, deps)).statut).toBe("ia");
    expect(creerArticle).not.toHaveBeenCalled();
  });
  it("un brouillon dont la date est passée est reporté au prochain jour ouvré, jamais bloqué", async () => {
    const { deps } = d({ articlesOuverts: async () => [{ id: 3, creeLe: ilYa(4), jour: "2026-12-09" }] });
    expect((await articleDeLaSemaine("u", MAINTENANT, deps)).statut).toBe("en_cours");
    expect(deps.decaler).toHaveBeenCalledWith("u", 3, "2026-12-11");
  });
});

describe("articleDeLaSemaine (petits défauts)", () => {
  it("deux passages en même temps n'écrivent qu'un article", async () => {
    let cree = false;
    const { deps, creerArticle } = d({ articlesOuverts: async () => (cree ? [{ id: 77, creeLe: MAINTENANT.toISOString(), jour: "2026-12-15" }] : []) });
    creerArticle.mockImplementation(async () => { cree = true; return { id: 77 }; });
    await Promise.all([articleDeLaSemaine("u", MAINTENANT, deps), articleDeLaSemaine("u", MAINTENANT, deps)]);
    expect(creerArticle).toHaveBeenCalledTimes(1);
  });

  it("un tic dans un titre est aussi noté à revoir", async () => {
    const { deps, creerArticle } = d({ ecrire: vi.fn(async () => JSON.stringify({ titres: ["Ce n'est pas une tendance, c'est un signal", "Titre B"], sousTitre: "S", corps: `## Partie\n\n${mots(1300)}` })) });
    await articleDeLaSemaine("u", MAINTENANT, deps);
    expect((creerArticle.mock.calls[0] as any[])[0].consigne).toMatch(/À revoir/);
  });
});
