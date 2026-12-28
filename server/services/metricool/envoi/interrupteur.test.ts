import { describe, expect, it } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { envoiMetricoolActifPour, brouillonMetricoolPour, sqlParMetricool, sqlProjetRelie } from "./interrupteur";

describe("interrupteur de l'envoi", () => {
  it("par utilisatrice, relu à chaque appel ; vide : rien ne change", () => {
    const suivi = { METRICOOL_SUIVI_USERS: "u0,u1,u2" };
    expect(envoiMetricoolActifPour("u1", suivi)).toBe(false);
    expect(envoiMetricoolActifPour("u1", { ...suivi, METRICOOL_ENVOI_USERS: " u0, u1 " })).toBe(true);
    expect(brouillonMetricoolPour("u1", "instagram", { METRICOOL_ENVOI_BROUILLON_USERS: "u1" })).toBe(true);
    expect(brouillonMetricoolPour("u2", "instagram", { METRICOOL_ENVOI_BROUILLON_USERS: "u1" })).toBe(false);
  });

  it("un réseau contrôlé part normalement, les autres restent en brouillon", () => {
    const env = { METRICOOL_ENVOI_BROUILLON_USERS: "u1", METRICOOL_ENVOI_NORMAL_RESEAUX: " LinkedIn , tiktok" };
    expect(brouillonMetricoolPour("u1", "linkedin", env)).toBe(false);
    expect(brouillonMetricoolPour("u1", "LinkedIn", env)).toBe(false);
    expect(brouillonMetricoolPour("u1", "tiktok", env)).toBe(false);
    expect(brouillonMetricoolPour("u1", "instagram", env)).toBe(true);
    expect(brouillonMetricoolPour("u1", "Instagram", env)).toBe(true);
    // Un post sans réseau lisible ne part jamais seul.
    expect(brouillonMetricoolPour("u1", null, env)).toBe(true);
    expect(brouillonMetricoolPour("u1", "", { ...env, METRICOOL_ENVOI_NORMAL_RESEAUX: "" })).toBe(true);
  });

  it("garde du worker : faux sans personne ; sinon le projet relié à une marque, colonnes qualifiées", () => {
    const d = new PgDialect();
    expect(d.sqlToQuery(sqlParMetricool({})).sql).toBe("false");
    const q = d.sqlToQuery(sqlParMetricool({ METRICOOL_ENVOI_USERS: "u1,u2", METRICOOL_SUIVI_USERS: "u1,u2" }));
    // Qualifiées : dans la sous-requête, « user_id » seul désignerait la colonne de connexions_metricool.
    expect(q.sql).toContain(`"content"."user_id" in ($1, $2)`);
    expect(q.sql).toContain(`cm.user_id = "content"."user_id"`);
    expect(q.sql).toContain(`(m->>'projectId') = "content"."project_id"::text`);
    expect(q.params).toEqual(["u1", "u2"]);
  });

  it("jamais sans le suivi : sans lui, rien ne marquerait le post publié (ni d'erreur de Metricool)", () => {
    const env = { METRICOOL_ENVOI_USERS: "u1,u2", METRICOOL_SUIVI_USERS: "u2" };
    expect(envoiMetricoolActifPour("u1", env)).toBe(false);
    expect(envoiMetricoolActifPour("u2", env)).toBe(true);
    expect(new PgDialect().sqlToQuery(sqlParMetricool(env)).params).toEqual(["u2"]);
    expect(new PgDialect().sqlToQuery(sqlParMetricool({ METRICOOL_ENVOI_USERS: "u1" })).sql).toBe("false");
  });

  it("projet relié à une marque, sans regarder l'interrupteur (la liste d'avant l'allumage)", () => {
    const q = new PgDialect().sqlToQuery(sqlProjetRelie());
    expect(q.sql).toContain(`cm.user_id = "content"."user_id"`);
    expect(q.sql).not.toContain(" in (");
  });
});
