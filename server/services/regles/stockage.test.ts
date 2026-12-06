import { describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

// Base mockée : on capture la condition WHERE pour la rendre en SQL.
const capture = vi.hoisted(() => ({ where: null as any }));
vi.mock("../../db", () => {
  const chaine: any = {
    from: () => chaine,
    where: (c: any) => { capture.where = c; return chaine; },
    orderBy: () => Promise.resolve([]),
  };
  return { db: { select: () => chaine } };
});

import { reglesActives, reglesCommunaute, reglesDuProjet, toutesReglesActives } from "./stockage";

const rendu = () => new PgDialect().sqlToQuery(capture.where);

describe("portée des règles", () => {
  it("reglesActives, reglesDuProjet et toutesReglesActives ne lisent que la portée contenu", async () => {
    for (const lire of [() => reglesActives("u", 15), () => reglesDuProjet("u", 15), () => toutesReglesActives("u")]) {
      await lire();
      const q = rendu();
      expect(q.sql).toContain('"portee" = $');
      expect(q.params).toContain("contenu");
      expect(q.params).not.toContain("communaute");
    }
  });
  it("reglesCommunaute ne lit que la portée communauté du projet", async () => {
    await reglesCommunaute("u", 15);
    const q = rendu();
    expect(q.params).toContain("communaute");
    expect(q.params).toContain(15);
    expect(q.params).not.toContain("contenu");
  });
});
