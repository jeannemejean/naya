// Tests du plan à rebours (proposition, aperçu, validation). Base, dépôt, IA et branchements
// (plan-deps) sont simulés : aucun test ne touche une vraie base ni le réseau.
import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("../../db", async () => await import("./__fixtures__/db-factice"));

const s = vi.hoisted(() => ({ getProjectGoal: vi.fn(), getProject: vi.fn(), getMilestones: vi.fn() }));
const table = vi.hoisted(() => ({ lignes: new Map<number, any>(), suivant: 0 }));
const d = vi.hoisted(() => ({
  ajouterAction: vi.fn(),
  ajouterProposition: vi.fn(async (userId: string, outil: string, args: unknown, changements: unknown, empreinte: unknown, expireA: Date) => {
    const p = { id: ++table.suivant, userId, outil, arguments: JSON.parse(JSON.stringify(args)), changements, empreinte, statut: "en_attente", resultat: null, expireA };
    table.lignes.set(p.id, p);
    return p;
  }),
  getProposition: vi.fn(async (id: number) => table.lignes.get(id)),
  majProposition: vi.fn(),
  reclamerProposition: vi.fn(async () => true),
  propositionsEnAttente: vi.fn(async (userId: string, outils: string[]) =>
    Array.from(table.lignes.values()).filter((p) => p.userId === userId && p.statut === "en_attente" && outils.includes(p.outil))),
}));
const deps = vi.hoisted(() => ({
  preparer: vi.fn(), creerChaine: vi.fn(), majEtape: vi.fn(), remplacerPlans: vi.fn(),
  insererPlan: vi.fn(async () => ({ id: 55 })), planValide: vi.fn(), placer: vi.fn(async () => ({ creees: 4 })),
}));
vi.mock("../../storage", () => ({ storage: s }));
vi.mock("../agent/depot", () => ({ depot: d }));
vi.mock("../usage", () => ({ isAiBlocked: vi.fn(async () => false) }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { fast: "f", smart: "s" } }));
vi.mock("../taches/ecrire-tache", () => ({ creerTache: vi.fn(), modifierTache: vi.fn() }));
vi.mock("../memory/ranger", () => ({ rangerSouvenir: vi.fn(), lireSouvenir: vi.fn(), perimerSouvenir: vi.fn() }));
vi.mock("../agent/recherche", () => ({ SOURCES: ["tache"], chercher: vi.fn(async () => []), lire: vi.fn(async () => null) }));
vi.mock("./plan-deps", () => ({ depsPlan: deps }));

process.env.FIL_CONDUCTEUR_USERS = "u1,u2";
process.env.PLAN_REBOURS_USERS = "u1";

const { OUTIL_PLAN, executerPlan, proposerPlanPour } = await import("./plan");
const { proposerEtapesPour } = await import("./etapes");
const { friseDuPlan } = await import("../methodes/preparer");

const MAINTENANT = new Date("2026-12-07T09:00:00Z");
const PLAN = {
  methodeId: "premier-client-agence-creative", methodeVersion: 1, provisoire: false, methode: null,
  pointDeDepart: { reseau: false }, ajouts: [], reglages: [],
  echeance: "2027-03-08", echeanceProposee: true, aujourdhui: "2026-12-07",
};
const ctx = { userId: "u1", maintenant: MAINTENANT, fuseau: "Europe/Paris" };
let jalons: any[];

beforeEach(() => {
  vi.clearAllMocks();
  table.lignes.clear(); table.suivant = 0;
  jalons = [];
  s.getProjectGoal.mockImplementation(async (id: number) => (id === 1 ? { id: 1, projectId: 10, title: "Premier client mode", description: null, dueDate: null, status: "active" } : null));
  s.getProject.mockImplementation(async (id: number, userId: string) => (id === 10 && userId === "u1" ? { id: 10 } : undefined));
  s.getMilestones.mockImplementation(async () => jalons);
  deps.preparer.mockResolvedValue(PLAN);
  deps.creerChaine.mockImplementation(async (_p: number, _u: string, ms: any[]) => ms.map((m, i) => ({ id: 200 + i, title: m.title })));
});

describe("aperçu de proposer_plan", () => {
  const apercu = (userId = "u1", plan: any = PLAN) => (OUTIL_PLAN as any).aValider.apercu({ ...ctx, userId }, { objectifId: 1, plan });

  it("une ligne par phase, la phase 1 porte « ● critique », l'échéance est dite proposée", async () => {
    const a = await apercu();
    const phases = a.changements.filter((c: any) => c.libelle.startsWith("Phase"));
    expect(phases).toHaveLength(friseDuPlan(PLAN as any).phases.length);
    expect(phases[0].apres).toMatch(/● critique$/);
    expect(a.changements).toContainEqual({ libelle: "Échéance", avant: null, apres: "2027-03-08 (proposée)" });
    expect(a.changements.some((c: any) => c.libelle === "Écarté : reseau-existant")).toBe(true);
  });

  it("avec les stratégies : un plan passe par l'onglet Stratégie, l'aperçu et la validation le refusent", async () => {
    vi.stubEnv("STRATEGIES_USERS", "u1");
    try {
      expect(await apercu()).toEqual({ erreur: "passe_par_strategie" });
      const r = await (OUTIL_PLAN as any).aValider.executer(ctx, { objectifId: 1, plan: PLAN });
      expect(r.reussis).toEqual([]);
      expect(r.echecs.join()).toMatch(/onglet Stratégie/);
      expect(deps.creerChaine).not.toHaveBeenCalled();
      // La pose, elle, passe par le même code et reste possible.
      expect((await executerPlan(ctx, { objectifId: 1, plan: PLAN } as any)).reussis.length).toBeGreaterThan(0);
    } finally { vi.unstubAllEnvs(); }
  });

  it("refuse chaine_en_cours quand une étape de l'objectif est ouverte", async () => {
    jalons = [{ id: 9, goalId: 1, status: "active", order: 0 }];
    expect(await apercu()).toEqual({ erreur: "chaine_en_cours" });
  });

  it("refuse fil_inactif hors PLAN_REBOURS_USERS", async () => {
    s.getProject.mockResolvedValue({ id: 10 });
    expect(await apercu("u2")).toEqual({ erreur: "fil_inactif" });
  });

  it("refuse un plan illisible", async () => expect(await apercu("u1", { methodeId: "x" })).toEqual({ erreur: "plan_invalide" }));
});

