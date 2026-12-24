// Une journée n'est fermée à la génération que si elle a vraiment été préparée, et chaque journée
// travaillée garde une place pour un objectif (spec 2026-12-17-place-aux-objectifs-design.md).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const storageMock = {
  joursVacances: async (_u: string, _d: string) => new Set<string>(),
  getActiveUserIds: vi.fn(), getUserPreferences: vi.fn(), getTasksInRange: vi.fn(), getBrandDna: vi.fn(),
  getDayAvailability: vi.fn(), getProjects: vi.fn(), getProject: vi.fn(), getActiveGoalsForProject: vi.fn(),
  getProjectStrategyProfile: vi.fn(), getMilestones: vi.fn(), getAvancementEtapes: vi.fn(),
  getTaskDependenciesForIds: vi.fn(), getContent: vi.fn(), getOutreachMessages: vi.fn(),
  getUserOperatingProfile: vi.fn(), checkSlotAvailability: vi.fn(), createTask: vi.fn(),
  createTaskDependency: vi.fn(), fixOverlappingTasks: vi.fn(), saveCompanionMessage: vi.fn(),
};
vi.mock("../storage", () => ({ storage: storageMock }));
vi.mock("../db", () => ({
  db: { select: vi.fn(() => ({ from: () => ({ where: () => Promise.resolve([]) }) })) },
  pool: { query: vi.fn(), on: vi.fn() },
}));
vi.mock("./google-calendar", () => ({ getCalendarBlockedRanges: vi.fn(async () => []) }));
vi.mock("./naya-context", () => ({ buildNayaContext: vi.fn(async () => "") }));
vi.mock("./claude", () => ({ CLAUDE_MODELS: { fast: "f", smart: "s" }, callClaude: vi.fn(async () => "") }));
vi.mock("./ritual-materialize", () => ({ materializeRituals: vi.fn(async () => {}) }));
vi.mock("./task-intelligence", () => ({ handleTaskDeferral: vi.fn(async () => {}) }));
vi.mock("./fil/cloture", () => ({ poserTacheDeCloture: vi.fn(async () => ({ creee: false, n: 0 })) }));

const place = {
  tachesGenereesPour: vi.fn(), tachesLiees: vi.fn(), jourSuivant: vi.fn(), cederLaPlace: vi.fn(),
};
vi.mock("./equipe/place-objectif-deps", () => place);

const generer = vi.fn();
vi.mock("./openai", () => ({ generateDailyTasks: generer }));

const { runDailyAutoPlanner } = await import("./auto-planner");

