import { beforeEach, describe, expect, it, vi } from "vitest";
import { oublierPassages, passerStories, type DepsStories } from "./passage";

const SIX_H = new Date("2026-12-22T05:05:00Z");
const HUIT_H = new Date("2026-12-22T07:05:00Z");
const post = (o: object = {}) => ({
  id: 377, projectId: 16, title: "Story matin · eux : Captures de deux réponses d'hier", body: "hier vous m'avez répondu [réponse].",
  scheduledFor: new Date("2026-12-22T07:30:00.000Z"), postFormat: "story", platform: "instagram", contentStatus: "idea", postStatus: "pending",
  autoPost: false, publishedAt: null, consigne: null, campaignId: null, ...o,
});
const publiee = { id: "405", publieeLe: "2026-12-21T17:12:00.000Z", texte: "le frigo", image: "https://static.metricool.com/a.jpg", video: true, reponses: 0 };
const reecrit = { id: 377, action: "reecrire" as const, titre: "Story matin · eux : Boîte à questions", texte: "vous en pensez quoi ?", raison: "La question d'hier n'a pas été posée.", storyPassee: 376, storyPubliee: 0 };

function monde(o: Partial<DepsStories> = {}) {
  const deps = {
    utilisateurs: () => ["u1"],
    connexion: vi.fn(async () => ({ jeton: "t", mcUserId: "1", marques: [{ blogId: "9", nom: "jeanne", projectId: 16 }] })),
    garde: vi.fn(async () => null),
    lire: vi.fn(async () => ({ ok: true as const, stories: [publiee] })),
    prevues: vi.fn(async () => [{ id: 376, titre: "Boîte à questions", texte: "?", prevueLe: "2026-12-21T18:00:00.000Z", cochee: false }]),
    suivantes: vi.fn(async () => [post()]),
    image: vi.fn(async (_u: string, legende: string) => ({ mediaType: "image/jpeg" as const, base64: "QQ==", legende })),
    decider: vi.fn(async () => [reecrit]),
    relire: vi.fn(async () => post() as any),
    enregistrer: vi.fn(async () => true),
    renommerTaches: vi.fn(async () => [{ table: "tasks" as const, id: 1261, avant: { title: "Valider le post « a »" }, apres: { title: "Valider le post « b »" } }]),
    journaliser: vi.fn(async () => {}),
    remettre: vi.fn(async () => {}),
    message: vi.fn(async () => {}),
    ...o,
  };
  return deps as typeof deps & DepsStories;
}

beforeEach(() => oublierPassages());

