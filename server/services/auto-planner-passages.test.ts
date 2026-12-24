// Un seul passage par utilisatrice et par moment, tous serveurs confondus ; le jour du passage ;
// le rattrapage après un redémarrage. La « base » des réservations est partagée par deux instances
// du module, comme l'ancien et le nouveau serveur pendant un déploiement.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({
  lignes: new Map<string, { debut: number; succes?: number; erreur?: number }>(),
  reprendre: vi.fn(), etats: [] as any[], vacances: [] as string[],
}));
const storageMock = {
  joursVacances: vi.fn(async (_u: string, _d: string) => new Set<string>(h.vacances)),
  getDayAvailability: vi.fn(async (_u: string, date: string) => (h.vacances.includes(date) ? { date, dayType: "off", notes: "vacances" } : undefined)),
  getActiveUserIds: vi.fn(async () => ["u1"]),
  getUserPreferences: vi.fn(async () => ({ planningStatus: "active", workDays: "mon,tue,wed,thu,fri" })),
};
vi.mock("../storage", () => ({ storage: storageMock }));
vi.mock("../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("./reprise", () => ({ reprendreTaches: h.reprendre }));
vi.mock("./reprise/deps", () => ({ depsReprise: async () => ({}) }));
vi.mock("./fil/etat-taches-fond", () => ({ suivrePassage: (_n: string, f: () => unknown) => f(), lireEtatsTachesFond: async () => h.etats }));
vi.mock("./passage-unique", async (original) => {
  const vrai = await original<typeof import("./passage-unique")>();
  const deps: import("./passage-unique").DepsPassage = {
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
  return { ...vrai, passageUnique: (n: any, m: any, f: any) => vrai.passageUnique(n, m, f, { deps }), ouvrirPassage: (n: any, m: any) => vrai.ouvrirPassage(n, m, { deps }) };
});

const BILAN = { replacees: 0, modifiees: 0, archivees: 0, creees: 0, postsReprogrammes: 0, postsRetires: 0 };
const serveur = async () => { vi.resetModules(); return import("./auto-planner"); };

// Chaque « serveur » recharge le planificateur entier : plusieurs secondes sur une machine chargée.
vi.setConfig({ testTimeout: 60_000 });

beforeEach(() => {
  h.lignes.clear(); h.etats = []; h.vacances = [];
  h.reprendre.mockReset().mockResolvedValue(BILAN);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("reprise de minuit", () => {
  it("deux serveurs pendant un déploiement : une seule reprise (14 déc. 2026)", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T23:00:00Z") }); // minuit le 15 à Paris
    const [a, b] = [await serveur(), await serveur()];
    let finir!: (b: unknown) => void;
    h.reprendre.mockImplementation(() => new Promise((r) => { finir = r; }));
    const premier = a.runEndOfDayRollover();
    await vi.advanceTimersByTimeAsync(13_000);
    expect(await b.runEndOfDayRollover()).toBe(1); // à revoir une fois le bail écoulé
    finir(BILAN);
    expect(await premier).toBe(0);
    expect(h.reprendre).toHaveBeenCalledTimes(1);
  });

  it("redémarrages dans la journée : la reprise de la nuit déjà faite n'est pas refaite", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T23:00:00Z") });
    await (await serveur()).runEndOfDayRollover();
    vi.setSystemTime(new Date("2026-12-15T09:44:00Z"));
    (await serveur()).scheduleEndOfDayRollover();
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.reprendre).toHaveBeenCalledTimes(1);
  });

  it("rien ne bouge le soir : la journée est reprise à minuit, pas avant (21 déc. 2026)", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-13T23:00:00Z") }); // minuit le 14 : déjà repris
    await (await serveur()).runEndOfDayRollover();
    vi.setSystemTime(new Date("2026-12-14T17:30:00Z")); // 18 h 30 à Paris : séance du soir
    (await serveur()).scheduleEndOfDayRollover();
    await vi.advanceTimersByTimeAsync((5 * 60 + 29) * 60_000); // 23 h 59
    expect(h.reprendre).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * 60_000); // minuit passé
    expect(h.reprendre).toHaveBeenCalledTimes(2);
    // Le jour qui commence : tout ce qui précède, la journée finie comprise, est en retard.
    expect(h.reprendre.mock.calls[1][1]).toMatchObject({ aujourdhui: "2026-12-15", cible: "2026-12-15", inclureAujourdhui: false });
  });

  it("l'été aussi, à minuit à Paris (22 h UTC)", async () => {
    vi.useFakeTimers({ now: new Date("2026-07-13T22:00:00Z") }); // minuit le 14 juillet : déjà repris
    await (await serveur()).runEndOfDayRollover();
    vi.setSystemTime(new Date("2026-07-14T21:30:00Z")); // 23 h 30 à Paris
    (await serveur()).scheduleEndOfDayRollover();
    await vi.advanceTimersByTimeAsync(29 * 60_000);
    expect(h.reprendre).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(h.reprendre).toHaveBeenCalledTimes(2);
    expect(h.reprendre.mock.calls[1][1]).toMatchObject({ aujourdhui: "2026-07-15", cible: "2026-07-15", inclureAujourdhui: false });
  });

  it("le vendredi à minuit, la journée part au lundi", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-18T23:00:00Z") }); // minuit, du vendredi 18 au samedi 19
    await (await serveur()).runEndOfDayRollover();
    expect(h.reprendre.mock.calls[0][1]).toMatchObject({ aujourdhui: "2026-12-19", cible: "2026-12-21", inclureAujourdhui: false });
  });

  it("pendant les vacances, la journée part au retour, pas au lendemain", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T23:00:00Z") }); // minuit, du mardi 15 au mercredi 16
    h.vacances = ["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"];
    await (await serveur()).runEndOfDayRollover();
    expect(h.reprendre.mock.calls[0][1]).toMatchObject({ aujourdhui: "2026-12-16", cible: "2026-12-22" });
  });

  it("serveur arrêté à minuit, relancé à 15 h : rattrapée, et rien n'est replacé avant l'heure qu'il est", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T14:00:00Z") }); // 15 h à Paris
    (await serveur()).scheduleEndOfDayRollover();
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.reprendre).toHaveBeenCalledTimes(1);
    expect(h.reprendre.mock.calls[0][1]).toMatchObject({ aujourdhui: "2026-12-15", cible: "2026-12-15", inclureAujourdhui: false, maintenantMin: 15 * 60 });
  });

  it("une reprise en échec est retentée dans la nuit", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T23:30:00Z") });
    h.reprendre.mockRejectedValueOnce(new Error("base coupée"));
    (await serveur()).scheduleEndOfDayRollover();
    await vi.advanceTimersByTimeAsync(17 * 60_000);
    expect(h.reprendre).toHaveBeenCalledTimes(2);
  });

  it("une reprise du matin et une autre lancée à la main ne tournent jamais ensemble", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T09:00:00Z") });
    const s = await serveur();
    h.reprendre.mockImplementation(() => new Promise(() => {}));
    void s.rolloverStaleTasks("u1", "2026-12-14");
    await vi.advanceTimersByTimeAsync(10);
    expect(await s.rolloverStaleTasks("u1", "2026-12-14")).toEqual({ moved: 0 });
    expect(h.reprendre).toHaveBeenCalledTimes(1);
  });
});