const LUNDI = "2026-10-12";
const OBJECTIFS = [
  { id: 1, projectId: 7, title: "Signer 3 clients", status: "active", successMode: "revenue", goalType: "revenue", targetValue: null, dueDate: null },
  { id: 2, projectId: 7, title: "Lancer la formation", status: "active", successMode: "revenue", goalType: "revenue", targetValue: null, dueDate: null },
];
const JALONS = [
  { id: 10, projectId: 7, userId: "u1", goalId: 1, order: 0, status: "active", title: "Premier client", pourquoi: null },
  { id: 20, projectId: 7, userId: "u1", goalId: 2, order: 0, status: "locked", title: "Programme écrit", pourquoi: null },
];
const creees = () => storageMock.createTask.mock.calls.map((c: any[]) => c[0]).filter((t: any) => t.scheduledDate === LUNDI);
const demandes = () => generer.mock.calls.map((c: any[]) => c[0]).filter((r: any) => r.date === LUNDI);
const tacheDuJour = (id: number, plus: Record<string, unknown> = {}) => ({
  id, userId: "u1", title: `Tâche ${id}`, source: "replan", type: "planning", priority: 3, completed: false, scheduledDate: LUNDI,
  scheduledTime: "09:00", estimatedDuration: 60, goalId: null, createdAt: "2026-08-10T06:00:00Z", actionData: null, ...plus,
});
/** Le lundi porte ces tâches ; les autres jours sont déjà préparés, objectif compris. */
const leLundiPorte = (taches: any[]) => {
  storageMock.getTasksInRange.mockImplementation(async (_u: string, a: string, b: string) => (a <= LUNDI && LUNDI <= b ? taches : []));
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("FIL_CONDUCTEUR_USERS", "u1");
  storageMock.getActiveUserIds.mockResolvedValue(["u1"]);
  storageMock.getTasksInRange.mockResolvedValue([]);
  storageMock.getBrandDna.mockResolvedValue({ businessName: "Agence JMD" });
  storageMock.getDayAvailability.mockResolvedValue(null);
  storageMock.getProjects.mockResolvedValue([{ id: 7, name: "Agence JMD", dailyTimeBudgetHours: 6 }]);
  storageMock.getProject.mockImplementation(async (id: number) => ({ id, name: "Agence JMD" }));
  storageMock.getActiveGoalsForProject.mockResolvedValue(OBJECTIFS);
  storageMock.getProjectStrategyProfile.mockResolvedValue(null);
  storageMock.getMilestones.mockResolvedValue(JALONS);
  storageMock.getAvancementEtapes.mockImplementation(async () => new Map());
  storageMock.getContent.mockResolvedValue([]);
  storageMock.getOutreachMessages.mockResolvedValue([]);
  storageMock.getUserOperatingProfile.mockResolvedValue(null);
  storageMock.checkSlotAvailability.mockResolvedValue({ available: true });
  storageMock.createTask.mockImplementation(async (t: any) => ({ id: 1000 + storageMock.createTask.mock.calls.length, ...t }));
  storageMock.fixOverlappingTasks.mockResolvedValue(undefined);
  storageMock.getUserPreferences.mockResolvedValue({
    planningStatus: "active", planningStartDate: null, workDays: "mon,tue,wed,thu,fri", workDayStart: "09:00", workDayEnd: "18:00",
    lunchBreakEnabled: true, lunchBreakStart: "12:00", lunchBreakEnd: "13:00", currentEnergyLevel: "high",
    filConducteurDepuis: new Date("2026-09-12T08:00:00Z"),
  });
  place.tachesGenereesPour.mockImplementation(async (_u: string, jour: string) => (jour === LUNDI ? [] : [{ goalId: 1 }]));
  place.tachesLiees.mockResolvedValue(new Set());
  place.jourSuivant.mockResolvedValue("2026-10-13");
  generer.mockImplementation(async (r: any) => (r.placeObjectif
    ? { tasks: [{ title: "Fixer le prix du pack découverte", estimatedDuration: 45, type: "planning", priority: 2 }], dependencies: [] }
    : { tasks: [{ title: "Ranger le drive client", estimatedDuration: 30, type: "admin", priority: 1 }, { title: "Relire la charte", estimatedDuration: 30, type: "planning", priority: 2 }], dependencies: [] }));
});
afterEach(() => { vi.unstubAllEnvs(); });

describe("journée déjà préparée ou non", () => {
  it("chaque tâche générée garde le jour pour lequel elle a été écrite", async () => {
    await runDailyAutoPlanner(LUNDI);
    expect(creees().length).toBeGreaterThan(1);
    expect(creees().every((t: any) => t.actionData.genereePour === LUNDI)).toBe(true);
  });

  it("une vieille tâche « auto » déplacée là ne ferme plus la journée", async () => {
    leLundiPorte([tacheDuJour(882, { source: "auto", createdAt: "2026-08-01T06:00:00Z" })]);
    await runDailyAutoPlanner(LUNDI);
    expect(creees().map((t: any) => t.title)).toContain("Ranger le drive client");
  });

  it("préparée, avec sa place d'objectif : plus rien, même si elle a tout rangé", async () => {
    place.tachesGenereesPour.mockResolvedValue([{ goalId: 1 }, { goalId: null }]);
    await runDailyAutoPlanner(LUNDI);
    expect(demandes()).toEqual([]);
  });
});