describe("validation (executerPlan)", () => {
  it("crée une étape par phase liée à l'objectif, la date et la marque critique, enregistre le plan et place", async () => {
    const frise = friseDuPlan(PLAN as any);
    const bilan = await executerPlan(ctx, { objectifId: 1, plan: PLAN as any });
    expect(deps.creerChaine).toHaveBeenCalledWith(10, "u1", expect.any(Array), { goalId: 1, ordreDepart: 0 });
    const chaine = deps.creerChaine.mock.calls[0][2];
    expect(chaine).toHaveLength(frise.phases.length);
    expect(chaine[0].pourquoi).toBe("Tout le reste en dépend.");
    expect(chaine.at(-1).pourquoi).toBe("C'est l'objectif.");
    expect(deps.majEtape).toHaveBeenCalledWith(200, { targetDate: frise.phases[0].fin, critique: true });
    expect(deps.remplacerPlans).toHaveBeenCalledWith("u1", 1);
    expect(deps.insererPlan).toHaveBeenCalledWith(expect.objectContaining({ goalId: 1, jalons: frise.phases.map((p, i) => ({ phase: p.numero, milestoneId: 200 + i })) }));
    expect(deps.placer).toHaveBeenCalledWith("u1", 55, MAINTENANT);
    expect(bilan.echecs).toEqual([]);
    expect(bilan.reussis.at(-1)).toMatch(/4 tâches placées/);
  });

  it("rend le plan créé et le nombre de tâches ; la stratégie est reliée avant le placement", async () => {
    const ordre: string[] = []; deps.placer.mockImplementationOnce(async () => { ordre.push("placer"); return { creees: 4 }; });
    const bilan = await executerPlan(ctx, { objectifId: 1, plan: PLAN as any }, { avantPlacement: async (id) => { ordre.push(`relier ${id}`); } });
    expect(ordre).toEqual(["relier 55", "placer"]); expect(bilan).toMatchObject({ planId: 55, creees: 4 });
    deps.insererPlan.mockRejectedValueOnce(new Error("panne"));
    expect((await executerPlan(ctx, { objectifId: 1, plan: PLAN as any })).planId).toBeUndefined();
  });

  it("un échec du placement n'annule pas le plan : il est signalé", async () => {
    deps.placer.mockRejectedValueOnce(new Error("panne"));
    const bilan = await executerPlan(ctx, { objectifId: 1, plan: PLAN as any });
    expect(bilan.planId).toBe(55); expect(bilan.creees).toBeUndefined();
    expect(deps.insererPlan).toHaveBeenCalled();
    expect(bilan.echecs.join(" ")).toMatch(/Placement/);
  });
});

describe("proposerPlanPour et bascule", () => {
  it("prépare puis enregistre une proposition proposer_plan", async () => {
    const r: any = await proposerPlanPour("u1", 1, MAINTENANT);
    expect(r.erreur).toBeUndefined();
    expect([...table.lignes.values()][0]).toMatchObject({ outil: "proposer_plan", arguments: { objectifId: 1, plan: PLAN } });
  });

  it("deja_en_attente si un plan attend déjà pour cet objectif (aucune préparation)", async () => {
    await proposerPlanPour("u1", 1, MAINTENANT);
    deps.preparer.mockClear();
    expect(await proposerPlanPour("u1", 1, MAINTENANT)).toEqual({ erreur: "deja_en_attente" });
    expect(deps.preparer).not.toHaveBeenCalled();
  });

  it("erreur de préparation rendue telle quelle", async () => {
    deps.preparer.mockResolvedValueOnce({ erreur: "methode_indisponible" });
    expect(await proposerPlanPour("u1", 1, MAINTENANT)).toEqual({ erreur: "methode_indisponible" });
  });

  it("proposerEtapesPour bascule vers le plan pour une utilisatrice de PLAN_REBOURS_USERS", async () => {
    await proposerEtapesPour("u1", 1, MAINTENANT);
    expect(deps.preparer).toHaveBeenCalled();
    expect([...table.lignes.values()][0].outil).toBe("proposer_plan");
  });
});

describe("ancrage au jour de validation", () => {
  it("un plan préparé il y a 6 jours est daté à partir du jour où il est validé", async () => {
    const valide = new Date("2026-12-13T09:00:00Z");
    await executerPlan({ ...ctx, maintenant: valide }, { objectifId: 1, plan: PLAN as any });
    expect(deps.insererPlan.mock.calls[0][0].plan.aujourdhui).toBe("2026-12-13");
    const frise = friseDuPlan({ ...PLAN, aujourdhui: "2026-12-13" } as any);
    expect(deps.majEtape).toHaveBeenCalledWith(200, { targetDate: frise.phases[0].fin, critique: true });
  });
});
