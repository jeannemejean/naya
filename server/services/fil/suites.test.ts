// Ce qui attend une suite : Naya le règle elle-même chaque matin (21 déc. 2026). Toutes les
// sources sont injectées : aucun test ne touche une vraie base ni le réseau.
import { describe, it, expect, vi } from "vitest";

vi.mock("../../db", () => ({ db: {}, pool: {} }));

import { reglerLesSuites, sortDeLaConversation, type ConversationATraiter, type DepsSuites } from "./suites";

// Lundi 16 novembre 2026, 8 h à Paris.
const LUNDI = new Date("2026-11-16T07:00:00Z");
const ilYa = (jours: number) => new Date(LUNDI.getTime() - jours * 24 * 3600_000);

const conv = (id: number, extra: Partial<ConversationATraiter> = {}): ConversationATraiter => ({
  id, taskId: null, tache: null, dernierSens: "entrant", derniereActivite: ilYa(1), ...extra,
});

const deps = (extra: Partial<DepsSuites> = {}) => ({
  conversationsATraiter: vi.fn(async () => [] as ConversationATraiter[]),
  marquerTraitee: vi.fn(async () => {}),
  poserTacheReponse: vi.fn(async () => true),
  posts: vi.fn(async () => [] as any[]),
  tachesDeProduction: vi.fn(async () => [] as { semaine: string | null; contentId: number | null }[]),
  poserAteliers: vi.fn(async () => ({ creees: 1 })),
  ...extra,
});

describe("sortDeLaConversation", () => {
  it("tu as déjà répondu, sans tâche ouverte : traitée", () => {
    expect(sortDeLaConversation(conv(1, { dernierSens: "sortant" }), LUNDI)).toBe("traitee");
    expect(sortDeLaConversation(conv(1, { dernierSens: "sortant", taskId: 9, tache: { completed: true, archivedAt: null } }), LUNDI)).toBe("traitee");
  });

  it("sa tâche est cochée : traitée (réponse faite ailleurs, ou rien à répondre)", () => {
    expect(sortDeLaConversation(conv(1, { taskId: 9, tache: { completed: true, archivedAt: null } }), LUNDI)).toBe("traitee");
  });

  it("sa tâche a été supprimée ou archivée : abandonnée, traitée — jamais recréée", () => {
    expect(sortDeLaConversation(conv(1, { taskId: 9, tache: null }), LUNDI)).toBe("traitee");
    expect(sortDeLaConversation(conv(1, { taskId: 9, tache: { completed: false, archivedAt: new Date() } }), LUNDI)).toBe("traitee");
  });

  it("jamais eu de tâche, réponse de moins de 14 jours : la tâche « Répondre à » est posée", () => {
    expect(sortDeLaConversation(conv(1, { derniereActivite: ilYa(13) }), LUNDI)).toBe("tache");
  });

  it("jamais eu de tâche, réponse de plus de 14 jours (ou sans date) : traitée, rien ne s'empile", () => {
    expect(sortDeLaConversation(conv(1, { derniereActivite: ilYa(15) }), LUNDI)).toBe("traitee");
    expect(sortDeLaConversation(conv(1, { derniereActivite: null }), LUNDI)).toBe("traitee");
  });

  it("sa tâche est encore ouverte : rien", () => {
    expect(sortDeLaConversation(conv(1, { taskId: 9, tache: { completed: false, archivedAt: null } }), LUNDI)).toBeNull();
    expect(sortDeLaConversation(conv(1, { dernierSens: "sortant", taskId: 9, tache: { completed: false, archivedAt: null } }), LUNDI)).toBeNull();
  });
});

