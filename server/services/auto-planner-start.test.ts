// Test d'intégration : une date de départ FUTURE déplace le point de départ du
// planificateur — elle ne fait plus sauter la planification.
//
// Pourquoi au niveau du planificateur et pas seulement sur la fonction pure.
// `debutEffectifDePlanification` est couverte par 7 tests, mais ils prouvent que la
// FONCTION calcule la bonne date — pas que le planificateur s'en sert. Remplacer
// `debutEffectifDePlanification(startDate, prefs?.planningStartDate)` par `startDate`,
// c'est-à-dire revenir exactement au comportement defectueux, passait les 1317 tests du
// dépôt sans en casser un seul.
//
// C'est le cinquième écart de ce type dans ce chantier : les fonctions disent juste, rien ne
// vérifie que l'appelant les écoute.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Le planificateur lit l'heure de Paris : une heure avant la fin de journée, ce qui reste du jour
// part au lendemain. Sans horloge figée, ces tests échouaient chaque jour à partir de 17 h.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-09-24T08:00:00Z"));
});
afterEach(() => { vi.useRealTimers(); });

const storageMock = {
  joursVacances: async (_u: string, _d: string) => new Set<string>(),
  getActiveUserIds: vi.fn(),
  getUserPreferences: vi.fn(),
  getTasksInRange: vi.fn(),
  getBrandDna: vi.fn(),
  getDayAvailability: vi.fn(),
  getProjects: vi.fn(),
  updateTask: vi.fn(),
  fixOverlappingTasks: vi.fn(),
  saveCompanionMessage: vi.fn(),
  findFirstFreeSlot: vi.fn(),
};
vi.mock("../storage", () => ({ storage: storageMock }));
// La reprise des tâches en retard est testée à part (services/reprise) : ici, on observe
// seulement le jour à partir duquel le planificateur la lance.
const reprendreTaches = vi.fn().mockResolvedValue({ replacees: 0, modifiees: 0, archivees: 0, creees: 0 });
vi.mock("./reprise", () => ({ reprendreTaches }));
vi.mock("./reprise/deps", () => ({ depsReprise: vi.fn().mockResolvedValue({}) }));
vi.mock("../db", () => ({
  db: { select: vi.fn(() => ({ from: () => ({ where: () => Promise.resolve([]) }) })) },
  pool: { query: vi.fn(), on: vi.fn() },
}));

const { runDailyAutoPlanner } = await import("./auto-planner");

/** Jours à partir desquels la reprise des tâches en retard a été lancée. */
function ciblesDeReprise(): string[] {
  return reprendreTaches.mock.calls.map((c: any[]) => c[1].cible);
}

/**
 * Les dates pour lesquelles le planificateur a REELLEMENT tente de generer.
 *
 * `getDayAvailability(userId, dateStr)` porte la date generee, et c'est le premier appel
 * date-observable de generateForUser. Sans cette observation, une mutation remettant
 * `nextWorkingDates(startDate, ...)` — donc ne generant PAS le vendredi de Jeanne — passait
 * tous les tests.
 */
function datesGenerees(): string[] {
  // Le tout premier appel n'est pas une génération : c'est « est-on en vacances aujourd'hui ? ».
  return storageMock.getDayAvailability.mock.calls.slice(1).map((c: any[]) => c[1]);
}

