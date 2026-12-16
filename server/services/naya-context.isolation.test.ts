// Le contexte donné à l'IA ne contient jamais les objectifs ni le profil stratégique d'un projet
// qui n'est pas à la personne : ces deux lectures se font par projet, sans compte.
import { describe, it, expect, vi } from "vitest";

vi.mock("../db", () => {
  const chaine = (): any => {
    const suite: any = { then: (ok: any, ko: any) => Promise.resolve([]).then(ok, ko) };
    for (const m of ["from", "where", "orderBy", "limit"]) suite[m] = () => suite;
    return suite;
  };
  return { db: { select: () => chaine() }, pool: { query: vi.fn(), on: vi.fn() } };
});
const h = vi.hoisted(() => ({ aMoi: true }));
vi.mock("../storage", () => ({
  storage: new Proxy({} as any, {
    get: (_t, k: string) => async () => ({
      getBrandDna: { businessName: "Ma marque" },
      getProject: h.aMoi ? { id: 7, name: "Projet", type: "service" } : undefined,
      getActiveGoalsForProject: [{ id: 1, title: "OBJECTIF DU PROJET", successMode: "revenue", dueDate: null }],
      getProjectStrategyProfile: { uniquePositioning: "POSITION DU PROJET" },
      getGoalProgress: { completed: 0, total: 0 },
      getMilestones: [], getTargetPersonas: [], getVeilleConstats: [], getMesures: [],
    } as any)[k],
  }),
}));
vi.mock("./memory/retrieve", () => ({ retrieveMemories: async () => ({ cap: [], founder: [], reception: [], savoir: [] }) }));
const { buildNayaContext } = await import("./naya-context");

describe("buildNayaContext — projet d'un autre compte", () => {
  it("mon projet : ses objectifs et son profil sont là", async () => {
    h.aMoi = true;
    const c = await buildNayaContext("moi", 7);
    expect(c).toContain("OBJECTIF DU PROJET");
    expect(c).toContain("POSITION DU PROJET");
  });
  it("le projet de quelqu'un d'autre : rien de lui, ma marque seulement", async () => {
    h.aMoi = false;
    const c = await buildNayaContext("moi", 7);
    expect(c).toContain("Ma marque");
    expect(c).not.toContain("OBJECTIF DU PROJET");
    expect(c).not.toContain("POSITION DU PROJET");
  });
});
