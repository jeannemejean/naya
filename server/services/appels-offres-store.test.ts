// upsertDepuisVeille : ce qu'il écrit, ce qu'il ne réécrit jamais. Base factice, aucune connexion.
import { describe, it, expect, vi } from "vitest";
import { getTableName, type SQL } from "drizzle-orm";

vi.mock("../db", () => ({ db: {} }));
const { upsertDepuisVeille } = await import("./appels-offres-store");

function fausseBase(dejaRelies = 0) {
  const appels: Array<{ table: string; values: any; conflit: any }> = [];
  const tx = {
    insert: (table: any) => ({
      values: (values: any) => ({
        onConflictDoUpdate: async (conflit: any) => { appels.push({ table: getTableName(table), values, conflit }); },
      }),
    }),
    select: () => ({ from: () => ({ where: () => ({ limit: async () => (dejaRelies ? [{ id: 1 }] : []) }) }) }),
    update: (table: any) => ({ set: (set: any) => ({ where: async () => { appels.push({ table: getTableName(table), set } as any); } }) }),
  };
  const db = { transaction: vi.fn(async (fn: (t: any) => Promise<void>) => fn(tx)) };
  return { db: db as any, appels };
}

const ligne = (over: Record<string, unknown> = {}) => ({
  objet: "Communication 2027", statut: "premier_jet_pret" as const, notes: "note veille",
  offresJmd: ["IN SCENA"], source: "notion_import", sourceId: "abc", ...over,
});

describe("upsertDepuisVeille", () => {
  it("insère tout pour une ligne neuve, mais ne réécrit ni statut ni notes sur une existante", async () => {
    const { db, appels } = fausseBase();
    const r = await upsertDepuisVeille("user-1", [ligne()], { projectId: 7 }, db);
    expect(r.ecrites).toBe(1);
    expect(db.transaction).toHaveBeenCalledTimes(1);
    const [a] = appels;
    expect(a.table).toBe("appels_offres");
    expect(a.values).toMatchObject({ userId: "user-1", projectId: 7, statut: "premier_jet_pret", notes: "note veille" });
    expect(a.conflit.set).not.toHaveProperty("statut");
    expect(a.conflit.set).not.toHaveProperty("notes");
    expect(a.conflit.set).not.toHaveProperty("userId");
    expect(a.conflit.set).toMatchObject({ objet: "Communication 2027", projectId: 7 });
    expect(a.conflit.target).toHaveLength(3);
  });

  it("relié à un projet : l'onglet Appels d'offres de CE projet s'allume ; sans projet, rien ne change", async () => {
    const { db, appels } = fausseBase();
    await upsertDepuisVeille("user-1", [ligne()], { projectId: 7 }, db);
    expect(appels.filter((a) => a.table === "projects")).toMatchObject([{ set: { appelsOffres: true } }]);
    const autre = fausseBase();
    await upsertDepuisVeille("user-1", [ligne()], {}, autre.db);
    expect(autre.appels.filter((a) => a.table === "projects")).toEqual([]);
    const rien = fausseBase();
    await upsertDepuisVeille("user-1", [], { projectId: 7 }, rien.db);
    expect(rien.appels).toEqual([]);
  });

  it("option éteinte par la personne : la veille du matin ne la rallume pas", async () => {
    const { db, appels } = fausseBase(3);
    await upsertDepuisVeille("user-1", [ligne()], { projectId: 7 }, db);
    expect(appels.map((a) => a.table)).toEqual(["appels_offres"]);
  });

  it("sans projet : garde celui déjà en base (expression SQL, pas null)", async () => {
    const { db, appels } = fausseBase();
    await upsertDepuisVeille("user-1", [ligne()], {}, db);
    expect(appels[0].values.projectId).toBeNull();
    const p = appels[0].conflit.set.projectId as SQL;
    expect(p).not.toBeNull();
    expect(typeof p).toBe("object");
  });

  it("refuse une ligne sans source_id, avant toute écriture", async () => {
    const { db, appels } = fausseBase();
    await expect(upsertDepuisVeille("user-1", [ligne(), ligne({ sourceId: "" })], {}, db)).rejects.toThrow(/source_id/);
    await expect(upsertDepuisVeille("user-1", [ligne({ sourceId: null })] as any, {}, db)).rejects.toThrow(/source_id/);
    expect(db.transaction).not.toHaveBeenCalled();
    expect(appels).toHaveLength(0);
  });

  it("refuse sans utilisatrice", async () => {
    const { db } = fausseBase();
    await expect(upsertDepuisVeille("", [ligne()], {}, db)).rejects.toThrow(/userId/);
  });
});

