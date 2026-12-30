// Ce que « ce projet se fait le week-end » change dans les automatismes de semaine, et ses requêtes.
// Aucune base réelle : elles sont rendues en SQL par le dialecte Postgres de drizzle.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ appels: [] as any[], resultats: {} as Record<string, any[]> }));
vi.mock("../../db", () => {
  const nom = (t: any) => t?.[Symbol.for("drizzle:Name")] ?? "?";
  const chaine = (op: string, table?: any) => {
    const a: any = { op, table: nom(table) };
    h.appels.push(a);
    const c: any = {
      from: (t: any) => { a.table = nom(t); return c; }, set: (v: any) => { a.set = v; return c; }, where: (w: any) => { a.where = w; return c; },
      innerJoin: () => c, limit: () => c, returning: () => c, for: (v: string) => { a.verrou = v; return c; },
      then: (ok: any, ko: any) => Promise.resolve(h.resultats[`${op}:${a.table}`] ?? []).then(ok, ko),
    };
    return c;
  };
  const ex = { select: () => chaine("select"), update: (t: any) => chaine("update", t), insert: (t: any) => chaine("insert", t), delete: (t: any) => chaine("delete", t) };
  return { db: { ...ex, transaction: async (fn: any) => fn(ex) }, pool: { query: vi.fn(), on: vi.fn() } };
});
const store = vi.hoisted(() => ({ getMilestoneTriggers: vi.fn(async () => [] as any[]) }));
vi.mock("../../storage", () => ({ storage: store }));
const ia = vi.hoisted(() => vi.fn(async (_o: any) => '{"remplis":[]}'));
vi.mock("../claude", () => ({ callClaudeWithContext: ia, CLAUDE_MODELS: { fast: "f", smart: "s" } }));

const { horsDeLaSemaine, oublierRituel, projetsDuWeekend } = await import("./hors-semaine");
const { depsProjetWeekend } = await import("./projet-deps");
const { depsPause } = await import("../projets/pause-deps");
const { allumer, eteindre } = await import("./projet");
const { verifierRegles } = await import("../quand-alors/declencher-deps");
const { depsRelais } = await import("../relais/matin");
const { depsPlacementPlan } = await import("../fil/plan-placement-deps");
const { majRituel } = await import("../ritual-store");
const q = (w: any) => new PgDialect().sqlToQuery(w);
const de = (op: string, table: string) => h.appels.filter((a) => a.op === op && a.table === table);
beforeEach(() => { h.appels = []; h.resultats = {}; vi.clearAllMocks(); vi.unstubAllEnvs(); });

describe("horsDeLaSemaine", () => {
  const P = (id: number, seFaitLeWeekend: boolean, projectStatus = "active") => ({ id, seFaitLeWeekend, projectStatus });
  it("un projet demandé : rien n'est écarté, rien n'est lu", async () => {
    expect(await horsDeLaSemaine("u1", 8)).toEqual({ weekend: new Set(), rien: false });
    expect(h.appels).toEqual([]);
  });
  it("sans projet demandé : ceux du week-end ; rien à écrire s'il ne reste aucun projet de semaine", async () => {
    h.resultats = { "select:projects": [P(7, false), P(8, true)] };
    expect(await horsDeLaSemaine("u1", null)).toEqual({ weekend: new Set([8]), rien: false });
    h.resultats = { "select:projects": [P(7, false, "paused"), P(8, true)] };
    expect(await horsDeLaSemaine("u1", undefined)).toEqual({ weekend: new Set([8]), rien: true });
  });
  it("sans le réglage, comme avant : même tout en pause, même sans projet", async () => {
    h.resultats = { "select:projects": [P(7, false, "paused")] };
    expect(await horsDeLaSemaine("u1", null)).toEqual({ weekend: new Set(), rien: false });
    h.resultats = {};
    expect(await horsDeLaSemaine("u1", null)).toEqual({ weekend: new Set(), rien: false });
  });
});

