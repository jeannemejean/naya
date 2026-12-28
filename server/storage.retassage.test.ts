// Re-tassage côté stockage : ce qui est ÉCRIT en base. Base simulée (lignes en mémoire, l'id visé
// est lu dans la clause where), aucune connexion.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";

const h = vi.hoisted(() => ({ taches: [] as any[], ecritures: [] as Array<{ id: number; set: any }>, dependances: [] as any[], off: [] as string[], demi: {} as Record<string, string>, note: "vacances" as string | null, posts: [] as any[] }));
vi.mock("./services/google-calendar", () => ({ getCalendarEvents: async () => [], getCalendarBlockedRanges: async () => [] }));
vi.mock("./db", () => {
  const sql = (w: any) => new PgDialect().sqlToQuery(w);
  const lignes = (table: string, where: any): any[] => {
    if (table === "user_preferences") return [{ workDayStart: "10:00", workDayEnd: "18:00", lunchBreakStart: "12:00", lunchBreakEnd: "14:00", lunchBreakEnabled: true, workDays: "mon,tue,wed,thu,fri", bufferMin: 10 }];
    if (table === "task_dependencies") return h.dependances;
    if (table === "day_availability") return [...h.off.map((date) => ({ userId: "u1", date, dayType: "off", notes: h.note })),
      ...Object.entries(h.demi).map(([date, dayType]) => ({ userId: "u1", date, dayType, notes: null }))];
    if (table === "content") return h.posts;
    if (table !== "tasks") return [];
    const q = where ? sql(where) : { sql: "", params: [] };
    if (q.sql.includes('"tasks"."content_id" is not null')) return h.taches.filter((t) => t.contentId != null);
    const depuis = (q.params as any[]).find((p) => typeof p === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p));
    return h.taches.filter((t) => !depuis || (t.scheduledDate && t.scheduledDate >= depuis)).map((t) => ({ ...t }));
  };
  const chaine = (genre: string, table?: any) => {
    const a: any = { genre, table: table ? getTableName(table) : "" };
    const suite: any = {
      from: (t: any) => { a.table = getTableName(t); return suite; },
      set: (v: any) => { a.set = v; return suite; },
      where: (w: any) => { a.where = w; return suite; },
      orderBy: () => suite, limit: () => suite,
      then: (ok: any, ko: any) => Promise.resolve().then(() => {
        if (genre === "select") return lignes(a.table, a.where);
        const id = (sql(a.where).params as any[]).find((p) => typeof p === "number")!;
        h.ecritures.push({ id, set: a.set });
        Object.assign(h.taches.find((t) => t.id === id)!, a.set);
        return [];
      }).then(ok, ko),
    };
    return suite;
  };
  return { db: { select: () => chaine("select"), update: (t: any) => chaine("update", t) }, pool: { query: vi.fn(), on: vi.fn() } };
});

const { storage } = await import("./storage");
const tache = (id: number, x: any) => ({
  id, userId: "u1", title: `T${id}`, completed: false, archivedAt: null, contentId: null, ritualId: null, source: null, taskType: null,
  actionData: null, dueDate: null, createdAt: new Date("2026-12-01T09:00:00Z"), priority: 2, schedulingMode: "flexible",
  estimatedDuration: 60, scheduledDate: "2026-12-15", scheduledTime: null, scheduledEndTime: null, ...x,
});