describe("passage du matin", () => {
  const reserves = () => [...h.lignes.keys()].filter((k) => k.startsWith("matin:"));
  it("serveur redémarré à 6 h 10 alors que le passage n'a pas abouti : rattrapé", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T06:30:00Z") });
    h.lignes.set("matin:u1", { debut: Date.parse("2026-12-15T06:00:00Z") }); // tué pendant le passage
    h.etats = [{ nom: "matin:u1" }];
    storageMock.getUserPreferences.mockRejectedValueOnce(new Error("stop ici")); // le contenu du passage est testé ailleurs
    (await serveur()).scheduleAutoPlanner();
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.lignes.get("matin:u1")!.debut).toBeGreaterThan(Date.parse("2026-12-15T06:29:00Z"));
  });

  it("en vacances : le matin est passé sans rien préparer, et ne se rattrape pas ; le retour prépare", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T06:00:00Z") });
    h.vacances = ["2026-12-15"];
    storageMock.getUserPreferences.mockClear();
    const s = await serveur();
    expect(await s.runDailyAutoPlanner(undefined, new Date())).toMatchObject({ skipped: 1, errors: 0 });
    expect(storageMock.getUserPreferences).not.toHaveBeenCalled();
    expect(h.lignes.get("matin:u1")!.succes).toBeTruthy();
    vi.setSystemTime(new Date("2026-12-16T06:00:00Z"));
    storageMock.getUserPreferences.mockRejectedValueOnce(new Error("stop ici")); // le contenu du passage est testé ailleurs
    await s.runDailyAutoPlanner(undefined, new Date());
    expect(storageMock.getUserPreferences).toHaveBeenCalled();
  });

  it("passage déjà fait ce matin, ou après-midi : aucun rattrapage", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T08:00:00Z") });
    h.etats = [{ nom: "planificateur", dernierSucces: new Date("2026-12-15T06:05:00Z") }];
    (await serveur()).scheduleAutoPlanner();
    await vi.advanceTimersByTimeAsync(1000);
    expect(reserves()).toEqual([]);
    h.etats = [];
    vi.setSystemTime(new Date("2026-12-15T14:00:00Z"));
    (await serveur()).scheduleAutoPlanner();
    await vi.advanceTimersByTimeAsync(1000);
    expect(reserves()).toEqual([]);
  });
});