describe("passerStories", () => {
  it("réécrit la story qui s'appuyait sur une question jamais posée : écrit, journalise, prévient", async () => {
    const d = monde();
    d.relire.mockResolvedValueOnce(post()).mockResolvedValueOnce(post({ title: reecrit.titre, body: reecrit.texte, contentStatus: "draft" }));
    await passerStories(d, SIX_H);
    expect(d.enregistrer).toHaveBeenCalledWith("u1", expect.objectContaining({ id: 377 }), { title: reecrit.titre, body: reecrit.texte });
    const [, resume, lignes] = (d.journaliser.mock.calls[0] as any);
    expect(resume).toContain("mardi à 8 h 30");
    // L'état du post est noté : validé depuis, « Annuler » refuse (jamais un vieux texte sous un post validé).
    expect(lignes[0]).toEqual({
      table: "content", id: 377,
      avant: { title: post().title, body: post().body, contentStatus: "idea", autoPost: false },
      apres: { title: reecrit.titre, body: reecrit.texte, contentStatus: "draft", autoPost: false },
    });
    expect(lignes[1].table).toBe("tasks");
    expect((d.message.mock.calls[0] as any)[1]).toContain("réécrit celle de mardi à 8 h 30");
    expect((d.message.mock.calls[0] as any)[2]).toBe("/atelier?semaine=2026-12-21&post=377");
  });
  it("montre au modèle le texte et l'image de ce qui est sorti", async () => {
    const d = monde();
    await passerStories(d, SIX_H);
    const [, , consigne, images] = (d.decider.mock.calls[0] as any);
    expect(consigne).toContain("le frigo");
    expect(images).toEqual([expect.objectContaining({ legende: "Story publiée n° 1 :" })]);
  });
  it("lecture refusée : rien n'est écrit ni dit, et 8 h réessaie", async () => {
    const lire = vi.fn(async () => ({ ok: false as const, raison: "refuse" as const }));
    const d = monde({ lire });
    await passerStories(d, SIX_H);
    expect(d.decider).not.toHaveBeenCalled();
    expect(d.message).not.toHaveBeenCalled();
    d.lire.mockResolvedValue({ ok: true, stories: [publiee] } as any);
    await passerStories(d, HUIT_H);
    expect(d.enregistrer).toHaveBeenCalledTimes(1);
  });
  it("aucune story montrée : attend 8 h, puis prévient sans réécrire", async () => {
    const d = monde({ lire: vi.fn(async () => ({ ok: true as const, stories: [] })) });
    await passerStories(d, SIX_H);
    expect(d.decider).not.toHaveBeenCalled();
    await passerStories(d, HUIT_H);
    expect(d.decider).toHaveBeenCalledTimes(1);
    expect(d.enregistrer).not.toHaveBeenCalled();
    expect((d.message.mock.calls[0] as any)[1]).toContain("Je n'y ai pas touché");
  });
  it("réussi à 6 h : 8 h ne redemande rien", async () => {
    const d = monde();
    await passerStories(d, SIX_H);
    await passerStories(d, HUIT_H);
    expect(d.decider).toHaveBeenCalledTimes(1);
  });
  it("aucune story à venir, ou rien à comparer : ni lecture inutile, ni appel au modèle", async () => {
    const sans = monde({ suivantes: vi.fn(async () => []) });
    await passerStories(sans, SIX_H);
    expect(sans.lire).not.toHaveBeenCalled();
    oublierPassages();
    const vide = monde({ prevues: vi.fn(async () => []), lire: vi.fn(async () => ({ ok: true as const, stories: [] })) });
    await passerStories(vide, HUIT_H);
    expect(vide.decider).not.toHaveBeenCalled();
  });
  it("story validée : prévient, n'y touche pas", async () => {
    const d = monde({ suivantes: vi.fn(async () => [post({ contentStatus: "ready", autoPost: true }) as any]) });
    await passerStories(d, SIX_H);
    expect(d.enregistrer).not.toHaveBeenCalled();
    expect((d.message.mock.calls[0] as any)[1]).toContain("Je n'y ai pas touché");
  });
  it("modifiée, déplacée, validée ou supprimée pendant la réflexion : sa version gagne, rien n'est dit", async () => {
    for (const frais of [post({ body: "mon texte" }), post({ scheduledFor: new Date("2026-12-23T07:30:00Z") }), post({ contentStatus: "ready" }), post({ supprimeLe: new Date() }), undefined]) {
      oublierPassages();
      const d = monde({ relire: vi.fn(async () => frais as any) });
      await passerStories(d, SIX_H);
      expect(d.enregistrer).not.toHaveBeenCalled();
      expect(d.message).not.toHaveBeenCalled();
    }
  });
  it("écriture refusée par la base : ni journal ni message", async () => {
    const d = monde({ enregistrer: vi.fn(async () => false) });
    await passerStories(d, SIX_H);
    expect(d.journaliser).not.toHaveBeenCalled();
    expect(d.message).not.toHaveBeenCalled();
  });
  it("journal en panne : la story revient à son texte d'avant (jamais un changement sans « Annuler »)", async () => {
    const d = monde({ journaliser: vi.fn(async () => { throw new Error("base"); }) });
    await passerStories(d, SIX_H);
    const [, lignes] = (d.remettre.mock.calls[0] as any);
    expect(lignes.map((l: any) => l.table)).toEqual(["content", "tasks"]);
    expect(lignes[0].avant).toMatchObject({ title: post().title, body: post().body });
    expect(d.message).not.toHaveBeenCalled();
  });
  it("budget atteint ou compte inactif : aucune dépense ; modèle en panne : 8 h réessaie", async () => {
    const d = monde({ garde: vi.fn(async () => ({ statut: "rien_a_faire" })) });
    await passerStories(d, SIX_H);
    expect(d.lire).not.toHaveBeenCalled();
    oublierPassages();
    const e = monde({ decider: vi.fn(async () => { throw new Error("529"); }) });
    await passerStories(e, SIX_H);
    expect(e.message).not.toHaveBeenCalled();
    await passerStories(e, HUIT_H);
    expect(e.decider).toHaveBeenCalledTimes(2);
  });
  it("une marque sans projet est ignorée ; deux marques d'un projet : lues ensemble, ou pas du tout", async () => {
    const d = monde({ connexion: vi.fn(async () => ({ jeton: "t", mcUserId: "1", marques: [{ blogId: "1", nom: "a", projectId: null }, { blogId: "2", nom: "b", projectId: 16 }, { blogId: "3", nom: "c", projectId: 16 }] })) });
    d.lire.mockResolvedValueOnce({ ok: true, stories: [publiee] } as any).mockResolvedValueOnce({ ok: false, raison: "erreur" } as any);
    await passerStories(d, SIX_H);
    expect(d.lire).toHaveBeenCalledTimes(2);
    expect(d.decider).not.toHaveBeenCalled();
  });
});
