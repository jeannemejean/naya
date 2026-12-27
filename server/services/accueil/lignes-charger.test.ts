// L'accueil sous interrupteur : une ancienne proposition de plan n'y paraît plus (spec 2026-12-27).
import { afterEach, beforeEach, expect, it, vi } from "vitest";

const d = vi.hoisted(() => ({ propositionsEnAttente: vi.fn() }));
vi.mock("../agent/depot", () => ({ depot: d }));
vi.mock("../fil/matin", () => ({ construireMatin: async () => null }));
vi.mock("../../storage", () => ({ storage: { getUserPreferences: async () => ({ profilJournee: "x" }), getProjectGoal: async () => null } }));
vi.mock("../equipe/dossier-deps", () => ({ chargerEtats: async () => [] }));
vi.mock("../atelier/ce-qui-marche-deps", () => ({ masques: async () => new Set() }));
vi.mock("../garde-langue", () => ({ langueDuCompte: async () => "fr" }));
const pause = vi.hoisted(() => ({ projets: new Set<number>() }));
vi.mock("../strategie/garde", () => ({ projetsEnPause: async () => pause.projets }));
vi.mock("../fil/etapes", async (vrai) => ({ ...(await vrai<object>()), objectifDe: async (_u: string, id: unknown) => (id ? { objectif: { title: "But", projectId: 9 }, etapes: [] } : undefined) }));
const { chargerLignesNaya } = await import("./lignes");

const OUVERTES = ["proposer_etapes", "proposer_plan", "proposer_couche"].map((outil, i) => ({ id: i + 1, outil, changements: [], arguments: {} }));
beforeEach(() => {
  d.propositionsEnAttente.mockImplementation(async (_u: string, outils: string[]) => OUVERTES.filter((p) => outils.includes(p.outil)));
  vi.stubEnv("FIL_CONDUCTEUR_USERS", "u"); vi.stubEnv("PLAN_REBOURS_USERS", "u");
});
afterEach(() => vi.unstubAllEnvs());
const cles = async () => (await chargerLignesNaya("u", new Date("2027-01-05T09:00:00Z"))).map((l) => l.cle);

it("avec les stratégies : la prospection à valider reste, l'ancien plan disparaît", async () => {
  vi.stubEnv("STRATEGIES_USERS", "u");
  expect(await cles()).toEqual([expect.stringContaining("3")]);
});
it("la prospection d'un projet en pause attend sa reprise", async () => {
  vi.stubEnv("STRATEGIES_USERS", "u"); d.propositionsEnAttente.mockResolvedValue([{ id: 3, outil: "proposer_couche", changements: [], arguments: { objectifId: 40 } }]);
  expect(await cles()).toHaveLength(1);
  pause.projets.add(9); expect(await cles()).toEqual([]); pause.projets.clear();
});
it("hors interrupteur : les trois", async () => {
  expect(await cles()).toHaveLength(3);
});
