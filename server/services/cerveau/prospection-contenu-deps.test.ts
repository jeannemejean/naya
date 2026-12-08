// Base simulée : on relit le SQL produit (même méthode que ecrire-semaine-deps.test.ts).
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ where: [] as any[], lignes: [] as any[][] }));
vi.mock("../../db", () => {
  const suite: any = {
    from: () => suite, innerJoin: () => suite, orderBy: () => suite, limit: () => suite,
    where: (w: any) => { h.where.push(w); return suite; },
    then: (ok: any, ko: any) => Promise.resolve(h.lignes.shift() ?? []).then(ok, ko),
  };
  return { db: { select: () => suite }, pool: { query: vi.fn(), on: vi.fn() } };
});

const { campagnesProspectionDuProjet, formesDuProjet } = await import("./prospection-contenu-deps");
const sql = (w: any) => new PgDialect().sqlToQuery(w);
beforeEach(() => { h.where = []; h.lignes = []; });

describe("campagnesProspectionDuProjet", () => {
  it("ignore pause, terminée et autre projet : seulement active, même utilisatrice, même projet", async () => {
    await campagnesProspectionDuProjet("u1", 15);
    const q = sql(h.where[0]);
    expect(q.sql).toMatch(/"status" = \$\d/);
    expect(q.sql).toMatch(/"project_id" = \$\d/);
    expect(q.sql).toMatch(/"user_id" = \$\d/);
    expect(q.params).toEqual(expect.arrayContaining(["active", 15, "u1"]));
  });
  it("projet nul : aucune requête, aucune campagne", async () => {
    expect(await campagnesProspectionDuProjet("u1", null)).toEqual([]);
    expect(h.where).toHaveLength(0);
  });
  it("garde les 3 dernières vagues de chaque campagne, la plus récente d'abord", async () => {
    h.lignes = [
      [{ id: 1, name: "UK", targetSector: null, offer: null, campaignBrief: null, messageAngle: null, marche: "GB", langue: "en" }],
      [4, 3, 2, 1].map((j) => ({ campaignId: 1, createdAt: new Date(`2026-12-0${j}T10:00:00Z`) })),
    ];
    const [r] = await campagnesProspectionDuProjet("u1", 15);
    expect(r.dernieresVagues).toEqual(["2026-12-04", "2026-12-03", "2026-12-02"]);
    expect(r).toMatchObject({ nom: "UK", marche: "GB", langue: "en" });
  });
});

describe("formesDuProjet", () => {
  it("lit le plan validé de ce projet et renvoie les formes de sa méthode", async () => {
    h.lignes = [[{ methodeId: "premier-client-agence-creative", methode: null }]];
    expect(await formesDuProjet("u1", 15)).toEqual(["regard", "coulisses"]);
    const q = sql(h.where[0]);
    expect(q.params).toEqual(expect.arrayContaining(["u1", "valide", 15]));
  });
  it("sans plan validé : []", async () => expect(await formesDuProjet("u1", 15)).toEqual([]));
});

describe("vagues prévues par la couche", () => {
  it("les vagues de la couche sont associées à la bonne campagne, futures seulement, 3 au plus", async () => {
    h.lignes = [
      [{ id: 1, name: "UK", targetSector: null, offer: null, campaignBrief: null, messageAngle: null, marche: "GB", langue: "en" },
       { id: 2, name: "FR", targetSector: null, offer: null, campaignBrief: null, messageAngle: null, marche: null, langue: null }],
      [],
      [{ couche: { proposeeLe: "2026-12-01", campagnes: [
        { cle: "uk", prospectionCampaignId: 1, vagues: [{ date: "2026-12-01", nombre: 15 }, { date: "2027-01-11", nombre: 15 }, { date: "2027-02-15", nombre: 15 }, { date: "2027-03-01", nombre: 15 }, { date: "2027-03-02", nombre: 15 }] },
        { cle: "piste", prospectionCampaignId: null, vagues: [] },
      ] } }],
    ];
    const r = await campagnesProspectionDuProjet("u1", 15, "2026-12-08");
    expect(r.find((x) => x.nom === "UK")!.prochainesVagues).toEqual(["2027-01-11", "2027-02-15", "2027-03-01"]);
    expect(r.find((x) => x.nom === "FR")!.prochainesVagues).toEqual([]);
  });
});