describe("une place par jour pour un objectif", () => {
  it("aucune tâche générée n'en sert un : une de plus, pour un seul objectif, posée en premier", async () => {
    await runDailyAutoPlanner(LUNDI);
    const reservee = demandes().filter((r: any) => r.placeObjectif);
    expect(reservee).toHaveLength(1);
    expect(reservee[0].maxTasks).toBe(1);
    // L'objectif 2 n'a qu'une étape verrouillée : jamais.
    expect(reservee[0].activeGoals.map((g: any) => g.id)).toEqual([1]);
    expect(reservee[0].dejaPlanifieesSemaine).toContain("Ranger le drive client");
    expect(creees()[0]).toMatchObject({
      title: "Fixer le prix du pack découverte", goalId: 1, milestoneId: 10, scheduledTime: "09:00",
      actionData: { genereePour: LUNDI, placeObjectif: LUNDI },
    });
    expect(creees()).toHaveLength(3);
  });

  it("le modèle en a déjà relié une : pas de second appel, elle prend la place", async () => {
    generer.mockResolvedValue({ tasks: [
      { title: "Ranger le drive client", estimatedDuration: 30, type: "admin", priority: 1 },
      { title: "Chiffrer le devis", estimatedDuration: 30, type: "planning", priority: 2, goalIndex: 0 },
    ], dependencies: [] });
    await runDailyAutoPlanner(LUNDI);
    expect(demandes()).toHaveLength(1);
    expect(creees()[0]).toMatchObject({ title: "Chiffrer le devis", goalId: 1, actionData: { placeObjectif: LUNDI } });
    expect(creees()[1].actionData.placeObjectif).toBeUndefined();
  });

  it("journée déjà préparée sans objectif : seulement la place manquante", async () => {
    place.tachesGenereesPour.mockImplementation(async (_u: string, jour: string) => [{ goalId: jour === LUNDI ? null : 1 }]);
    await runDailyAutoPlanner(LUNDI);
    expect(demandes().map((r: any) => !!r.placeObjectif)).toEqual([true]);
    expect(creees()).toHaveLength(1);
  });

  it("une tâche du jour sert déjà un objectif : la place est prise", async () => {
    leLundiPorte([tacheDuJour(5, { goalId: 1 })]);
    await runDailyAutoPlanner(LUNDI);
    expect(demandes().some((r: any) => r.placeObjectif)).toBe(false);
  });

  it("journée pleine : une tâche souple laisse la place, et on le dit", async () => {
    leLundiPorte(["09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00"].map((h, i) =>
      tacheDuJour(i + 1, { scheduledTime: h, priority: i === 4 ? 5 : 2 })));
    await runDailyAutoPlanner(LUNDI);
    expect(place.cederLaPlace).toHaveBeenCalledTimes(1);
    const [, cedees, o] = place.cederLaPlace.mock.calls[0];
    expect(cedees.map((t: any) => t.id)).toEqual([5]);
    expect(o).toMatchObject({ jour: LUNDI, versJour: "2026-10-13", titre: "Fixer le prix du pack découverte", objectif: "Signer 3 clients" });
    expect(creees()).toHaveLength(1);
    expect(creees()[0]).toMatchObject({ scheduledTime: "14:00", goalId: 1 });
  });

  it("journée pleine que rien ne peut libérer : aucune tâche de plus, rien ne bouge", async () => {
    leLundiPorte(["09:00", "10:00", "11:00", "13:00", "14:00", "15:00", "16:00", "17:00"].map((h, i) =>
      tacheDuJour(i + 1, { scheduledTime: h, schedulingMode: "fixed" })));
    await runDailyAutoPlanner(LUNDI);
    expect(place.cederLaPlace).not.toHaveBeenCalled();
    expect(creees()).toHaveLength(0);
    expect(demandes()).toEqual([]); // et aucun appel au modèle pour rien, matin après matin
  });

  it("hors fil conducteur : rien ne change", async () => {
    vi.stubEnv("FIL_CONDUCTEUR_USERS", "quelqu-une-d-autre");
    await runDailyAutoPlanner(LUNDI);
    expect(demandes().some((r: any) => r.placeObjectif)).toBe(false);
  });
});
