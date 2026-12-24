// Les routes des vacances : la bonne réponse, et un refus lisible par l'écran.
import { describe, expect, it, vi } from "vitest";
vi.mock("./auth", () => ({ isAuthenticated: (_q: any, _s: any, n: any) => n() }));
const { registerVacancesRoutes } = await import("./routes-vacances");
import type { DepsVacances } from "./services/vacances";

function monde(o: { occupe?: boolean } = {}) {
  const jours = new Map<string, any>();
  const d: DepsVacances = {
    aujourdhui: () => "2026-12-24",
    jours: async (_u, a, b) => [...jours.values()].filter((j) => a <= j.date && j.date <= b),
    ecrireJours: async (_u, poser, vider) => { for (const j of poser) jours.set(j.date, j); for (const j of vider) jours.delete(j); },
    premierJourTravaille: async (_u, j) => j, reposerRepetitions: async () => {}, joursDesPosts: async () => new Map(),
    taches: async () => [], marquees: async () => [], modifier: async () => {}, retasser: async () => {}, posts: async () => 2,
    seul: async (_u, fn) => (o.occupe ? null : { valeur: await fn() }),
  };
  const routes = new Map<string, any>();
  const app: any = Object.fromEntries(["get", "post", "delete"].map((m) => [m, (p: string, _a: any, f: any) => routes.set(`${m} ${p}`, f)]));
  registerVacancesRoutes(app, async () => d);
  return async (cle: string, req: any = {}) => {
    const r = { statut: 200, corps: undefined as any, headersSent: false };
    const res: any = { status: (s: number) => { r.statut = s; return res; }, json: (c: any) => { r.corps = c; return res; } };
    await routes.get(cle)({ userId: "u", params: {}, ...req }, res);
    return [r.statut, r.corps];
  };
}
const DEMANDE = { body: { debut: "2026-12-28", fin: "2027-01-01" } };

describe("routes des vacances", () => {
  it("poser, lire, retirer", async () => {
    const appel = monde();
    const [s, bilan] = await appel("post /api/vacances", DEMANDE);
    expect([s, bilan.periodes, bilan.posts]).toEqual([200, [DEMANDE.body], 2]);
    expect(await appel("get /api/vacances")).toEqual([200, { periodes: [DEMANDE.body] }]);
    expect((await appel("delete /api/vacances/:debut", { params: { debut: "2026-12-28" } }))[1].periodes).toEqual([]);
    expect(await appel("delete /api/vacances/:debut", { params: { debut: "2026-12-28" } })).toEqual([404, { message: "introuvable" }]);
  });
  it("un refus : son code, et la raison", async () => {
    expect(await monde()("post /api/vacances", { body: { debut: "2026-12-28", fin: "2026-12-27" } })).toEqual([400, { message: "ordre" }]);
    expect(await monde()("post /api/vacances", {})).toEqual([400, { message: "dates" }]);
    expect(await monde({ occupe: true })("post /api/vacances", DEMANDE)).toEqual([409, { message: "occupe" }]);
  });
});
