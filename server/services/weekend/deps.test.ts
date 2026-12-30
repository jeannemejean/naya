// Le week-end côté base : aucune base réelle, les requêtes sont rendues en SQL par le dialecte
// Postgres de drizzle (même procédé que storage.suites.test.ts).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ appels: [] as any[], resultats: {} as Record<string, any[]>, vacances: [] as string[] }));
const store = vi.hoisted(() => ({
  createTask: vi.fn(), clearTaskReferences: vi.fn(), completeTask: vi.fn(), toggleTaskCompletion: vi.fn(), getPostsEntre: vi.fn(async () => [] as any[]),
}));

vi.mock("../../db", () => {
  const nom = (t: any) => t?.[Symbol.for("drizzle:Name")] ?? "?";
  const chaine = (op: string, table?: any) => {
    const a: any = { op, table: nom(table) };
    h.appels.push(a);
    const c: any = {
      from: (t: any) => { a.table = nom(t); return c; }, set: (v: any) => { a.set = v; return c; }, where: (w: any) => { a.where = w; return c; },
      values: (v: any) => { a.values = v; return c; }, onConflictDoNothing: () => { a.sansDoublon = true; return c; },
      returning: () => c, orderBy: () => c, limit: (n: number) => { a.limite = n; return c; },
      then: (ok: any, ko: any) => Promise.resolve(h.resultats[`${op}:${a.table}`] ?? []).then(ok, ko),
    };
    return c;
  };
  const ex = { select: () => chaine("select"), update: (t: any) => chaine("update", t), insert: (t: any) => chaine("insert", t), delete: (t: any) => chaine("delete", t) };
  return { db: { ...ex, transaction: async (fn: any) => fn(ex) }, pool: { query: vi.fn(), on: vi.fn() } };
});
vi.mock("../../storage", () => ({ storage: store }));
const ia = vi.hoisted(() => ({ bloquee: false, contexte: vi.fn(async () => "") }));
const structure = vi.hoisted(() => vi.fn(async (_o: any) => ({ valeur: {}, coutEur: 0 })));
vi.mock("../ai/structure", () => ({ genererStructure: structure }));
vi.mock("../usage", () => ({ isAiBlocked: async () => ia.bloquee }));
vi.mock("../naya-context", () => ({ buildNayaContext: ia.contexte }));
vi.mock("../google-calendar", () => ({ getCalendarEvents: async () => [] }));
vi.mock("../vacances/jours", () => ({ enVacances: async (_u: string, jour: string) => h.vacances.includes(jour) }));

const { attendSaMain, depsWeekend } = await import("./deps");
const { depsEcrire } = await import("./ecrire-deps");
const q = (w: any) => new PgDialect().sqlToQuery(w);
const de = (op: string, table: string) => h.appels.filter((a) => a.op === op && a.table === table);
const VEN = "2027-01-08", SAM = "2027-01-09", DIM = "2027-01-10";
beforeEach(() => { h.appels = []; h.resultats = {}; h.vacances = []; vi.clearAllMocks(); });

