// « Aujourd'hui » dans le contexte de CHAQUE appel IA : l'énergie ne vaut que pour le jour où
// elle a été réglée, et le jour est celui de l'utilisatrice, pas celui du serveur (UTC).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../db", () => {
  const chaine = (): any => {
    const suite: any = { then: (ok: any, ko: any) => Promise.resolve([]).then(ok, ko) };
    for (const m of ["from", "where", "orderBy", "limit"]) suite[m] = () => suite;
    return suite;
  };
  return { db: { select: () => chaine() }, pool: { query: vi.fn(), on: vi.fn() } };
});
let prefs: any = {};
vi.mock("../storage", () => ({
  storage: new Proxy({} as any, { get: (_t, k: string) => async () => (k === "getUserPreferences" ? prefs : k.startsWith("getTargetPersonas") ? [] : undefined) }),
}));
vi.mock("./memory/retrieve", () => ({ retrieveMemories: async () => ({ cap: [], founder: [], reception: [], savoir: [] }) }));
const { buildNayaContext } = await import("./naya-context");

// Mercredi 16 décembre 23 h 30 UTC : jeudi 17 décembre, 0 h 30 à Paris.
beforeEach(() => { vi.useFakeTimers({ now: new Date("2026-12-16T23:30:00Z"), toFake: ["Date"] }); });
afterEach(() => { vi.useRealTimers(); });

describe("buildNayaContext : l'état du jour", () => {
  it("l'énergie réglée aujourd'hui est donnée, avec la date du jour", async () => {
    prefs = { currentEnergyLevel: "low", currentEmotionalContext: "fatiguée", energyUpdatedDate: "2026-12-17", timezone: "UTC" };
    const c = await buildNayaContext("u1");
    expect(c).toContain("jeudi 17 décembre 2026");
    expect(c).toContain("Niveau d'énergie : low");
    expect(c).toContain("fatiguée");
  });

  it("l'énergie d'un autre jour n'est pas présentée comme celle d'aujourd'hui", async () => {
    prefs = { currentEnergyLevel: "depleted", currentEmotionalContext: "deuil", energyUpdatedDate: "2026-12-02" };
    const c = await buildNayaContext("u1");
    expect(c).toContain("Niveau d'énergie : pas renseigné aujourd'hui");
    expect(c).not.toContain("depleted");
    expect(c).not.toContain("deuil");
  });

  it("jamais réglée : on ne l'invente pas (avant : « high »)", async () => {
    prefs = { language: "fr" };
    expect(await buildNayaContext("u1")).not.toMatch(/Niveau d'énergie : high/);
  });

  it("les habitudes du jour sont celles du bon jour de la semaine", async () => {
    prefs = { behaviorPatterns: { worstCompletionByDayOfWeek: { wednesday: ["admin"], thursday: ["content"] }, averageCompletionRateByCategory: {}, bestTaskTypeByHour: {} } };
    const c = await buildNayaContext("u1");
    expect(c).toContain("content");
    expect(c).not.toContain("admin");
  });

  // Le 29 déc. 2026, sans la date dans ce contexte, le modèle a cru être en 2025 et a pris
  // « votre image de 2026 » pour une erreur.
  it.each(["audience", "tiers"] as const)("un texte écrit pour l'extérieur (%s) connaît la date complète, sans rien de son état", async (destinataire) => {
    prefs = { currentEnergyLevel: "low", currentEmotionalContext: "fatiguée", energyUpdatedDate: "2026-12-17", timezone: "UTC" };
    const c = await buildNayaContext("u1", null, "x", { destinataire });
    expect(c).toContain("Nous sommes le jeudi 17 décembre 2026");
    expect(c).not.toContain("Niveau d'énergie");
    expect(c).not.toContain("fatiguée");
  });

  it("un compte sans préférences connaît la date aussi", async () => {
    prefs = undefined;
    expect(await buildNayaContext("u1")).toContain("Nous sommes le jeudi 17 décembre 2026");
  });

  it("la date n'est donnée qu'une fois quand l'état du jour la donne déjà", async () => {
    prefs = { currentEnergyLevel: "low", energyUpdatedDate: "2026-12-17" };
    expect((await buildNayaContext("u1")).match(/jeudi 17 décembre 2026/g)).toHaveLength(1);
  });
});
