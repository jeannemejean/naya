// Les suites de la prospection, côté base : aucune base réelle, les clauses sont rendues en SQL
// par le dialecte Postgres de drizzle (même procédé que storage.inbox-restauration.test.ts).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ appels: [] as any[], resultats: {} as Record<string, any[]>, enPanne: "" }));

vi.mock("./db", () => {
  const nom = (t: any) => t?.[Symbol.for("drizzle:Name")] ?? "?";
  const chaine = (op: string, table?: any) => {
    const a: any = { op, table: nom(table) };
    h.appels.push(a);
    const c: any = {
      from: (t: any) => { a.table = nom(t); return c; }, set: (v: any) => { a.set = v; return c; }, where: (w: any) => { a.where = w; return c; },
      returning: () => c, innerJoin: () => c, orderBy: () => c, limit: () => c,
      then: (ok: any, ko: any) => (h.enPanne === `${op}:${a.table}` ? Promise.reject(new Error("base")) : Promise.resolve(h.resultats[`${op}:${a.table}`] ?? [])).then(ok, ko),
    };
    return c;
  };
  const ex = { select: () => chaine("select"), selectDistinct: () => chaine("select"), update: (t: any) => chaine("update", t), insert: (t: any) => ({ values: () => chaine("insert", t) }) };
  return { db: { ...ex, transaction: async (fn: any) => { const r = await fn(ex); h.appels.push({ op: "commit", table: "" }); return r; } }, pool: { query: vi.fn(), on: vi.fn() } };
});

const { storage } = await import("./storage");
const { archiverTachesDuProspect } = await import("./services/suites/taches");
const { depsSequences } = await import("./services/suites/sequences-deps");
const q = (w: any) => new PgDialect().sqlToQuery(w);
const de = (op: string, table: string) => h.appels.filter((a) => a.op === op && a.table === table);
beforeEach(() => { h.appels = []; h.resultats = {}; h.enPanne = ""; });

describe("noterTonaliteSuiteInbox", () => {
  it("n'écrase ni une décision déjà prise pour cette réponse, ni la suite d'une réponse plus récente", async () => {
    await storage.noterTonaliteSuiteInbox(11, { le: "2026-12-16T08:00:00.000Z", tonalite: "positive" });
    const { sql, params } = q(de("update", "inbox_conversations")[0].where);
    expect(sql).toContain("->'suite'->>'le'");
    expect(sql).toMatch(/->>'choix' is null/);
    expect(sql).toMatch(/->>'statut' is null/);
    expect(params.filter((x) => x === "2026-12-16T08:00:00.000Z")).toHaveLength(2); // plus ancienne, ou la même sans décision
  });
});

describe("archiverTachesDuProspect", () => {
  it("les relances, suites et propositions ouvertes de ce prospect, chez cette utilisatrice seulement", async () => {
    await archiverTachesDuProspect(7, "u1");
    const [maj] = de("update", "tasks");
    expect(maj.set.archivedAt).toBeInstanceOf(Date);
    const { sql, params } = q(maj.where);
    expect(params).toEqual(expect.arrayContaining([7, "u1", "relance_prospect", "proposition_prospect", false]));
    expect(params).not.toContain("reponse_prospect"); // « Répondre à X » reste : le merci peut encore partir
    expect(sql).toContain('"tasks"."archived_at" is null');
  });
});

describe("une désinscription", () => {
  const FICHE = { userId: "u1", email: "a@b.fr", linkedinProviderId: null, linkedinUrl: null };
  it("retire du planning ce qui était prévu pour ce prospect, une fois la désinscription enregistrée", async () => {
    h.resultats = { "select:leads": [FICHE], "update:lead_sequence_state": [{ id: 1 }] };
    expect(await storage.desinscrireProspect(7)).toBe("lead");
    expect(h.appels.map((a) => `${a.op}:${a.table}`)).toEqual(["select:leads", "update:lead_sequence_state", "commit:", "update:tasks"]);
    expect(q(de("update", "tasks")[0].where).params).toContain(7);
  });
  it("le planning en panne n'annule jamais une désinscription", async () => {
    const bruit = vi.spyOn(console, "error").mockImplementation(() => {});
    h.resultats = { "select:leads": [FICHE], "update:lead_sequence_state": [{ id: 1 }] };
    h.enPanne = "update:tasks";
    expect(await storage.desinscrireProspect(7)).toBe("lead");
    bruit.mockRestore();
  });
  it("fiche inconnue : aucune tâche touchée", async () => {
    expect(await storage.desinscrireProspect(7)).toBe("inconnu");
    expect(de("update", "tasks")).toHaveLength(0);
  });
});

describe("les prospects dont la séquence est finie", () => {
  const fiche = (id: number, x: any = {}) => ({
    id, userId: "u1", name: `P${id}`, company: null, email: "claire@ex.test", linkedinUrl: null, linkedinProviderId: null, instagramUrl: null,
    stage: "messages_ready", archivedAt: null, prospectionCampaignId: 5, projectId: 3, tags: null, ...x,
  });
  it("une réponse reçue sur une fiche archivée de la même personne compte : elle n'est pas « sans réponse »", async () => {
    h.resultats = {
      "select:leads": [fiche(1), fiche(2, { archivedAt: new Date("2026-11-01") })],
      "select:lead_sequence_state": [{ leadId: 1, status: "completed" }, { leadId: 2, status: "stopped_replied" }],
    };
    const lus = await depsSequences.prospects("u1", { campagneId: 5 });
    expect(lus.map((p) => p.leadId)).toEqual([1]); // l'archivée sert à reconnaître la personne, pas à être relancée
    expect(lus[0].fini.aRepondu).toBe(true);
    const { sql, params } = q(de("select", "leads")[0].where);
    expect(params).toEqual(["u1"]);
    expect(sql).not.toContain("archived_at");
  });
});
