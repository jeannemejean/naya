// La stratégie en cours entre dans le contexte de l'IA, jamais dans un texte adressé à quelqu'un d'autre.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../db", () => {
  const chaine = (): any => {
    const suite: any = { then: (ok: any, ko: any) => Promise.resolve([]).then(ok, ko) };
    for (const m of ["from", "where", "orderBy", "limit", "groupBy", "leftJoin", "innerJoin"]) suite[m] = () => suite;
    return suite;
  };
  return { db: { select: () => chaine() }, pool: { query: vi.fn(), on: vi.fn() } };
});
const valeurs: Record<string, any> = { getTargetPersonas: [], getMilestones: [], getVeilleConstats: [], getMesures: [], getProject: { id: 7, name: "JMD", type: "service" }, getActiveGoalsForProject: [{ id: 1, title: "Signer 3 clients", successMode: "revenue", dueDate: null }], getGoalProgress: { completed: 0, total: 0 } };
vi.mock("../storage", () => ({ storage: new Proxy({} as any, { get: (_t, k: string) => async () => valeurs[k] }) }));
vi.mock("./memory/retrieve", () => ({ retrieveMemories: async () => ({ cap: [], founder: [], reception: [], savoir: [] }) }));
const lire = vi.hoisted(() => ({ blocDuProjet: vi.fn() }));
vi.mock("./strategie/contexte", () => lire);

const { buildNayaContext } = await import("./naya-context");

beforeEach(() => {
  vi.clearAllMocks();
  valeurs.getProject = { id: 7, name: "JMD", type: "service" };
  lire.blocDuProjet.mockResolvedValue("## Stratégie en cours\nBut : BUT PRIVÉ");
  for (const v of ["FIL_CONDUCTEUR_USERS", "PLAN_REBOURS_USERS", "STRATEGIES_USERS"]) vi.stubEnv(v, "u1");
});
afterEach(() => vi.unstubAllEnvs());

describe("buildNayaContext, stratégie", () => {
  it("la stratégie du projet est donnée à l'IA qui lui parle", async () => {
    expect(await buildNayaContext("u1", 7)).toContain("BUT PRIVÉ");
    expect(lire.blocDuProjet).toHaveBeenCalledWith("u1", 7, expect.any(Date));
  });
  it("jamais dans un texte à un tiers ou au public : même pas lue", async () => {
    for (const destinataire of ["tiers", "audience"] as const) expect(await buildNayaContext("u1", 7, "x", { destinataire })).not.toContain("BUT PRIVÉ");
    expect(lire.blocDuProjet).not.toHaveBeenCalled();
  });
  it("hors interrupteur ou sans projet : pas lue", async () => {
    await buildNayaContext("u1");
    vi.stubEnv("STRATEGIES_USERS", "");
    await buildNayaContext("u1", 7);
    expect(lire.blocDuProjet).not.toHaveBeenCalled();
  });
  it("le projet d'une autre personne : rien n'entre", async () => {
    valeurs.getProject = undefined;
    expect(await buildNayaContext("u1", 7)).not.toContain("BUT PRIVÉ");
  });
  it("une panne l'omet, le reste du contexte tient", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    lire.blocDuProjet.mockRejectedValue(new Error("base coupée"));
    const c = await buildNayaContext("u1", 7);
    expect(c).toContain("Signer 3 clients");
    expect(c).not.toContain("BUT PRIVÉ");
  });
});
