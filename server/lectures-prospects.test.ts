// Lectures légères des prospects (21 déc. 2026). La page d'une campagne lançait trois lectures de
// TOUTES les fiches du compte en entier (312 lignes, ≈ 2,5 Mo dont 1,6 Mo de profils LinkedIn bruts) :
// 7,7 s pour /api/leads, 8,7 s pour /api/prospection/a-faire, 7,9 s pour /api/suites.
// SQL seulement, sur une base factice qui refuse toute requête.
import { describe, it, expect, vi } from "vitest";

vi.mock("./db", async () => await import("./services/fil/__fixtures__/db-factice"));

const { requeteEtatsProspects, requeteFichesSuites, requeteListeProspects, requeteProspectsAValider, requetesDuFil } = await import("./lectures-prospects");

const LOURDES = ['"enriched_profile"', '"audit_notes"', '"prospect_brief"', '"strategic_notes"', '"message1"'];

describe("état des prospects (À toi de jouer)", () => {
  it("ne lit que ce qui décide de l'état : aucune colonne lourde", () => {
    const { sql } = requeteEtatsProspects("u1").toSQL();
    for (const c of LOURDES) expect(sql).not.toContain(c);
    expect(sql).toContain('"stage"');
    expect(sql).toContain('"validated_at"');
    expect(sql).toContain('"tags"');
  });

  it("une campagne : filtrée en base, archivées exclues, scopée à l'utilisatrice", () => {
    const { sql, params } = requeteEtatsProspects("u1", 15).toSQL();
    expect(sql).toMatch(/"leads"\."prospection_campaign_id" = \$\d/);
    expect(sql).toMatch(/"leads"\."archived_at" is null/);
    expect(params).toEqual(expect.arrayContaining(["u1", 15]));
  });

  it("toutes les campagnes : aucun filtre de campagne", () => {
    const { sql } = requeteEtatsProspects("u1").toSQL();
    expect(sql).not.toContain('"prospection_campaign_id" =');
  });
});

describe("fiches des suites", () => {
  it("seulement les champs que lisent les règles des suites, archivées comprises", () => {
    const { sql, params } = requeteFichesSuites("u1").toSQL();
    for (const c of LOURDES) expect(sql).not.toContain(c);
    expect(sql).toContain('"linkedin_provider_id"');
    expect(sql).toContain('"email"');
    expect(sql).not.toContain('"archived_at" is null');
    expect(params).toEqual(["u1"]);
  });
});

describe("liste des prospects (/api/leads)", () => {
  it("garde toutes les colonnes mais pas le profil LinkedIn brut, que la page ne lit pas", () => {
    const { sql } = requeteListeProspects("u1").toSQL();
    expect(sql).toMatch(/"enriched_profile" - 'linkedin'/);
    expect(sql).toContain('"audit_notes"');
    expect(sql).toContain('"prospect_brief"');
    expect(sql).toMatch(/"leads"\."archived_at" is null/);
  });
});

describe("prospects à valider (téléphone)", () => {
  it("rien de lourd, messages prêts seulement, campagne et prospect du même compte, ordre stable", () => {
    const { sql, params } = requeteProspectsAValider("u1").toSQL();
    for (const c of LOURDES) expect(sql).not.toContain(c);
    expect(sql).toMatch(/"leads"\."archived_at" is null/);
    expect(sql).toMatch(/left join "lead_sequence_state"/);
    expect(params).toEqual(["u1", "u1", "messages_ready"]);
    expect(sql).toMatch(/order by "leads"\."prospection_campaign_id" asc, "leads"\."id" asc/);
  });
});

describe("le fil de la prospection", () => {
  const sqls = (campagneId?: number) => Object.fromEntries(Object.entries(requetesDuFil("u1", campagneId)).map(([k, q]) => [k, (q as any).toSQL() as { sql: string; params: unknown[] }]));
  it("chaque lecture est limitée à l'utilisatrice, et à la campagne quand elle est donnée", () => {
    for (const [nom, q] of Object.entries(sqls())) expect(q.params, nom).toContain("u1");
    for (const [nom, q] of Object.entries(sqls(15))) if (nom !== "aTraiter") expect(q.params, nom).toContain(15);
  });
  it("du profil et du brief, seulement les morceaux utiles : ni le profil LinkedIn brut, ni l'audit, ni les textes", () => {
    const { sql } = sqls().lignes;
    for (const c of ['"audit_notes"', '"strategic_notes"', '"message1"']) expect(sql).not.toContain(c);
    expect(sql).not.toMatch(/"enriched_profile"(?! *(->|#>))/);
    expect(sql).not.toMatch(/"prospect_brief"(?! *(->|is))/);
    expect(sql).toMatch(/"leads"\."archived_at" is null/);
  });
  it("les messages écrits sont comptés, pas lus ; un envoi revenu ne compte pas", () => {
    expect(sqls().messages.sql).not.toContain('"body"');
    expect(sqls().touches.sql).toMatch(/"sent_at" is not null/);
    expect(sqls().touches.sql).toMatch(/"bounced_at" is null/);
  });
});
