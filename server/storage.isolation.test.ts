// Stockage : les lignes sans colonne user_id (éléments de liste, dépendances) ou longtemps
// modifiées par leur seul numéro (avis, messages en attente) sont filtrées par compte DANS la
// requête. Base simulée : on lit le SQL généré, aucune connexion.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ appels: [] as any[], resultats: [] as any[][] }));
vi.mock("./db", async () => {
  const { QueryBuilder } = await import("drizzle-orm/pg-core");
  const chaine = (genre: string) => {
    const appel: any = { genre };
    h.appels.push(appel);
    const suite: any = {
      set: (v: any) => { appel.set = v; return suite; },
      where: (w: any) => { appel.where = w; return suite; },
      returning: () => suite,
      then: (ok: any, ko: any) => Promise.resolve(h.resultats.shift() ?? []).then(ok, ko),
    };
    return suite;
  };
  return {
    // select : vrai constructeur drizzle (sous-requêtes), jamais exécuté ici.
    db: { select: (c: any) => new QueryBuilder().select(c), update: () => chaine("update"), delete: () => chaine("delete") },
    pool: { query: vi.fn(), on: vi.fn() },
  };
});

const { storage } = await import("./storage");
const requete = (i = 0) => new PgDialect().sqlToQuery(h.appels[i].where);
beforeEach(() => { h.appels = []; h.resultats = []; });

describe("stockage — filtré par compte", () => {
  it("élément de liste : la liste doit être à moi", async () => {
    h.resultats = [[{ id: 5 }]];
    expect(await storage.updateTaskListItem(5, "moi", { completed: true })).toEqual({ id: 5 });
    const q = requete();
    expect(q.sql).toMatch(/"task_list_items"\."list_id" in \(select .*"task_lists".*"user_id" = /);
    expect(q.params).toEqual(expect.arrayContaining([5, "moi"]));
    expect(await storage.updateTaskListItem(6, "moi", { completed: true })).toBeNull();
  });
  it("dépendance : la tâche qui la porte doit être à moi ; dit si elle a été supprimée", async () => {
    h.resultats = [[{ id: 7 }], []];
    expect(await storage.deleteTaskDependency(7, "moi")).toBe(true);
    const q = requete();
    expect(q.sql).toMatch(/"task_dependencies"\."task_id" in \(select .*"tasks".*"user_id" = /);
    expect(q.params).toEqual(expect.arrayContaining([7, "moi"]));
    expect(await storage.deleteTaskDependency(8, "moi")).toBe(false);
  });
  it("avis et message en attente : numéro ET compte", async () => {
    await storage.updateTaskFeedback(3, "moi", { impactScore: 2 } as any);
    expect(requete(0).sql).toContain('"task_feedback"."user_id" = ');
    h.resultats = [[{ id: 4 }], []];
    expect(await storage.markPendingMessageRead(4, "moi")).toBe(true);
    expect(requete(1).sql).toContain('"companion_pending_messages"."user_id" = ');
    expect(await storage.markPendingMessageRead(5, "moi")).toBe(false);
  });
});