describe("projet-deps", () => {
  it("allumer : ligne verrouillée, tout borné à elle, mémoire écrite avant le rangement", async () => {
    h.resultats = {
      "select:projects": [{ id: 18, seFaitLeWeekend: false, weekendMemoire: null }],
      "select:tasks": [{ id: 1, title: "T", source: "auto", contentId: null, actionData: null }], "select:recurring_rituals": [{ id: 30, title: "R", days: "tue", startTime: "09:00" }],
    };
    expect(await allumer("u1", 18, depsProjetWeekend)).toEqual({ ok: true });
    expect(de("select", "projects")[0].verrou).toBe("update");
    expect(h.appels.filter((a) => a.op === "update").map((a) => a.table)).toEqual(["projects", "tasks", "recurring_rituals"]);
    for (const a of h.appels) expect(q(a.where).params).toContain("u1");
    const range = de("update", "tasks")[0];
    expect(range.set.archivedAt.toISOString()).toBe(de("update", "projects")[0].set.weekendMemoire.le);
    expect(q(range.where).sql).toContain(`"tasks"."completed" is not true and "tasks"."archived_at" is null`);
  });
  it("eteindre : seulement les tâches rangées à cet instant, jamais une cochée", async () => {
    const le = "2027-01-08T15:00:00.123Z";
    h.resultats = { "select:projects": [{ id: 18, seFaitLeWeekend: true, weekendMemoire: { propose: true, taches: [1], rituels: [30], le } }] };
    vi.spyOn(depsProjetWeekend, "joursTravailles").mockResolvedValue(() => true);
    expect(await eteindre("u1", 18, depsProjetWeekend)).toEqual({ ok: true });
    const lu = q(de("select", "tasks")[0].where);
    expect(lu.sql).toContain(`"tasks"."archived_at" = `);
    expect(lu.sql).toContain(`"tasks"."completed" is not true`);
    expect(lu.params).toEqual(["u1", 1, le]);
    expect(de("update", "recurring_rituals")[0].set).toEqual({ active: true });
    for (const a of h.appels) expect(q(a.where).params).toContain("u1");
  });
  it("le projet de cuisine seulement avec l'option", () => {
    vi.stubEnv("WEEKENDS_USERS", "u1:18"); vi.stubEnv("VIE_PERSO_USERS", "");
    expect(depsProjetWeekend.projetCuisine("u1")).toBeNull();
    vi.stubEnv("VIE_PERSO_USERS", "u1");
    expect(depsProjetWeekend.projetCuisine("u1")).toBe(18);
  });
});

describe("la reprise d'une pause confie ses tâches au week-end", () => {
  it("ligne verrouillée, liste d'abord, puis l'instant du week-end sur les tâches encore rangées", async () => {
    const le = "2027-01-08T15:00:00.123Z";
    h.resultats = { "select:projects": [{ id: 18, seFaitLeWeekend: true, weekendMemoire: { propose: true, taches: [1], rituels: [30], le } }] };
    expect(await depsPause.confierAuWeekend("u1", 18, [1, 2])).toBe(true);
    expect(de("select", "projects")[0].verrou).toBe("update");
    expect(h.appels.filter((a) => a.op === "update").map((a) => a.table)).toEqual(["projects", "tasks"]);
    expect(de("update", "projects")[0].set.weekendMemoire).toMatchObject({ taches: [1, 2], rituels: [30], le });
    expect(de("update", "tasks")[0].set.archivedAt.toISOString()).toBe(le);
    expect(q(de("update", "tasks")[0].where).sql).toContain(`"tasks"."archived_at" is not null`);
    for (const a of h.appels) expect(q(a.where).params).toContain("u1");
  });
  it("les jours déjà pris par un créneau : tous, archivés compris, bornés à elle", async () => {
    h.resultats = { "select:tasks": [{ ritualId: 30, jour: "2027-01-12" }] };
    expect(await depsPause.joursDesRituels("u1", [30])).toEqual([{ ritualId: 30, jour: "2027-01-12" }]);
    const lu = q(h.appels[0].where);
    expect(lu.params).toEqual(["u1", 30]);
    expect(lu.sql).not.toContain("archived_at");
    h.appels = [];
    expect(await depsPause.joursDesRituels("u1", [])).toEqual([]);
    expect(h.appels).toEqual([]);
  });
  it("éteint entre-temps : rien n'est confié", async () => {
    h.resultats = { "select:projects": [{ id: 18, seFaitLeWeekend: false, weekendMemoire: null }] };
    expect(await depsPause.confierAuWeekend("u1", 18, [1])).toBe(false);
    expect(h.appels.filter((a) => a.op === "update")).toEqual([]);
  });
});

