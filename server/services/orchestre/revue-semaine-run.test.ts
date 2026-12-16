// La revue du dimanche soir : une seule par semaine, tous serveurs et redémarrages confondus,
// et retentée si elle échoue.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({ lignes: new Map<string, { debut: number; succes?: number; erreur?: number }>() }));
const storage = {
  getActiveUserIds: vi.fn(async () => ["u1"]),
  getUserPreferences: vi.fn(async () => ({ workDays: "mon,tue,wed,thu,fri" })),
  getTasksInRange: vi.fn(async () => [] as any[]),
  fixOverlappingTasks: vi.fn(async () => 0),
};
vi.mock("../../storage", () => ({ storage }));
vi.mock("../../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("../fil/interrupteur", () => ({ filActifPour: () => true }));
vi.mock("./jalons-ao", () => ({ synchroniserJalonsAO: vi.fn(async () => {}) }));
vi.mock("./jalons-ao-deps", () => ({ depsJalonsAO: {} }));
vi.mock("../passage-unique", async (original) => {
  const vrai = await original<typeof import("../passage-unique")>();
  const deps: import("../passage-unique").DepsPassage = {
    async reserver(nom, moment, maintenant, bail) {
      const e = h.lignes.get(nom);
      if (e) {
        if (moment && e.succes && e.succes >= moment.getTime()) return "deja_fait";
        if (!(e.debut < maintenant.getTime() - bail || (e.succes ?? 0) >= e.debut || (e.erreur ?? 0) >= e.debut)) return "en_cours";
      }
      h.lignes.set(nom, { ...e, debut: maintenant.getTime() });
      return null;
    },
    async reussir(nom, t) { h.lignes.get(nom)!.succes = t.getTime(); },
    async echouer(nom, t) { h.lignes.get(nom)!.erreur = t.getTime(); },
  };
  return { ...vrai, passageUnique: (n: any, m: any, f: any) => vrai.passageUnique(n, m, f, { deps }) };
});

const serveur = async () => { vi.resetModules(); return import("./revue-semaine-run"); };

beforeEach(() => {
  h.lignes.clear(); vi.clearAllMocks();
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); });

describe("scheduleRevueSemaine", () => {
  it("deux serveurs, puis un redémarrage le même soir : une seule revue", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-13T19:05:00Z") }); // dimanche, 20 h 05 à Paris
    const [a, b] = [await serveur(), await serveur()];
    a.scheduleRevueSemaine(); b.scheduleRevueSemaine();
    await vi.advanceTimersByTimeAsync(60 * 60_000);
    (await serveur()).scheduleRevueSemaine();
    await vi.advanceTimersByTimeAsync(30 * 60_000);
    expect(storage.fixOverlappingTasks).toHaveBeenCalledTimes(1);
  });

  it("en échec : retentée au tour suivant, pas la semaine d'après", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-13T19:05:00Z") });
    storage.getTasksInRange.mockRejectedValueOnce(new Error("base coupée"));
    (await serveur()).scheduleRevueSemaine();
    await vi.advanceTimersByTimeAsync(31 * 60_000);
    expect(storage.getTasksInRange).toHaveBeenCalledTimes(2);
  });

  it("la semaine suivante : une nouvelle revue", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-13T19:05:00Z") });
    (await serveur()).scheduleRevueSemaine();
    await vi.advanceTimersByTimeAsync(7 * 86_400_000);
    expect(storage.fixOverlappingTasks).toHaveBeenCalledTimes(2);
  });
});