describe("ecrire", () => {
  it("un seul UPDATE conditionnel, qui fusionne le détail et retire les clés vides", async () => {
    h.resultats = { "update:weekends": [{ id: 1 }] };
    expect(await depsWeekend.ecrire("u1", SAM, ["ouvert"], { statut: "decide", samedi: "x", detail: { quoi: "vélo", qui: undefined, recette: undefined } })).toBe(true);
    expect(h.appels).toHaveLength(1);
    const [maj] = de("update", "weekends");
    expect(maj.set).toMatchObject({ statut: "decide" });
    expect(maj.set).not.toHaveProperty("samedi");
    const detail = q(maj.set.detail);
    expect(detail.sql).toBe(`("weekends"."detail" - array[$1, $2]::text[]) || $3::jsonb`);
    expect(detail.params).toEqual(["qui", "recette", JSON.stringify({ quoi: "vélo" })]);
    const ou = q(maj.where);
    expect(ou.sql).toContain(`"weekends"."statut" in (`);
    expect(ou.params).toEqual(["u1", SAM, "ouvert"]);
  });
  it("conditions en plus : la réponse attendue et la décision lue", async () => {
    await depsWeekend.ecrire("u1", SAM, ["decide"], { reponse: "fait" }, { reponse: null, decision: "d1" });
    await depsWeekend.ecrire("u1", SAM, ["decide"], { raison: "pas_envie" }, { reponse: "pas_fait", decision: undefined });
    const [premiere, suite] = de("update", "weekends").map((a) => q(a.where));
    expect(premiere.sql).toContain(`"weekends"."reponse" is null`);
    expect(premiere.sql).toContain(`"weekends"."detail" ->> 'decision' = `);
    expect(premiere.params).toEqual(["u1", SAM, "decide", "d1"]);
    expect(suite.params).toEqual(["u1", SAM, "decide", "pas_fait"]);
  });
  it("aucune ligne changée : faux ; sans détail, il n'est pas touché", async () => {
    expect(await depsWeekend.ecrire("u1", SAM, ["decide"], { reponse: "fait" })).toBe(false);
    expect(de("update", "weekends")[0].set).not.toHaveProperty("detail");
  });
});

describe("les tâches", () => {
  it("créées avec l'origine du week-end et le projet donné, puis relues", async () => {
    await depsWeekend.creerTaches("u1", SAM, "d1", [{ cle: "principal", titre: "Gyoza", description: "", jour: SAM, heure: "11:00", duree: 105 }], 18);
    expect(store.createTask).toHaveBeenCalledWith(expect.objectContaining({
      source: "vie_perso", projectId: 18, schedulingMode: "fixed", scheduledDate: SAM, scheduledTime: "11:00", scheduledEndTime: "12:45",
      actionData: { vieperso: { origine: { weekend: SAM, decision: "d1" }, cle: "principal" } },
    }));
    h.resultats = { "select:tasks": [{ id: 4, scheduledDate: null, scheduledTime: null, estimatedDuration: 105, completed: false, archivedAt: new Date(), actionData: { vieperso: { cle: "principal" } } }] };
    expect(await depsWeekend.taches("u1", SAM, "d1")).toEqual([{ id: 4, cle: "principal", jour: "", heure: "", duree: 105, completed: false, archivee: true }]);
    expect(q(de("select", "tasks")[0].where).params).toEqual(["u1", "vie_perso", JSON.stringify({ weekend: SAM, decision: "d1" })]);
  });
  it("retirées : les non faites, de ces clés seulement", async () => {
    h.resultats = { "select:tasks": [{ id: 4 }] };
    expect(await depsWeekend.retirerTaches("u1", SAM, "d1", ["courses"])).toBe(1);
    const { sql, params } = q(de("select", "tasks")[0].where);
    expect(sql).toContain(`->> 'cle' in (`);
    expect(params).toEqual(["u1", "vie_perso", false, JSON.stringify({ weekend: SAM, decision: "d1" }), "courses"]);
    expect(store.clearTaskReferences).toHaveBeenCalled();
  });
  it("cocher : un seul UPDATE, sur sa tâche, et seulement si elle est encore dans l'autre état", async () => {
    for (const fait of [true, false]) {
      h.appels = [];
      h.resultats = { "select:tasks": [{ id: 4, completed: !fait, scheduledDate: SAM, scheduledTime: "11:00", estimatedDuration: 105, actionData: null }] };
      await depsWeekend.cocher("u1", 4, fait);
      const [maj] = de("update", "tasks");
      expect(maj.set.completed).toBe(fait);
      const { sql, params } = q(maj.where);
      expect(sql).toBe(`("tasks"."id" = $1 and "tasks"."user_id" = $2 and "tasks"."completed" = $3)`);
      expect(params).toEqual([4, "u1", !fait]);
    }
    expect(store.toggleTaskCompletion).not.toHaveBeenCalled(); // elle relit, puis inverse ce qu'elle trouve
  });
  it("cocher : déjà fait, ou tâche introuvable chez elle, rien n'est écrit", async () => {
    await depsWeekend.cocher("u1", 4, true);
    h.resultats = { "select:tasks": [{ id: 4, completed: true }] };
    await depsWeekend.cocher("u1", 4, true);
    expect(de("update", "tasks")).toEqual([]);
  });
  it("cocher en avance retient la place prévue ; décocher la rend", async () => {
    const t = { id: 4, scheduledDate: "2999-01-05", scheduledTime: "11:00", scheduledEndTime: "12:45", estimatedDuration: 105, actionData: { vieperso: { cle: "principal" } } };
    h.resultats = { "select:tasks": [{ ...t, completed: false }] };
    await depsWeekend.cocher("u1", 4, true);
    const { actionData } = de("update", "tasks")[0].set;
    expect(actionData).toMatchObject({ vieperso: { cle: "principal" }, avantCoche: { jour: "2999-01-05", heure: "11:00", fin: "12:45" } });
    h.resultats = { "select:tasks": [{ ...t, completed: true, scheduledDate: actionData.avantCoche.faite, actionData }] };
    await depsWeekend.cocher("u1", 4, false);
    expect(de("update", "tasks")[1].set).toMatchObject({ scheduledDate: "2999-01-05", scheduledTime: "11:00", actionData: { vieperso: { cle: "principal" } } });
  });
});

