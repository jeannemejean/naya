// Un seul passage par utilisatrice et par moment, tous serveurs confondus ; le jour du passage ;
// le rattrapage après un redémarrage. La « base » des réservations est partagée par deux instances
// du module, comme l'ancien et le nouveau serveur pendant un déploiement.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const h = vi.hoisted(() => ({
  lignes: new Map<string, { debut: number; succes?: number; erreur?: number }>(),
  reprendre: vi.fn(), etats: [] as any[],
}));
const storageMock = {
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
  h.lignes.clear(); h.etats = [];
  h.reprendre.mockReset().mockResolvedValue(BILAN);
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("fin de journée", () => {
  it("deux serveurs pendant un déploiement : une seule reprise (14 déc. 2026)", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T17:00:00Z") });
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

  it("redémarrages de la soirée : la reprise déjà faite n'est pas refaite", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T17:00:00Z") });
    await (await serveur()).runEndOfDayRollover();
    vi.setSystemTime(new Date("2026-12-14T19:44:00Z"));
    (await serveur()).scheduleEndOfDayRollover();
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.reprendre).toHaveBeenCalledTimes(1);
  });

  it("rattrapée après minuit à Paris : c'est la journée d'hier qui est reprise, pas celle qui commence", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T23:30:00Z") }); // 0 h 30 le 15 à Paris
    (await serveur()).scheduleEndOfDayRollover();
    await vi.advanceTimersByTimeAsync(1000);
    expect(h.reprendre).toHaveBeenCalledTimes(1);
    expect(h.reprendre.mock.calls[0][1]).toMatchObject({ aujourdhui: "2026-12-14", cible: "2026-12-15", inclureAujourdhui: true });
  });

  it("une reprise en échec est retentée le soir même", async () => {
    vi.useFakeTimers({ now: new Date("2026-12-14T17:30:00Z") });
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