describe("runDailyAutoPlanner — date de départ future", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageMock.getActiveUserIds.mockResolvedValue(["u1"]);
    storageMock.getTasksInRange.mockResolvedValue([]);
    // Brand DNA present : generateForUser va donc jusqu'a getDayAvailability, qui porte la
    // date generee. Puis getProjects vide l'arrete — aucun modele n'est appele.
    storageMock.getBrandDna.mockResolvedValue({ businessName: "Agence JMD" });
    storageMock.getDayAvailability.mockResolvedValue(null);
    storageMock.getProjects.mockResolvedValue([]);
    storageMock.fixOverlappingTasks.mockResolvedValue(undefined);
  });

  it("planifie À PARTIR de la date de départ, au lieu de ne rien faire", async () => {
    // LE test. Le cas de Jeanne : le 24 septembre, depart fixe au 25.
    storageMock.getUserPreferences.mockResolvedValue({
      planningStatus: "active",
      planningStartDate: "2026-09-25",
      workDays: "mon,tue,wed,thu,fri",
    });

    await runDailyAutoPlanner("2026-09-24");

    // Les tâches en retard reprennent le vendredi 25, pas le jeudi 24 (l'ancien comportement).
    expect(ciblesDeReprise()).toEqual(["2026-09-25"]);

    // ET la generation part bien du vendredi 25, sans repasser par le jeudi 24 — c'est la
    // moitie qui decide si Jeanne voit enfin quelque chose dans son planning du vendredi.
    expect(datesGenerees()).toContain("2026-09-25");
    expect(datesGenerees()).not.toContain("2026-09-24");
  });

  it("le scénario de Jeanne : départ le 12 août, on est le 6 — rien avant, tout à partir du 12", async () => {
    // Enonce mot pour mot : « si je dis a mon planificateur de demarrer le 12 aout et
    // qu'actuellement on est le 6 aout, jusqu'au 12 aout je n'ai absolument aucune tache,
    // mais si je vais voir dans le calendrier je vois deja les taches generees pour le
    // 12 aout et la semaine d'apres ».
    storageMock.getUserPreferences.mockResolvedValue({
      planningStatus: "active",
      planningStartDate: "2026-08-12",
      workDays: "mon,tue,wed,thu,fri",
    });

    await runDailyAutoPlanner("2026-08-06");

    const dates = datesGenerees();

    // RIEN entre le 6 et le 11, y compris les jours ouvres (6, 7, 10, 11 aout).
    for (const avant of ["2026-08-06", "2026-08-07", "2026-08-10", "2026-08-11"]) {
      expect(dates, `le ${avant} doit rester vide`).not.toContain(avant);
    }

    // TOUT a partir du 12, et la semaine d'apres — 12 aout 2026 est un mercredi.
    for (const apres of ["2026-08-12", "2026-08-13", "2026-08-14", "2026-08-17", "2026-08-18"]) {
      expect(dates, `le ${apres} doit etre genere`).toContain(apres);
    }
  });

  it("ne saute plus la planification quand le départ est dans le futur", async () => {
    // L'ancien code faisait `continue` : AUCUN appel n'etait emis pour cet utilisateur.
    storageMock.getUserPreferences.mockResolvedValue({
      planningStatus: "active",
      planningStartDate: "2026-12-25",
      workDays: "mon,tue,wed,thu,fri",
    });

    await runDailyAutoPlanner("2026-09-24");

    expect(reprendreTaches).toHaveBeenCalled();
  });

  it("une date de départ passée ne fait pas remonter le temps", async () => {
    storageMock.getUserPreferences.mockResolvedValue({
      planningStatus: "active",
      planningStartDate: "2026-09-01",
      workDays: "mon,tue,wed,thu,fri",
    });

    await runDailyAutoPlanner("2026-09-24");

    // Depuis le 24. Si la date passee etait prise, on partirait du 1er septembre.
    expect(ciblesDeReprise()).toEqual(["2026-09-24"]);
  });

  it("sans date de départ, on part d'aujourd'hui", async () => {
    storageMock.getUserPreferences.mockResolvedValue({
      planningStatus: "active",
      planningStartDate: null,
      workDays: "mon,tue,wed,thu,fri",
    });

    await runDailyAutoPlanner("2026-09-24");

    expect(ciblesDeReprise()).toEqual(["2026-09-24"]);
  });
});

describe("runDailyAutoPlanner — re-tassage garanti chaque matin", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    storageMock.getActiveUserIds.mockResolvedValue(["u1"]);
    storageMock.getTasksInRange.mockResolvedValue([]);
    storageMock.fixOverlappingTasks.mockResolvedValue(0);
    storageMock.getUserPreferences.mockResolvedValue({ planningStatus: "active", workDays: "mon,tue,wed,thu,fri" });
  });

  it("même sans tâche en retard ni génération (journées pleines), la journée est re-tassée : un rendez-vous ajouté la veille ne reste jamais sous une tâche", async () => {
    // Pas de Brand DNA : la génération s'arrête avant son propre re-tassage ; rien en retard :
    // la remise des tâches en retard non plus. Seul le filet final re-tasse.
    storageMock.getBrandDna.mockResolvedValue(null);

    await runDailyAutoPlanner("2026-10-13");

    expect(storageMock.fixOverlappingTasks).toHaveBeenCalledWith("u1", "2026-10-13");
  });
});