describe("les courses", () => {
  it("un article coché ou décoché en une seule requête, sur un week-end décidé", async () => {
    h.resultats = { "update:weekends": [{ id: 1 }] };
    expect(await depsWeekend.basculerCourse("u1", SAM, 2, true)).toBe(true);
    await depsWeekend.basculerCourse("u1", SAM, 2, false);
    expect(h.appels.map((a) => a.op)).toEqual(["update", "update"]);
    const [coche, decoche] = de("update", "weekends").map((a) => q(a.set.detail));
    const sans = (n: number) => `coalesce((select jsonb_agg(e order by e) from jsonb_array_elements(coalesce("weekends"."detail" -> 'coches', '[]'::jsonb)) e where e <> to_jsonb($${n}::int)), '[]'::jsonb)`;
    expect(coche).toMatchObject({ sql: `jsonb_set("weekends"."detail", '{coches}', ${sans(1)} || to_jsonb($2::int))`, params: [2, 2] });
    expect(decoche).toMatchObject({ sql: `jsonb_set("weekends"."detail", '{coches}', ${sans(1)})`, params: [2] });
    expect(q(de("update", "weekends")[0].where).params).toEqual(["u1", SAM, "decide"]);
    h.resultats = {};
    expect(await depsWeekend.basculerCourse("u1", SAM, 2, true)).toBe(false);
  });
  it("celles du plan de repas : ouvertes, entre ces jours, la première", async () => {
    h.resultats = { "select:tasks": [{ jour: SAM, heure: "09:30" }] };
    expect(await depsWeekend.coursesDeRepas("u1", VEN, SAM)).toEqual({ jour: SAM, heure: "09:30" });
    const [lu] = de("select", "tasks");
    const { sql, params } = q(lu.where);
    expect(lu.limite).toBe(1);
    expect(sql).toContain(`"tasks"."action_data" -> 'vieperso' -> 'origine' ->> 'plan' is not null`);
    expect(sql).toContain(`"tasks"."action_data" -> 'vieperso' ->> 'cle' = 'courses'`);
    expect(sql).toContain(`"tasks"."archived_at" is null`);
    expect(params).toEqual(["u1", "vie_perso", false, VEN, SAM]);
    for (const lignes of [[], [{ jour: SAM, heure: null }]]) {
      h.resultats = { "select:tasks": lignes };
      expect(await depsWeekend.coursesDeRepas("u1", VEN, SAM)).toBeNull();
    }
  });
});

