// 24 déc. 2026 : confirmer une étape cochait toutes ses tâches ouvertes, donc du travail que
// personne n'avait fait (« Relancer Adidas… » passait pour fait). Fermer une étape ne coche plus
// que l'ancienne tâche-jalon (type « milestone »), jamais une vraie tâche.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const appels: { table: unknown; set: any; where: any }[] = [];
vi.mock("./../db", () => ({
  db: {
    update: (table: unknown) => ({ set: (set: any) => ({ where: (where: any) => { appels.push({ table, set, where }); return Promise.resolve([]); } }) }),
  },
  pool: { query: vi.fn(), on: vi.fn() },
}));

import { storage } from "../storage";
import { confirmMilestone } from "./milestone-engine";
import { tasks } from "@shared/schema";

const sqlDe = (w: any) => new PgDialect().sqlToQuery(w);
const JALON = { id: 22, projectId: 15, userId: "u", goalId: null, title: "Phase 1", status: "active", order: 0 };

describe("confirmer une étape", () => {
  beforeEach(() => {
    appels.length = 0;
    vi.restoreAllMocks();
    vi.spyOn(storage, "getMilestone").mockResolvedValue(JALON as any);
    vi.spyOn(storage, "getMilestoneConditions").mockResolvedValue([]);
    vi.spyOn(storage, "getMilestones").mockResolvedValue([]);
    vi.spyOn(storage, "updateMilestone").mockResolvedValue({ ...JALON, status: "completed" } as any);
  });

  it("ne coche que l'ancienne tâche-jalon : les vraies tâches ouvertes restent à faire", async () => {
    expect(await confirmMilestone(22)).toMatchObject({ status: "completed" });
    const coches = appels.filter((a) => a.table === tasks && a.set.completed === true);
    expect(coches).toHaveLength(1);
    const { sql, params } = sqlDe(coches[0].where);
    expect(sql).toContain('"tasks"."type" =');
    expect(params).toEqual(expect.arrayContaining([22, "milestone", false]));
  });

  it("aucune autre écriture ne touche à la coche des tâches", async () => {
    await confirmMilestone(22);
    for (const a of appels.filter((x) => x.table === tasks && x.set.completed === undefined)) {
      expect(Object.keys(a.set)).toEqual(["isBlockedByMilestone"]);
    }
  });
});