beforeEach(() => {
  h.taches = []; h.ecritures = []; h.dependances = []; h.off = []; h.demi = {}; h.note = "vacances"; h.posts = [];
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T07:00:00Z") }); // mardi, 8 h à Paris
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("fixOverlappingTasks : écritures", () => {
  it("une tâche de 5 h n'est ni repoussée au loin ni réécrite jour après jour", async () => {
    h.taches = [tache(1, { estimatedDuration: 300 })];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.taches[0].scheduledDate).toBe("2026-12-15");
    expect(h.ecritures).toEqual([]);
  });

  it("une tâche déjà partie en 2082 revient à aujourd'hui, à caser", async () => {
    h.taches = [tache(1, { estimatedDuration: 300, scheduledDate: "2082-01-12" })];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.taches[0]).toMatchObject({ scheduledDate: "2026-12-15", scheduledTime: null });
  });

  it("une tâche courte prévue à plus d'un an (choix de Jeanne) ne bouge pas", async () => {
    h.taches = [tache(1, { scheduledDate: "2028-01-11", scheduledTime: "10:00", scheduledEndTime: "11:00" })];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.ecritures).toEqual([]);
  });

  it("un débordement sur plusieurs jours pleins : une seule écriture, à la place finale", async () => {
    let id = 10;
    for (const j of ["2026-12-15", "2026-12-16", "2026-12-17"]) {
      h.taches.push(tache(id++, { scheduledDate: j, scheduledTime: "10:00", scheduledEndTime: "12:00", estimatedDuration: 120, priority: 1 }));
      h.taches.push(tache(id++, { scheduledDate: j, scheduledTime: "14:00", scheduledEndTime: "18:00", estimatedDuration: 240, priority: 1 }));
    }
    h.taches.push(tache(1, { priority: 4 }));
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.ecritures).toEqual([{ id: 1, set: { scheduledDate: "2026-12-18", scheduledTime: "10:00", scheduledEndTime: "11:00" } }]);
  });

  it("une occurrence de rituel sans heure ne part pas au lendemain, où la sienne existe déjà", async () => {
    vi.setSystemTime(new Date("2026-12-15T16:50:00Z")); // 17 h 50 à Paris : plus de place aujourd'hui
    h.taches = [tache(1, { ritualId: 5, schedulingMode: "fixed" }), tache(2, { ritualId: 5, schedulingMode: "fixed", scheduledDate: "2026-12-16", scheduledTime: "10:00" })];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.taches[0].scheduledDate).toBe("2026-12-15");
  });
});