describe("reglerLesSuites", () => {
  it("chaque réponse reçoit son sort : traitée, ou sa tâche ; celle dont la tâche est ouverte n'est pas touchée", async () => {
    const d = deps({ conversationsATraiter: vi.fn(async () => [
      conv(1, { dernierSens: "sortant" }),
      conv(2),
      conv(3, { taskId: 9, tache: { completed: false, archivedAt: null } }),
      conv(4, { taskId: 8, tache: null }),
    ]) });
    expect(await reglerLesSuites("u1", LUNDI, d)).toEqual({ traitees: 2, taches: 1, ateliers: 0 });
    expect(d.marquerTraitee.mock.calls).toEqual([["u1", 1], ["u1", 4]]);
    expect(d.poserTacheReponse.mock.calls).toEqual([["u1", 2]]);
  });

  it("tous les jours, pas seulement le lundi", async () => {
    const d = deps({ conversationsATraiter: vi.fn(async () => [conv(1, { dernierSens: "sortant", derniereActivite: new Date("2026-11-17T06:00:00Z") })]) });
    expect(await reglerLesSuites("u1", new Date("2026-11-18T07:00:00Z"), d)).toEqual({ traitees: 1, taches: 0, ateliers: 0 });
  });

  it("une tâche perdue au compare-and-set (une réponse arrivée en même temps) n'est pas comptée", async () => {
    const d = deps({ conversationsATraiter: vi.fn(async () => [conv(2)]), poserTacheReponse: vi.fn(async () => false) });
    expect(await reglerLesSuites("u1", LUNDI, d)).toEqual({ traitees: 0, taches: 0, ateliers: 0 });
  });

  it("une conversation en échec n'empêche pas les autres", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({
      conversationsATraiter: vi.fn(async () => [conv(1, { dernierSens: "sortant" }), conv(5, { dernierSens: "sortant" })]),
      marquerTraitee: vi.fn(async (_u: string, id: number) => { if (id === 1) throw new Error("base"); }),
    });
    expect(await reglerLesSuites("u1", LUNDI, d)).toEqual({ traitees: 1, taches: 0, ateliers: 0 });
    expect(err).toHaveBeenCalled();
    err.mockRestore();
  });

  it("posts à valider de J+4 à J+14 sans atelier ouvert (ni tâche du post) : l'atelier de leur semaine est posé, une fois par semaine", async () => {
    const post = (id: number, scheduledFor: string, extra: any = {}) => ({
      id, title: `Post ${id}`, platform: "instagram", scheduledFor: new Date(scheduledFor), publishedAt: null,
      postStatus: "scheduled", contentStatus: "draft", autoPost: false, consigne: null, campaignId: 1, body: null, tendanceProjetId: null, ...extra,
    });
    const d = deps({
      posts: vi.fn(async () => [
        post(1, "2026-11-20T09:00:00Z"),                             // semaine du 16, aucun atelier ouvert
        post(2, "2026-11-25T09:00:00Z"),                             // semaine du 23, atelier ouvert
        post(3, "2026-11-19T09:00:00Z"),                             // tâche propre au post
        post(4, "2026-11-19T09:00:00Z", { contentStatus: "ready" }), // validé
        post(5, "2026-11-17T09:00:00Z"),                             // dans les 3 jours : « À valider » du matin
        post(6, "2026-11-21T09:00:00Z"),                             // même semaine que le premier
      ]),
      tachesDeProduction: vi.fn(async () => [{ semaine: "2026-11-23", contentId: null }, { semaine: null, contentId: 3 }]),
    });
    expect(await reglerLesSuites("u1", LUNDI, d)).toEqual({ traitees: 0, taches: 0, ateliers: 1 });
    // La semaine, pas les posts ; et l'instant à partir duquel un post n'est plus dans « À valider ».
    expect(d.poserAteliers.mock.calls).toEqual([["u1", ["2026-11-16"], "2026-11-16", new Date("2026-11-19T07:00:00Z")]]);
    const [, debut, fin] = d.posts.mock.calls[0];
    expect(debut).toEqual(new Date("2026-11-15T23:00:00Z")); // minuit à Paris
    expect(fin.getTime() - LUNDI.getTime()).toBe(14 * 24 * 3600_000);
  });

  it("aucun post à couvrir : rien n'est posé", async () => {
    const d = deps();
    await reglerLesSuites("u1", LUNDI, d);
    expect(d.poserAteliers).not.toHaveBeenCalled();
  });

  it("les posts en panne n'empêchent pas les réponses, et inversement", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({
      conversationsATraiter: vi.fn(async () => { throw new Error("base"); }),
      posts: vi.fn(async () => { throw new Error("base"); }),
    });
    expect(await reglerLesSuites("u1", LUNDI, d)).toEqual({ traitees: 0, taches: 0, ateliers: 0 });
    expect(err).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });
});
