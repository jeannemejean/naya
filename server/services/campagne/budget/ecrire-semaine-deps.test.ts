// Les places de la semaine se comptent sur le calendrier réel : un post à la corbeille n'en prend pas.
// Base simulée : on relit le SQL produit.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ where: [] as any[] }));
vi.mock("../../../db", () => {
  const suite: any = {
    from: () => suite, innerJoin: () => suite, orderBy: () => suite, limit: () => suite,
    where: (w: any) => { h.where.push(w); return suite; },
    then: (ok: any, ko: any) => Promise.resolve([]).then(ok, ko),
  };
  return { db: { select: () => suite }, pool: { query: vi.fn(), on: vi.fn() } };
});
vi.mock("../../../storage", () => ({ storage: {} }));

const { depsSemaine } = await import("./ecrire-semaine-deps");
const sql = (w: any) => new PgDialect().sqlToQuery(w).sql;
beforeEach(() => { h.where = []; });

describe("depsSemaine — la corbeille ne compte pas", () => {
  it("postsDeLaSemaine ignore les posts à la corbeille (sinon une semaine jetée bloque toute écriture)", async () => {
    await depsSemaine.postsDeLaSemaine("u1", 15, "2026-12-07");
    expect(sql(h.where[0])).toMatch(/"supprime_le" is null/);
    // Le rattrapage, lui, demande aussi ce qui a été jeté : une semaine vidée exprès n'est pas réécrite.
    await depsSemaine.postsDeLaSemaine("u1", 15, "2026-12-07", true);
    expect(sql(h.where[1])).not.toMatch(/supprime_le/);
    expect(sql(h.where[1])).toMatch(/"user_id" = /);
  });
});
