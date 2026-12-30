// Ce que la base rend aux prompts : jamais un moment perso (ni son retour, ni une note écrite dedans).
// Aucune base réelle : les clauses sont rendues en SQL par le dialecte Postgres de drizzle.
import { describe, it, expect, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const clauses: unknown[] = [];
vi.mock("./db", () => {
  const q: any = { from: () => q, where: (w: unknown) => { clauses.push(w); return q; }, orderBy: () => q, limit: async () => [] };
  return { db: { select: () => q }, pool: { query: vi.fn(), on: vi.fn() } };
});
const { storage } = await import("./storage");
const lue = async (lire: () => Promise<unknown>) => {
  clauses.length = 0;
  await lire();
  return new PgDialect().sqlToQuery(clauses[0] as any);
};

describe("lectures pour les prompts et la vie perso", () => {
  it("les retours : hors vie perso, les sources vides gardées, filtrés avant la limite", async () => {
    for (const projet of [undefined, 3]) {
      const { sql, params } = await lue(() => storage.getRecentTaskFeedback("u", projet, 30));
      expect(sql).toMatch(/\("task_feedback"\."task_source" is null or "task_feedback"\."task_source" <> \$\d+\)/);
      expect(params).toContain("vie_perso");
    }
  });
  it("les notes : pas celles d'une tâche perso", async () => {
    for (const projet of [undefined, 3]) {
      const { sql, params } = await lue(() => storage.getRecentWorkspaceEntries("u", projet, 20));
      expect(sql).toMatch(/not exists \(select 1 from "tasks" where "tasks"\."id" = "task_workspace_entries"\."task_id" and "tasks"\."source" = \$\d+\)/);
      expect(params).toContain("vie_perso");
    }
  });
});
