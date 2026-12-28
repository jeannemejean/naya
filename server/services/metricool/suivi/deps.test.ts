// Les réservations atomiques du rapprochement (câblage réel, base simulée) : l'état posé et la
// condition qui rend la réservation unique.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ set: null as any, where: null as any, rendu: [] as any[], lignes: [] as any[] }));
vi.mock("../../../db", () => ({
  db: {
    select: () => ({ from: () => ({ where: async (w: any) => { h.where = w; return h.lignes; } }) }),
    update: () => ({ set: (s: any) => { h.set = s; return { where: (w: any) => { h.where = w; return { returning: async () => h.rendu }; } }; } }),
  },
}));
vi.mock("../../../storage", () => ({ storage: {} }));
vi.mock("../client", () => ({ postsPlanifiesMetricool: vi.fn() }));
vi.mock("../store", () => ({ lireConnexionMetricool: vi.fn() }));
vi.mock("../../claude", () => ({ callClaude: vi.fn() }));
vi.mock("../../agent/propositions", () => ({ proposerHorsConversation: vi.fn() }));

const { depsSuivi, depsAtelierExterne } = await import("./deps");
const sqlDe = (w: any) => { const q = new PgDialect().sqlToQuery(w); return { sql: q.sql, params: q.params }; };

beforeEach(() => { h.set = null; h.where = null; h.rendu = []; });

describe("lignes externes du projet", () => {
  it("une ligne sans date dont la référence vient d'être lue est rendue, sans date", async () => {
    h.lignes = [{ id: 430, metricoolRef: "7:instagram", body: "x", scheduledFor: null, postStatus: "pending", sourceId: null, remplaceContentId: null, rapprochement: "aucun", supprimeLe: null }];
    const lignes = await depsSuivi.lignesExternes("u1", 15, new Date("2026-12-27T23:00:00Z"), new Date("2027-01-11T22:59:59Z"), ["7:instagram"]);
    expect(lignes).toEqual([expect.objectContaining({ id: 430, metricoolRef: "7:instagram", scheduledFor: null })]);
    expect(sqlDe(h.where).params).toEqual(expect.arrayContaining(["u1", 15, "7:instagram"]));
  });
});

describe("réservations du rapprochement", () => {
  it("le tour réserve une ligne jamais jugée en « en_jugement »", async () => {
    h.rendu = [{ id: 5 }];
    expect(await depsSuivi.reclamer(5, "u1")).toBe(true);
    expect(h.set.rapprochement).toBe("en_jugement");
    expect(sqlDe(h.where).sql).toContain('"rapprochement" is null');
    h.rendu = [];
    expect(await depsSuivi.reclamer(5, "u1")).toBe(false);
  });

  it("le choix de Jeanne réserve seulement une ligne « a_confirmer », en « en_choix »", async () => {
    h.rendu = [{ id: 5, projectId: 15, origine: "metricool", metricoolRef: "1:linkedin", scheduledFor: new Date("2026-12-15T09:00:00Z"), body: "x", rapprochement: "en_choix" }];
    expect(await depsAtelierExterne.reclamerChoix("u1", 5)).toMatchObject({ id: 5, rapprochement: "en_choix", scheduledFor: "2026-12-15T09:00:00.000Z" });
    expect(h.set.rapprochement).toBe("en_choix");
    const w = sqlDe(h.where);
    expect(w.sql).toContain('"rapprochement" = $');
    expect(w.params).toEqual(expect.arrayContaining([5, "u1", "metricool", "a_confirmer"]));
    h.rendu = [];
    expect(await depsAtelierExterne.reclamerChoix("u1", 5)).toBeNull();
  });

  it("« Aucun » : « a_confirmer » → « aucun », faux si déjà traitée", async () => {
    h.rendu = [{ id: 5 }];
    expect(await depsAtelierExterne.aucun("u1", 5)).toBe(true);
    expect(h.set.rapprochement).toBe("aucun");
    expect(sqlDe(h.where).params).toEqual(expect.arrayContaining([5, "u1", "a_confirmer"]));
    h.rendu = [];
    expect(await depsAtelierExterne.aucun("u1", 5)).toBe(false);
  });
});
