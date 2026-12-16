// Re-tassage côté stockage : ce qui est ÉCRIT en base. Base simulée (lignes en mémoire, l'id visé
// est lu dans la clause where), aucune connexion.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { getTableName } from "drizzle-orm";

const h = vi.hoisted(() => ({ taches: [] as any[], ecritures: [] as Array<{ id: number; set: any }> }));
vi.mock("./services/google-calendar", () => ({ getCalendarEvents: async () => [], getCalendarBlockedRanges: async () => [] }));
vi.mock("./db", () => {
  const sql = (w: any) => new PgDialect().sqlToQuery(w);
  const lignes = (table: string, where: any): any[] => {
    if (table === "user_preferences") return [{ workDayStart: "10:00", workDayEnd: "18:00", lunchBreakStart: "12:00", lunchBreakEnd: "14:00", lunchBreakEnabled: true, workDays: "mon,tue,wed,thu,fri", bufferMin: 10 }];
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
  h.taches = []; h.ecritures = [];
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