describe("un créneau qu'elle arrête ou relance elle-même", () => {
  const memoire = { propose: true, taches: [1, 2, 3], rituels: [30, 31], le: "x" };
  it("arrêté : il sort de la mémoire avec ses séances rangées", async () => {
    h.resultats = { "select:projects": [{ id: 18, memoire }], "select:tasks": [{ id: 2 }] };
    await oublierRituel("u1", 31, { arrete: true });
    expect(de("select", "projects")[0].verrou).toBe("update");
    expect(q(de("select", "projects")[0].where).params).toEqual(["u1", true]);
    expect(q(de("select", "tasks")[0].where).params).toEqual(["u1", 31, 1, 2, 3]);
    expect(de("update", "projects")[0].set).toEqual({ weekendMemoire: { ...memoire, taches: [1, 3], rituels: [30] } });
  });
  it("relancé puis arrêté : ses séances sortent aussi ; seulement relancé, elles reviendront", async () => {
    h.resultats = { "select:projects": [{ id: 18, memoire: { ...memoire, rituels: [30] } }], "select:tasks": [{ id: 2 }] };
    await oublierRituel("u1", 31, { arrete: true });
    expect(de("update", "projects")[0].set.weekendMemoire).toMatchObject({ taches: [1, 3], rituels: [30] });
    h.appels = [];
    h.resultats = { "select:projects": [{ id: 18, memoire }] };
    await majRituel("u1", 31, { active: true });
    expect(de("update", "projects")[0].set.weekendMemoire).toMatchObject({ taches: [1, 2, 3], rituels: [30] });
  });
  it("un créneau étranger à la mémoire : rien n'est écrit", async () => {
    h.resultats = { "select:projects": [{ id: 18, memoire }] };
    await oublierRituel("u1", 99, { arrete: true });
    expect(de("update", "projects")).toEqual([]);
  });
  it("majRituel l'oublie quand `active` change, pas pour une heure ; sans mémoire, rien n'est écrit", async () => {
    await majRituel("u1", 31, { startTime: "10:00" });
    expect(de("select", "projects")).toEqual([]);
    await majRituel("u1", 31, { active: true });
    expect(de("select", "projects")).toHaveLength(1);
    expect(de("update", "projects")).toEqual([]);
    expect(de("update", "recurring_rituals")).toHaveLength(2);
  });
});

describe("les automatismes de semaine", () => {
  it("projetsDuWeekend : borné à elle", async () => {
    h.resultats = { "select:projects": [{ id: 18 }] };
    expect(await projetsDuWeekend("u1")).toEqual(new Set([18]));
    expect(q(h.appels[0].where).params).toEqual(["u1", true]);
  });
  it("quand… alors : ni une règle du projet, ni un événement du projet ne crée de tâche", async () => {
    h.resultats = { "select:projects": [{ id: 18 }] };
    const regle = (id: number, projectId: number | null) => ({ id, projectId, rawCondition: "Quand le devis est signé", conditionSummary: "", schedulingMode: "immediate", createdAt: null, conditionKeywords: ["devis"], tasksToUnlock: [{ title: "Suite" }] });
    store.getMilestoneTriggers.mockResolvedValue([regle(1, 18), regle(2, null)]);
    await verifierRegles("u1", [{ texte: "Devis signé", projectId: 18, tacheId: 4 }], "2027-01-11");
    expect(ia).not.toHaveBeenCalled();
    await verifierRegles("u1", [{ texte: "Devis signé", projectId: null, tacheId: 5 }], "2027-01-11");
    expect(ia).toHaveBeenCalledTimes(1);
    expect(ia.mock.calls[0][0].userMessage).toContain("cas 0");
    expect(ia.mock.calls[0][0].userMessage).not.toContain("cas 1"); // la règle 1 n'est pas lue
  });
  it("quand… alors : le projet demandé explicitement garde ses règles", async () => {
    h.resultats = { "select:projects": [{ id: 18 }] };
    store.getMilestoneTriggers.mockResolvedValue([{ id: 3, projectId: 18, rawCondition: "Quand le contrat est signé", conditionSummary: "", schedulingMode: "immediate", createdAt: null, conditionKeywords: ["contrat"], tasksToUnlock: [{ title: "Suite" }] }]);
    await verifierRegles("u1", [{ texte: "Contrat signé", projectId: 18, tacheId: 6 }], "2027-01-11", 18);
    expect(ia).toHaveBeenCalledTimes(1);
  });
  it("relais : pas de tâche pour une marque personnelle du week-end", async () => {
    h.resultats = { "select:project_links": [{ a: 16, b: 15 }], "select:projects": [{ id: 16, type: "personal", seFaitLeWeekend: true }, { id: 15, type: "business", seFaitLeWeekend: false }] };
    expect(await depsRelais.paires("u1")).toEqual([]);
    h.resultats["select:projects"][0].seFaitLeWeekend = false;
    expect(await depsRelais.paires("u1")).toEqual([{ personnel: 16, entreprise: 15 }]);
  });
  it("leviers d'un plan : un projet du week-end n'est pas placé en semaine", async () => {
    await depsPlacementPlan.plansValides("u1");
    expect(q(h.appels[0].where).sql).toContain(`"projects"."se_fait_le_weekend" = `);
  });
});