// Arbitrage de Jeanne du 17 sept. 2026 (server/index.ts) : une tâche reste à son heure toute la
// journée, même dépassée ; le report a lieu une fois, le soir. Le 16 déc. 2026, ouvrir le planning à
// 12 h 27 envoyait « 10:10 » à 14:00, « 10:50 » à 14:40…
describe("fixOverlappingTasks : en pleine journée, ce dont l'heure est passée ne bouge pas", () => {
  const a = (h1: string, duree: number, x: any = {}) => ({ scheduledTime: h1, estimatedDuration: duree, ...x });
  const places = () => Object.fromEntries(h.taches.map((t) => [t.id, `${t.scheduledDate.slice(8)} ${t.scheduledTime}`]));
  beforeEach(() => { vi.setSystemTime(new Date("2026-12-15T11:27:00Z")); }); // 12 h 27 à Paris

  it("tâches passées, sans chevauchement : rien n'est écrit", async () => {
    h.taches = [tache(1, a("10:10", 30)), tache(2, a("10:50", 60)), tache(3, a("14:00", 60)), tache(4, a("15:10", 60))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.ecritures).toEqual([]);
  });

  it("après-midi pleine : les tâches du matin ne partent pas à demain", async () => {
    h.taches = [tache(1, a("10:10", 45, { priority: 5 })), tache(2, a("11:00", 45, { priority: 5 })), tache(3, a("14:00", 240, { priority: 1 }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "15 10:10", 2: "15 11:00", 3: "15 14:00" });
  });

  it("tâche en cours : occupée jusqu'à sa fin ; celle sans heure se place après, sans la pousser", async () => {
    vi.setSystemTime(new Date("2026-12-15T13:20:00Z")); // 14 h 20
    h.taches = [tache(1, a("10:10", 60)), tache(2, a("14:00", 60)), tache(3, {})];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "15 10:10", 2: "15 14:00", 3: "15 15:00" });
  });

  it("tâche créée à l'instant sur une heure déjà passée : elle se place après maintenant", async () => {
    h.taches = [tache(1, a("11:00", 60)), tache(2, a("10:00", 60, { createdAt: new Date("2026-12-15T11:26:00Z") }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "15 11:00", 2: "15 14:00" });
  });

  it("créneau fixe passé, sur une tâche faite : il ne glisse pas plus tard", async () => {
    h.taches = [tache(1, a("10:00", 60, { completed: true })), tache(2, a("10:30", 60, { schedulingMode: "fixed", ritualId: 5 })), tache(3, a("10:30", 30, { schedulingMode: "fixed" }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.ecritures).toEqual([]);
  });

  it("une dépendance ne la déplace pas non plus", async () => {
    h.taches = [tache(1, a("14:00", 60)), tache(2, a("10:00", 60))];
    h.dependances = [{ taskId: 2, dependsOnTaskId: 1 }];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.ecritures).toEqual([]);
  });

  it("un départ demandé hier (minuit passé, horloge UTC) ne re-tasse pas hier", async () => {
    h.taches = [tache(1, a("10:00", 60, { scheduledDate: "2026-12-14" })), tache(2, a("10:30", 60, { scheduledDate: "2026-12-14" }))];
    await storage.fixOverlappingTasks("u1", "2026-12-14");
    expect(h.ecritures).toEqual([]);
  });

  it("premier créneau libre d'aujourd'hui : jamais une heure passée", async () => {
    expect(await storage.findFirstFreeSlot("u1", "2026-12-15", 30)).toEqual({ date: "2026-12-15", time: "14:00" });
    vi.setSystemTime(new Date("2026-12-15T16:50:00Z")); // 17 h 50
    expect(await storage.findFirstFreeSlot("u1", "2026-12-15", 30)).toEqual({ date: "2026-12-16", time: "10:00" });
  });
});

// 16 déc. 2026 : étirer une tâche de 60 à 90 min l'envoyait au lendemain, sans un mot.
describe("fixOverlappingTasks : un geste à la main", () => {
  const a = (h1: string, duree: number, x: any = {}) => ({ scheduledTime: h1, estimatedDuration: duree, ...x });
  it("la tâche étirée garde sa place ; celle qui part est rapportée", async () => {
    vi.setSystemTime(new Date("2026-12-15T12:16:00Z")); // 13 h 16 à Paris
    h.taches = [tache(2, a("14:00", 30)), tache(3, a("14:40", 70)), tache(4, a("16:00", 90)), tache(5, a("17:10", 30))];
    const changes = new Map();
    await storage.fixOverlappingTasks("u1", "2026-12-15", { posee: 4, changes });
    expect(h.taches.find((t) => t.id === 4)).toMatchObject({ scheduledDate: "2026-12-15", scheduledTime: "16:00" });
    expect(Array.from(changes.values())).toEqual([{ id: 5, titre: "T5", jourAvant: "2026-12-15", jour: "2026-12-16", heure: "10:00", fin: "10:30" }]);
  });

  it("une étape de post posée à une heure choisie y reste au re-tassage suivant", async () => {
    h.taches = [tache(1, a("16:00", 30, { contentId: 7, title: "Écrire la légende", actionData: { heureChoisie: "2026-12-15" } }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.taches[0].scheduledTime).toBe("16:00");
    h.taches[0].actionData = null; // sans choix : au plus tôt, comme avant
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.taches[0].scheduledTime).toBe("10:00");
  });
});

describe("vacances : rien n'y reste", () => {
  const VACANCES = ["2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"]; // jeudi → mardi
  const jours = () => Object.fromEntries(h.taches.map((t) => [t.id, t.scheduledDate]));

  it("les tâches passent au retour, avec une heure ; le débordement d'un jour plein saute aussi les vacances", async () => {
    h.off = VACANCES;
    h.taches = [
      tache(1, { scheduledDate: "2026-12-17", scheduledTime: "10:00", scheduledEndTime: "11:00" }),
      tache(2, { scheduledDate: "2026-12-21" }),
      ...[3, 4, 5, 6, 7, 8].map((id) => tache(id, { scheduledDate: "2026-12-16", estimatedDuration: 90 })), // 9 h pour 6 h
    ];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.taches.filter((t) => VACANCES.includes(t.scheduledDate))).toEqual([]);
    expect(Math.min(...h.taches.slice(0, 2).map((t) => Number(t.scheduledDate.slice(-2))))).toBeGreaterThanOrEqual(23);
    expect(h.taches.every((t) => /^\d{2}:\d{2}$/.test(t.scheduledTime))).toBe(true);
    expect(h.taches.filter((t) => t.id > 2).some((t) => t.scheduledDate >= "2026-12-23")).toBe(true);
  });

  it("une échéance pendant les vacances : la tâche se fait avant le départ", async () => {
    h.off = VACANCES;
    h.taches = [
      tache(1, { scheduledDate: "2026-12-18", dueDate: new Date("2026-12-21T17:00:00Z") }),
      tache(2, { scheduledDate: "2026-12-18", dueDate: new Date("2026-12-30T17:00:00Z") }),
    ];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(jours()).toEqual({ 1: "2026-12-16", 2: "2026-12-23" });
  });

  it("vie perso, créneau régulier et « Publier » ne bougent pas", async () => {
    h.off = VACANCES;
    h.posts = [{ id: 9, userId: "u1", scheduledFor: new Date("2026-12-18T17:00:00Z"), title: "P", postFormat: "post", contentType: "post", publishedAt: null, postStatus: "scheduled" }];
    h.taches = [
      tache(1, { scheduledDate: "2026-12-18", source: "vie_perso", scheduledTime: "19:00", scheduledEndTime: "20:00", schedulingMode: "fixed" }),
      tache(2, { scheduledDate: "2026-12-18", ritualId: 4, scheduledTime: "10:00", scheduledEndTime: "11:00", schedulingMode: "fixed" }),
      tache(3, { scheduledDate: "2026-12-18", contentId: 9, title: "Publier — P", scheduledTime: "18:00", scheduledEndTime: "18:15", estimatedDuration: 15 }),
    ];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(jours()).toEqual({ 1: "2026-12-18", 2: "2026-12-18", 3: "2026-12-18" });
  });

  it("une relance prévue ces jours-là ou la place d'un objectif : au retour, pas avant le départ", async () => {
    h.off = VACANCES;
    h.taches = [
      tache(1, { scheduledDate: "2026-12-18", source: "relance_prospect" }),
      tache(2, { scheduledDate: "2026-12-18", actionData: { placeObjectif: "2026-12-18" } }),
    ];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(jours()).toEqual({ 1: "2026-12-23", 2: "2026-12-23" });
  });

  it("un jour off posé à la main n'est pas des vacances : ce qui y est posé y reste", async () => {
    h.off = VACANCES; h.note = null;
    h.taches = [tache(1, { scheduledDate: "2026-12-17", schedulingMode: "fixed", scheduledTime: "15:00", scheduledEndTime: "16:00" }), tache(2, { scheduledDate: "2026-12-18" })];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(jours()).toEqual({ 1: "2026-12-17", 2: "2026-12-18" });
  });

  it("une tâche plus longue que tout créneau : le premier jour travaillé, jamais un jour de vacances", async () => {
    h.off = VACANCES;
    expect((await storage.findFirstFreeSlot("u1", "2026-12-17", 600)).date).toBe("2026-12-23");
  });

  it("premier créneau libre : jamais un jour de vacances, même pour de longues vacances", async () => {
    h.off = Array.from({ length: 40 }, (_, i) => new Date(Date.UTC(2026, 11, 16 + i)).toISOString().slice(0, 10));
    expect(await storage.findFirstFreeSlot("u1", "2026-12-16", 30)).toEqual({ date: "2027-01-25", time: "10:00" });
  });

  it("jours off illisibles : le re-tassage continue sans eux", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(storage as any, "getDayAvailabilityRange").mockRejectedValue(new Error("base"));
    h.taches = [tache(1, { scheduledDate: "2026-12-17" })];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.taches[0]).toMatchObject({ scheduledDate: "2026-12-17", scheduledTime: "10:00" });
  });
});

