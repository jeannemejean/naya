// Base simulée : on relit le SQL produit par ecrireCouche.
import { describe, it, expect, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ set: [] as any[], where: [] as any[] }));
vi.mock("../../db", () => {
  const suite: any = {
    set: (v: any) => { h.set.push(v); return suite; },
    where: (w: any) => { h.where.push(w); return suite; },
    then: (ok: any, ko: any) => Promise.resolve([]).then(ok, ko),
  };
  return { db: { update: () => suite }, pool: { query: vi.fn(), on: vi.fn() } };
});
vi.mock("../../storage", () => ({ storage: {} }));
vi.mock("../milestone-engine", () => ({ createMilestoneChain: vi.fn() }));

const { depsPlan } = await import("./plan-deps");

describe("ecrireCouche", () => {
  it("écrit la couche sur le plan de l'utilisatrice, et seulement lui", async () => {
    const couche = { proposeeLe: "2026-12-08", campagnes: [] };
    await depsPlan.ecrireCouche("u1", 4, couche);
    expect(h.set[0]).toEqual({ couche });
    const q = new PgDialect().sqlToQuery(h.where[0]);
    expect(q.sql).toMatch(/"user_id" = \$\d/);
    expect(q.sql).toMatch(/"id" = \$\d/);
    expect(q.params).toEqual(expect.arrayContaining(["u1", 4]));
  });
});
