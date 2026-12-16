// Le verrou de rédaction en base : un seul passage rédige un post ; un verrou laissé par un
// serveur redémarré se reprend. Base simulée : on lit le SQL généré, aucune connexion.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ appels: [] as any[], lignes: [] as any[] }));
vi.mock("../../db", () => ({
  db: {
    update: () => {
      const appel: any = {};
      h.appels.push(appel);
      const suite: any = { set: (v: any) => { appel.set = v; return suite; }, where: (w: any) => { appel.where = w; return suite; }, returning: async () => h.lignes };
      return suite;
    },
  },
  pool: { query: vi.fn(), on: vi.fn() },
}));
const { depsRedaction } = await import("./deps");
beforeEach(() => { h.appels = []; h.lignes = [{ id: 5 }]; });

describe("reserverRedaction", () => {
  it("prend un post sans consigne, ou reprend un verrou de plus de 10 minutes dont le texte n'a jamais été écrit", async () => {
    const avant = Date.now();
    expect(await depsRedaction.reserverRedaction(5, "u", "L'idée")).toBe(true);
    const { sql, params } = new PgDialect().sqlToQuery(h.appels[0].where);
    expect(sql).toContain('"content"."consigne" is null or');
    expect(sql).toContain("not in ('draft', 'ready')");
    expect(sql).toContain('"content"."updated_at" <');
    const seuil = params.map((p) => Date.parse(String(p))).find((t) => Math.abs(avant - 10 * 60_000 - t) < 5_000);
    expect(seuil).toBeDefined();
    // Le verrou repris est daté d'aujourd'hui : un deuxième passage ne le reprend pas.
    expect(h.appels[0].set.updatedAt.getTime()).toBeGreaterThanOrEqual(avant);
  });
  it("pris par un autre passage : faux", async () => {
    h.lignes = [];
    expect(await depsRedaction.reserverRedaction(5, "u", "L'idée")).toBe(false);
  });
});