// 28 déc. 2026 : « cette semaine, je vais travailler le matin ». La demi-journée n'était respectée
// qu'au rééquilibrage de la semaine ; chaque re-tassage suivant remplissait l'après-midi.
describe("demi-journée : l'autre moitié reste libre", () => {
  const places = () => Object.fromEntries(h.taches.map((t) => [t.id, `${t.scheduledDate.slice(8)} ${t.scheduledTime}`]));
  const a = (heure: string | null, duree: number, x: any = {}) => ({ scheduledTime: heure, estimatedDuration: duree, ...x });
  const MATIN = { "2026-12-15": "half-am" };

  it("matin seulement : une tâche de l'après-midi vient dans la matinée libre", async () => {
    h.demi = MATIN;
    h.taches = [tache(1, a("15:00", 60, { scheduledEndTime: "16:00" }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.taches[0]).toMatchObject({ scheduledDate: "2026-12-15", scheduledTime: "10:00", scheduledEndTime: "11:00" });
  });

  it("celles du matin gardent leur heure, celle de l'après-midi prend le trou qui reste", async () => {
    h.demi = MATIN;
    h.taches = [tache(1, a("11:00", 60)), tache(2, a("14:00", 45)), tache(3, a(null, 60))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "15 11:00", 2: "15 10:00", 3: "16 10:00" });
  });

  it("matinée pleine : la suite passe au jour suivant, jamais à l'après-midi", async () => {
    h.demi = MATIN;
    h.taches = [tache(1, a("10:00", 120, { priority: 1 })), tache(2, a("14:00", 60, { priority: 4 })), tache(3, a(null, 60, { priority: 4 }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "15 10:00", 2: "16 10:00", 3: "16 14:00" });
  });

  it("semaine de matinées : une tâche de 4 h attend la première journée complète", async () => {
    h.demi = { "2026-12-15": "half-am", "2026-12-16": "half-am", "2026-12-17": "half-am" };
    h.taches = [tache(1, a("14:00", 240))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "18 14:00" });
  });

  it("après-midi seulement : ce qui était le matin passe après le déjeuner", async () => {
    h.demi = { "2026-12-15": "half-pm" };
    h.taches = [tache(1, a("10:00", 60)), tache(2, a("15:00", 60))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "15 16:10", 2: "15 15:00" });
  });

  it("les créneaux réguliers de la moitié fermée viennent dans l'autre, dans leur ordre", async () => {
    h.demi = MATIN;
    const fixe = { schedulingMode: "fixed" };
    h.taches = [tache(1, a("14:00", 60, { ...fixe, ritualId: 4 })), tache(2, a("15:00", 45, { ...fixe, ritualId: 5 })), tache(3, a("19:00", 30, { ...fixe, ritualId: 6 }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "15 10:15", 2: "15 11:15", 3: "15 19:00" });
  });

  it("sans place dans la matinée, un créneau régulier reste à son heure : jamais reporté", async () => {
    h.demi = MATIN;
    h.taches = [tache(1, a("14:00", 150, { schedulingMode: "fixed", ritualId: 4 }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.ecritures).toEqual([]);
  });

  it("une heure fixe choisie par elle, la vie perso et « Publier » ne bougent pas", async () => {
    h.demi = MATIN;
    h.posts = [{ id: 9, userId: "u1", scheduledFor: new Date("2026-12-15T17:00:00Z"), title: "P", postFormat: "post", contentType: "post", publishedAt: null, postStatus: "scheduled" }];
    h.taches = [
      tache(1, a("15:00", 60, { schedulingMode: "fixed" })),
      tache(2, a("16:00", 60, { schedulingMode: "fixed", source: "vie_perso" })),
      tache(3, a("18:00", 15, { contentId: 9, title: "Publier — P", scheduledEndTime: "18:15" })),
    ];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.ecritures).toEqual([]);
  });

  it("une échéance ce jour-là, matinée pleine : la tâche garde une heure, jamais sans place", async () => {
    h.demi = MATIN;
    h.posts = [{ id: 9, userId: "u1", scheduledFor: new Date("2026-12-16T09:00:00Z"), title: "P", postFormat: "carousel", contentType: "carousel", publishedAt: null, postStatus: "pending" }];
    h.taches = [tache(1, a("10:00", 100, { contentId: 9, title: "Rédiger — P" })), tache(2, a("14:00", 60, { contentId: 9, title: "Visuel — P" }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "15 10:00", 2: "15 14:00" });
  });

  it("une tâche qui en attend une autre passe au lendemain, pas à l'après-midi", async () => {
    h.demi = MATIN;
    h.dependances = [{ taskId: 2, dependsOnTaskId: 1 }];
    h.taches = [tache(1, a("10:00", 100)), tache(2, a("10:00", 60, { scheduledDate: "2026-12-15" }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(places()).toEqual({ 1: "15 10:00", 2: "16 10:00" });
  });

  it("un geste à la main dans la moitié fermée : elle vient dans la moitié ouverte", async () => {
    h.demi = MATIN;
    h.taches = [tache(1, a("15:00", 45, { actionData: { heureChoisie: "2026-12-15" } }))];
    await storage.fixOverlappingTasks("u1", "2026-12-15", { posee: 1, changes: new Map() });
    expect(places()).toEqual({ 1: "15 11:15" });
  });

  it("premier créneau libre : dans la moitié ouverte, sinon le jour suivant", async () => {
    h.demi = MATIN;
    h.taches = [tache(1, a("10:00", 90))];
    expect(await storage.findFirstFreeSlot("u1", "2026-12-15", 30)).toEqual({ date: "2026-12-15", time: "11:30" });
    expect(await storage.findFirstFreeSlot("u1", "2026-12-15", 60)).toEqual({ date: "2026-12-16", time: "10:00" });
    h.demi = { "2026-12-15": "half-pm" };
    expect(await storage.findFirstFreeSlot("u1", "2026-12-15", 60)).toEqual({ date: "2026-12-15", time: "14:00" });
  });

  // Relecture du 28 déc. 2026 : ramenées à aujourd'hui à chaque passage, les tâches en retard
  // prenaient la date du jour, passaient devant celles de demain, et échangeaient leurs jours sans fin.
  it("des tâches en retard et des matinées pleines : chacune trouve sa place et n'en bouge plus", async () => {
    h.demi = { "2026-12-15": "half-am", "2026-12-16": "half-am" };
    h.taches = [1, 2, 3, 4, 5, 6].map((id) => tache(id, a(null, 60, { dueDate: new Date("2026-12-14T17:00:00Z") })));
    for (let i = 0; i < 3; i++) await storage.fixOverlappingTasks("u1", "2026-12-15");
    const avant = places();
    h.ecritures = [];
    const changes = new Map();
    for (let i = 0; i < 3; i++) expect(await storage.fixOverlappingTasks("u1", "2026-12-15", { changes })).toBe(0);
    expect(places()).toEqual(avant);
    expect(h.ecritures).toEqual([]);
    expect([...changes.values()]).toEqual([]);
  });

  it("une tâche en retard partie loin revient dès qu'une matinée a de la place, et le geste dit d'où elle vient", async () => {
    h.demi = MATIN;
    h.taches = [tache(1, a("10:00", 60, { scheduledDate: "2026-12-18", scheduledEndTime: "11:00", dueDate: new Date("2026-12-14T17:00:00Z") }))];
    const changes = new Map();
    await storage.fixOverlappingTasks("u1", "2026-12-15", { changes });
    expect(places()).toEqual({ 1: "15 10:00" });
    expect(changes.get(1)).toMatchObject({ jourAvant: "2026-12-18", jour: "2026-12-15", heure: "10:00" });
  });

  it("un second passage ne change plus rien", async () => {
    h.demi = MATIN;
    h.taches = [tache(1, a("11:00", 60)), tache(2, a("14:00", 45)), tache(3, a(null, 60)), tache(4, a("16:00", 90))];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    h.ecritures = [];
    await storage.fixOverlappingTasks("u1", "2026-12-15");
    expect(h.ecritures).toEqual([]);
  });
});
