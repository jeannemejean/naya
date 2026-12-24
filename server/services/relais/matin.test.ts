import { describe, it, expect, vi } from "vitest";
vi.mock("../../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
const { relaisDuMatin } = await import("./matin");

const semaine = (iso: string) => { const j = new Date(iso + "T12:00:00Z").getUTCDay(); return j !== 0 && j !== 6; };
const post = (o: any = {}) => ({ cle: "mc:11", texte: "Le concept de saison n'est pas un moodboard.", media: null, publieLe: "2026-12-07T09:00:00.000Z", linkedinUrn: "urn:li:ugcPost:1", instagramUrl: "https://www.instagram.com/p/a/", ...o });
function deps(o: any = {}) {
  const relais: any[] = [];
  const taches: any[] = [];
  return {
    relais, taches,
    actif: () => true,
    paires: vi.fn(async () => [{ personnel: 16, entreprise: 15 }]),
    postsPublies: vi.fn(async () => [post()]),
    relaisExistants: vi.fn(async (_u: string, cles: string[]) => new Set(relais.filter((r) => cles.includes(r.sourceCle)).map((r) => r.sourceCle))),
    relaisDeLaSemaine: vi.fn(async () => relais.length),
    contexte: vi.fn(async () => "Jeanne, fondatrice."),
    evaluer: vi.fn(async () => JSON.stringify({ score: 7, raison: "Prend position.", question: "Le moodboard, tu l'as vu tuer quel projet ?" })),
    procheVague: vi.fn(async () => false),
    statsIg: vi.fn(async () => ({ parUrl: new Map<string, number>(), mediane: null })),
    ouvre: vi.fn(async () => semaine),
    inserer: vi.fn(async (l: any) => { if (relais.some((r) => r.sourceCle === l.sourceCle)) return null; relais.push({ ...l, id: relais.length + 1 }); return { id: relais.length }; }),
    creerTache: vi.fn(async (_u: string, d: any) => { taches.push(d); return { ok: true as const, tache: { id: 100 + taches.length } as any }; }),
    majRelais: vi.fn(async () => {}),
    perimes: vi.fn(async () => [] as any[]),
    archiverTache: vi.fn(async () => {}),
    aujourdhui: () => "2026-12-08",
    ...o,
  };
}
const MAINTENANT = new Date("2026-12-08T06:00:00Z");

describe("relaisDuMatin", () => {
  it("crée un relais et sa tâche le 2e jour ouvré, avec le lien vers la page", async () => {
    const d = deps();
    const r = await relaisDuMatin("u1", MAINTENANT, d as any);
    expect(r.crees).toBe(1);
    expect(d.relais[0]).toMatchObject({ projectId: 16, sourceCle: "mc:11", score: 7, linkedinUrn: "urn:li:ugcPost:1", question: expect.stringContaining("moodboard") });
    expect(d.taches[0]).toMatchObject({ projectId: 16, scheduledDate: "2026-12-09", pourquoi: "Prend position.", actionData: { lien: "/relais/1", relaisId: 1 } });
  });
  it("deux passages le même jour ne créent pas de doublon", async () => {
    const d = deps();
    await relaisDuMatin("u1", MAINTENANT, d as any);
    await relaisDuMatin("u1", MAINTENANT, d as any);
    expect(d.relais).toHaveLength(1);
    expect(d.taches).toHaveLength(1);
    expect(d.evaluer).toHaveBeenCalledTimes(1);
  });
  it("un post sans relais possible (ni URN ni Instagram) n'est pas évalué", async () => {
    const d = deps({ postsPublies: vi.fn(async () => [post({ linkedinUrn: null, instagramUrl: null })]) });
    await relaisDuMatin("u1", MAINTENANT, d as any);
    expect(d.evaluer).not.toHaveBeenCalled();
  });
  it("sous le seuil : rien", async () => {
    const d = deps({ evaluer: vi.fn(async () => JSON.stringify({ score: 3, question: "Q ?" })) });
    expect((await relaisDuMatin("u1", MAINTENANT, d as any)).crees).toBe(0);
  });
  it("archive un relais périmé et range sa tâche, sans la cocher : personne n'a donné son avis", async () => {
    const d = deps({ postsPublies: vi.fn(async () => []), perimes: vi.fn(async () => [{ id: 4, publieLe: "2026-11-27T09:00:00.000Z", tacheId: 55 }]) });
    const r = await relaisDuMatin("u1", MAINTENANT, d as any);
    expect(r.archives).toBe(1);
    expect(d.majRelais).toHaveBeenCalledWith(4, { statut: "archive" });
    expect(d.archiverTache).toHaveBeenCalledWith("u1", 55);
  });
  it("interrupteur éteint → rien", async () => {
    const d = deps({ actif: () => false });
    expect(await relaisDuMatin("u1", MAINTENANT, d as any)).toEqual({ crees: 0, archives: 0 });
    expect(d.paires).not.toHaveBeenCalled();
  });
});

describe("relaisDuMatin (petits défauts)", () => {
  it("semaine déjà pleine (2 relais) : aucun post réévalué", async () => {
    const d = deps({ relaisDeLaSemaine: vi.fn(async () => 2) });
    await relaisDuMatin("u1", MAINTENANT, d as any);
    expect(d.evaluer).not.toHaveBeenCalled();
  });
  it("un samedi, la tâche va au prochain jour ouvré, jamais le week-end", async () => {
    const d = deps({ aujourdhui: () => "2026-12-12", postsPublies: vi.fn(async () => [post({ publieLe: "2026-12-07T09:00:00.000Z" })]) });
    await relaisDuMatin("u1", new Date("2026-12-12T06:00:00Z"), d as any);
    expect(d.taches[0].scheduledDate).toBe("2026-12-14");
  });
  it("deux matins en même temps ne dépassent pas le plafond de la semaine", async () => {
    const d = deps({ postsPublies: vi.fn(async () => [post({ cle: "a" }), post({ cle: "b" }), post({ cle: "c" })]) });
    await Promise.all([relaisDuMatin("u1", MAINTENANT, d as any), relaisDuMatin("u1", MAINTENANT, d as any)]);
    expect(d.relais.length).toBeLessThanOrEqual(2);
  });
  it("le titre de la tâche nomme le projet de l'entreprise", async () => {
    const d = deps({ nomProjet: vi.fn(async () => "Agence JMD") });
    await relaisDuMatin("u1", MAINTENANT, d as any);
    expect(d.taches[0].title).toMatch(/^Ton avis sur le post « .* » \(Agence JMD\)$/);
    expect(d.taches[0].title).not.toContain("l'Agence");
  });
});