describe("les jours", () => {
  it("un jour de vacances n'est pas libre, et il est entièrement pris", async () => {
    h.vacances = [VEN, DIM];
    expect(await depsWeekend.joursLibres("u1", SAM)).toEqual([SAM]);
    const occ = await depsWeekend.occupes("u1", VEN, SAM);
    expect(occ.get(VEN)).toEqual([{ start: 0, end: 1440 }]);
    expect(occ.get(SAM)).toBeUndefined();
  });
  it("les week-ends passés : décidés seulement, filtrés par la base avant la borne", async () => {
    await depsWeekend.passes("u1", SAM, 8);
    const [lu] = de("select", "weekends");
    expect(lu.limite).toBe(8);
    const ou = q(lu.where);
    expect(ou.sql).toContain(`"weekends"."samedi" < `);
    // Ouvert sans rien décider, « pas maintenant », « pas cette fois » : rien à en apprendre.
    expect(ou.sql).toContain(`"weekends"."statut" = `);
    expect(ou.params).toEqual(["u1", SAM, "decide"]);
  });
});

describe("posts qui attendent sa main", () => {
  const post = (o: object = {}) => ({ contentStatus: "ready", autoPost: false, postStatus: "pending", publishedAt: null, projectId: 1, platform: "linkedin", ...o });
  it("validé sans envoi automatique, article, ou brouillon Metricool", () => {
    expect(attendSaMain(post(), new Set())).toBe(true);
    expect(attendSaMain(post({ autoPost: true, finirSurTelephone: true }), new Set([1]))).toBe(true);
    expect(attendSaMain(post({ postFormat: "article" }), new Set([1]))).toBe(true);
    expect(attendSaMain(post({ envoiMetricool: { aLaMain: true } }), new Set([1]))).toBe(true);
    expect(attendSaMain(post({ metricoolRef: "9:x", envoiMetricool: { brouillon: true } }), new Set([1]))).toBe(true);
  });
  it("ni un post qui part seul, ni un post publié, non validé ou écrit dans Metricool", () => {
    expect(attendSaMain(post({ autoPost: true }), new Set())).toBe(false);
    expect(attendSaMain(post({ metricoolRef: "9:x", envoiMetricool: {} }), new Set([1]))).toBe(false);
    expect(attendSaMain(post({ publishedAt: new Date() }), new Set())).toBe(false);
    expect(attendSaMain(post({ contentStatus: "draft" }), new Set())).toBe(false);
    expect(attendSaMain(post({ origine: "metricool" }), new Set([1]))).toBe(false);
  });
  it("du samedi 0 h au dimanche minuit, heure de Paris", async () => {
    store.getPostsEntre.mockResolvedValue([post({ scheduledFor: new Date("2027-01-09T09:30:00Z") }), post({ autoPost: true, scheduledFor: new Date("2027-01-10T09:30:00Z") })]);
    expect(await depsWeekend.aPublierALaMain("u1", SAM)).toEqual([{ jour: SAM, heure: "10:30" }]);
    expect(store.getPostsEntre).toHaveBeenCalledWith("u1", new Date("2027-01-08T23:00:00Z"), new Date("2027-01-10T23:00:00Z"));
  });
});

describe("generer", () => {
  it("l'attente et les reprises arrivent jusqu'à l'appel", async () => {
    await depsEcrire.generer({ schema: {} as any, system: "", prompt: "", maxTokens: 10, rapide: true, userId: "u1", etape: "e", delaiMs: 35_000, reprises: 0 });
    expect(structure).toHaveBeenCalledWith(expect.objectContaining({ delaiMs: 35_000, reprises: 0 }));
  });
});

describe("reserverAppel", () => {
  it("compte l'appel en une seule requête, seulement sous huit", async () => {
    h.resultats = { "update:weekends": [{ id: 1 }] };
    expect(await depsEcrire.reserverAppel("u1", SAM)).toBe(true);
    const [maj] = de("update", "weekends");
    expect(q(maj.set.appelsIa).sql).toBe(`"weekends"."appels_ia" + 1`);
    expect(q(maj.where).sql).toContain(`"weekends"."appels_ia" < `);
    expect(q(maj.where).params).toEqual(["u1", SAM, 8]);
    h.resultats = {};
    expect(await depsEcrire.reserverAppel("u1", SAM)).toBe(false);
  });
  it("IA bloquée : faux, rien n'est compté", async () => {
    ia.bloquee = true;
    try { expect(await depsEcrire.reserverAppel("u1", SAM)).toBe(false); } finally { ia.bloquee = false; }
    expect(h.appels).toEqual([]);
  });
});
