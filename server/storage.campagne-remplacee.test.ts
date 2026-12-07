// Une nouvelle campagne remplace l'ancienne du même projet : l'ancienne passe « remplacee », ses
// posts non publiés vont à la corbeille (récupérables) avec leurs tâches non faites, et
// supprimer une campagne marche même quand elle a des posts. Base simulée : SQL relu.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";

const h = vi.hoisted(() => ({ appels: [] as any[], resultats: [] as any[][] }));
vi.mock("./db", () => {
  const chaine = (genre: string, table?: any) => {
    const appel: any = { genre, table: table ? getTableName(table) : undefined };
    h.appels.push(appel);
    const suite: any = {
      from: (t: any) => { appel.table = getTableName(t); return suite; },
      set: (v: any) => { appel.set = v; return suite; },
      where: (w: any) => { appel.where = w; return suite; },
      orderBy: () => suite, limit: () => suite, for: () => suite, returning: () => suite,
      then: (ok: any, ko: any) => Promise.resolve(h.resultats.shift() ?? []).then(ok, ko),
    };
    return suite;
  };
  const db: any = {
    select: () => chaine("select"),
    update: (t: any) => chaine("update", t),
    delete: (t: any) => chaine("delete", t),
    transaction: async (fn: any) => fn(db),
  };
  return { db, pool: { query: vi.fn(), on: vi.fn() } };
});

const { storage } = await import("./storage");
const q = (w: any) => new PgDialect().sqlToQuery(w);
beforeEach(() => { h.appels = []; h.resultats = []; });

describe("remplacerCampagnesDuProjet", () => {
  it("l'ancienne campagne en cours du projet passe « remplacee », ses posts non publiés vont à la corbeille", async () => {
    h.resultats = [[{ id: 7, name: "Ancienne" }], [], [{ id: 1 }, { id: 2 }], []];
    const r = await storage.remplacerCampagnesDuProjet("u1", 15, 9);
    expect(r).toEqual({ remplacees: [{ id: 7, name: "Ancienne" }], posts: 2 });

    const lecture = q(h.appels[0].where);
    expect(lecture.params).toEqual(expect.arrayContaining(["u1", 15, 9, "active", "paused"]));

    const camp = h.appels.find((a) => a.genre === "update" && a.table === "campaigns")!;
    expect(camp.set).toMatchObject({ status: "remplacee" });

    const posts = h.appels.find((a) => a.genre === "update" && a.table === "content")!;
    expect(posts.set).toMatchObject({ autoPost: false });
    expect(posts.set.supprimeLe).toBeInstanceOf(Date);
    const w = q(posts.where).sql;
    expect(w).toContain('"content"."supprime_le" is null');
    expect(w).toContain('"content"."published_at" is null'); // jamais un post publié

    const taches = h.appels.find((a) => a.genre === "update" && a.table === "tasks")!;
    expect(taches.set.archivedAt).toEqual(posts.set.supprimeLe); // même instant : restaurables avec le post
    expect(q(taches.where).sql).toContain('"tasks"."completed" = $');
  });

  it("rien à remplacer : aucune écriture", async () => {
    h.resultats = [[]];
    expect(await storage.remplacerCampagnesDuProjet("u1", 15, 9)).toEqual({ remplacees: [], posts: 0 });
    expect(h.appels.filter((a) => a.genre === "update")).toHaveLength(0);
  });
});

describe("deleteCampaign avec des posts", () => {
  it("met ses posts non publiés à la corbeille et détache tous ses posts et tâches avant de la supprimer", async () => {
    h.resultats = [[{ linked: null }], [], [{ id: 1 }], [], [], [], []];
    await storage.deleteCampaign(7, "u1");
    const majContent = h.appels.filter((a) => a.genre === "update" && a.table === "content");
    expect(majContent.some((a) => a.set.supprimeLe instanceof Date)).toBe(true);
    expect(majContent.some((a) => a.set.campaignId === null)).toBe(true);
    expect(h.appels.some((a) => a.genre === "update" && a.table === "tasks" && a.set.campaignId === null)).toBe(true);
    const iSuppr = h.appels.findIndex((a) => a.genre === "delete" && a.table === "campaigns");
    const iDetache = h.appels.findIndex((a) => a.genre === "update" && a.table === "content" && a.set.campaignId === null);
    expect(iSuppr).toBeGreaterThan(iDetache);
  });
});

describe("compterPostsAVenir", () => {
  it("compte les posts de la campagne encore à venir : ni corbeille, ni publiés, datés d'aujourd'hui ou après", async () => {
    h.resultats = [[{ n: 4 }]];
    expect(await storage.compterPostsAVenir("u1", 7)).toBe(4);
    const w = q(h.appels[0].where);
    expect(w.sql).toContain('"content"."supprime_le" is null');
    expect(w.sql).toContain('"content"."published_at" is null');
    expect(w.sql).toContain('"content"."scheduled_for" >= $');
    expect(w.params).toEqual(expect.arrayContaining(["u1", 7]));
  });
});