describe("rafraichirDepuisVeille", () => {
  function baseMaj() {
    const maj: Array<{ table: string; set: any; where: unknown }> = [];
    const db = {
      update: (table: any) => ({
        set: (set: any) => ({
          where: (where: unknown) => ({ returning: async () => { maj.push({ table: getTableName(table), set, where }); return [{ id: 1 }]; } }),
        }),
      }),
    };
    return { db: db as any, maj };
  }

  it("n'écrit que les faits fournis : jamais statut, notes ni qualification", async () => {
    const { rafraichirDepuisVeille } = await import("./appels-offres-store");
    const { db, maj } = baseMaj();
    const faits = { dateLimite: new Date("2026-12-07T22:59:00Z"), montantEstimeHt: "250000.00", lienDce: "", statut: "ecarte", notes: "x", scoreAdequation: "fort" } as any;
    expect(await rafraichirDepuisVeille("user-1", 4, faits, {}, db)).toBe(true);
    expect(maj[0].table).toBe("appels_offres");
    expect(Object.keys(maj[0].set).sort()).toEqual(["dateLimite", "montantEstimeHt", "updatedAt"]);
  });

  it("date limite : une ligne déjà rectifiée (avis_lies non vide) garde la date du rectificatif", async () => {
    const { rafraichirDepuisVeille } = await import("./appels-offres-store");
    const { db, maj } = baseMaj();
    await rafraichirDepuisVeille("user-1", 4, { dateLimite: new Date("2026-12-07T22:59:00Z") }, {}, db);
    const d = maj[0].set.dateLimite;
    expect(d).not.toBeInstanceOf(Date);
    expect(JSON.stringify(d.queryChunks?.map((c: any) => c?.value ?? ""))).toContain("cardinality(");
  });

  it("rien à écrire : aucune requête", async () => {
    const { rafraichirDepuisVeille } = await import("./appels-offres-store");
    const { db, maj } = baseMaj();
    expect(await rafraichirDepuisVeille("user-1", 4, {}, {}, db)).toBe(false);
    expect(maj).toHaveLength(0);
  });

  it("ligne Notion (seulementVides) : chaque fait passe par coalesce, jamais une valeur brute qui écraserait", async () => {
    const { rafraichirDepuisVeille } = await import("./appels-offres-store");
    const { db, maj } = baseMaj();
    await rafraichirDepuisVeille("user-1", 4, { dateLimite: new Date("2026-12-07T22:59:00Z"), departement: "92" }, { seulementVides: true }, db);
    const set = maj[0].set;
    for (const k of ["dateLimite", "departement"]) {
      expect(set[k]).not.toBeInstanceOf(Date);
      expect(typeof set[k]).toBe("object");
      expect(JSON.stringify(set[k].queryChunks?.map((c: any) => c?.value ?? "")) ?? "").toContain("coalesce(");
    }
  });
});

describe("premier jet", () => {
  it("l'upsert de la veille ne réécrit jamais un premier jet existant", async () => {
    const { db, appels } = fausseBase();
    await upsertDepuisVeille("user-1", [ligne({ premierJet: "https://claude.ai/design/x" })], {}, db);
    expect(appels[0].values.premierJet).toBe("https://claude.ai/design/x");
    expect(appels[0].conflit.set).not.toHaveProperty("premierJet");
  });

  it("enregistrerPremierJet : écrit le texte, statut « premier jet prêt » seulement depuis « repéré », filtré par userId", async () => {
    const { enregistrerPremierJet } = await import("./appels-offres-store");
    const { PgDialect } = await import("drizzle-orm/pg-core");
    let set: any; let where: SQL | undefined;
    const db = { update: () => ({ set: (s: any) => { set = s; return { where: (w: SQL) => { where = w; return { returning: async () => [{ id: 5 }] }; } }; } }) };
    expect(await enregistrerPremierJet(5, "user-1", "# AO", db as any)).toBe(true);
    expect(set.premierJet).toBe("# AO");
    const d = new PgDialect();
    const statut = d.sqlToQuery(set.statut);
    expect(statut.sql).toMatch(/case when "appels_offres"."statut" = 'repere' then 'premier_jet_pret' else "appels_offres"."statut" end/);
    const w = d.sqlToQuery(where!);
    expect(w.params).toEqual([5, "user-1", "repere", "premier_jet_pret", "en_redaction"]);
  });
});
