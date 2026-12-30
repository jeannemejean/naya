// Les places de la semaine se comptent sur le calendrier réel : un post à la corbeille n'en prend pas.
// Base simulée : on relit le SQL produit.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ where: [] as any[], lignes: [] as any[] }));
vi.mock("../../../db", () => {
  const suite: any = {
    from: () => suite, innerJoin: () => suite, orderBy: () => suite, limit: () => suite,
    where: (w: any) => { h.where.push(w); return suite; },
    then: (ok: any, ko: any) => Promise.resolve(h.lignes).then(ok, ko),
  };
  return { db: { select: () => suite }, pool: { query: vi.fn(), on: vi.fn() } };
});
vi.mock("../../../storage", () => ({ storage: {} }));

vi.mock("../../weekend/hors-semaine", () => ({ projetsDuWeekend: async () => new Set([15]) }));

vi.mock("../../fil/interrupteur", () => ({ budgetProductionActifPour: () => true, lectureCampagnesActivePour: () => false }));
const { depsSemaine, ecrireDansLeBudget, ecrireSemaineDuMoment } = await import("./ecrire-semaine-deps");
const sql = (w: any) => new PgDialect().sqlToQuery(w).sql;
beforeEach(() => { h.where = []; h.lignes = []; vi.restoreAllMocks(); });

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

describe("ecrireSemaineDuMoment — un projet qui se fait le week-end", () => {
  const LUNDI = "2026-12-07", JEUDI = "2026-12-10";
  it("le passage du matin le saute, en rattrapage comme pour la semaine suivante ; demandé, il est écrit", async () => {
    vi.spyOn(depsSemaine, "projetsAvecBudget").mockResolvedValue([{ id: 15, budget: { habituel: 1, max: 2 } }, { id: 16, budget: { habituel: 1, max: 2 } }]);
    const lus = vi.spyOn(depsSemaine, "campagnesActives").mockResolvedValue([]);
    for (const jour of [LUNDI, JEUDI]) {
      lus.mockClear();
      await ecrireSemaineDuMoment("u1", { siVide: true }, jour);
      expect(lus.mock.calls.map((c) => c[1])).toEqual([16]);
      lus.mockClear();
      await ecrireSemaineDuMoment("u1", { seulement: 15 }, jour);
      expect(lus.mock.calls.map((c) => c[1])).toEqual([15]);
    }
  });
});

describe("ecrireDansLeBudget — lancer une campagne", () => {
  const JEUDI = "2026-12-10"; // la semaine en cours et la suivante
  const ecrits = async (...demande: [number] | [number, number[]]) => {
    h.lignes = [{ budget: { habituel: 1, max: 2 } }];
    vi.spyOn(depsSemaine, "projetsAvecBudget").mockResolvedValue([15, 16, 17].map((id) => ({ id, budget: { habituel: 1, max: 2 } })));
    const lus = vi.spyOn(depsSemaine, "campagnesActives").mockResolvedValue([]);
    vi.spyOn(depsSemaine, "essaisDeLaSemaine").mockResolvedValue([]);
    await ecrireDansLeBudget("u1", demande[0], JEUDI, demande[1]);
    return lus.mock.calls.map((c) => c[1]);
  };
  it("sur un autre projet : la semaine du projet du week-end n'est pas écrite", async () => {
    expect(await ecrits(16)).toEqual([16, 17, 16, 17]);
  });
  it("sur le projet du week-end : la sienne est écrite", async () => {
    expect(await ecrits(15)).toEqual([15, 16, 17, 15, 16, 17]);
  });
  it("une bascule acceptée pour plusieurs projets les demande tous, quel que soit leur ordre", async () => {
    expect(await ecrits(16, [16, 15])).toEqual([15, 16, 17, 15, 16, 17]);
  });
});
