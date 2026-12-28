// creerTache / modifierTache : la logique d'écriture partagée par les routes et l'agent.
// Aucun accès à une vraie base : `storage` et `db` sont mockés (règle du projet).
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("../../db", () => ({
  db: { select: vi.fn(() => ({ from: () => ({ where: () => Promise.resolve([]) }) })) },
  pool: { query: vi.fn(), on: vi.fn() },
}));

const storageMock = {
  getTask: vi.fn(),
  createTask: vi.fn(),
  updateTask: vi.fn(),
  getProject: vi.fn(),
  getMilestone: vi.fn(),
  getUserPreferences: vi.fn(),
  findFirstFreeSlot: vi.fn(),
  checkSlotAvailability: vi.fn(),
  fixOverlappingTasks: vi.fn(),
  getRitualTaskForDate: vi.fn(),
  getDayAvailability: vi.fn(),
};
vi.mock("../../storage", () => ({ storage: storageMock }));

const { creerTache, modifierTache, archiverTache, fusionnerActionData } = await import("./ecrire-tache");

// Champs requis par insertTaskSchema.
const BASE = { title: "Nouvelle", type: "admin", category: "operations" };

const TACHE = {
  id: 42, userId: "user-1", title: "Écrire le post", description: "ancien",
  completed: false, scheduledDate: "2026-10-06", scheduledTime: "10:00", estimatedDuration: 30,
};

beforeEach(() => {
  vi.clearAllMocks();
  storageMock.getTask.mockResolvedValue({ ...TACHE });
  storageMock.createTask.mockImplementation(async (d: any) => ({ id: 99, ...d }));
  storageMock.updateTask.mockImplementation(async (id: number, u: any) => ({ ...TACHE, ...u, id }));
  storageMock.getProject.mockResolvedValue(undefined);
  storageMock.getMilestone.mockResolvedValue(undefined);
  storageMock.getUserPreferences.mockResolvedValue({ workDays: "mon,tue,wed,thu,fri" });
  storageMock.findFirstFreeSlot.mockResolvedValue({ date: "2026-10-06", time: "09:00" });
  storageMock.checkSlotAvailability.mockResolvedValue({ available: true });
  storageMock.fixOverlappingTasks.mockResolvedValue(undefined);
  storageMock.getDayAvailability.mockResolvedValue(undefined);
});

describe("vacances", () => {
  const RETOUR = { date: "2026-10-12", time: "10:00" };
  beforeEach(() => {
    storageMock.getDayAvailability.mockImplementation(async (_u: string, date: string) => (date === "2026-10-07" ? { date, dayType: "off", notes: "vacances" } : undefined));
    storageMock.findFirstFreeSlot.mockResolvedValue(RETOUR);
  });

  it("créée sur un jour de vacances, heure comprise : elle passe au retour", async () => {
    const r = await creerTache("user-1", { ...BASE, scheduledDate: "2026-10-07", scheduledTime: "14:00", estimatedDuration: 30 });
    expect(r.ok && r.tache).toMatchObject({ scheduledDate: "2026-10-12", scheduledTime: "10:00", scheduledEndTime: "10:30" });
  });

  it("déplacée sur un jour de vacances : elle passe au retour, et l'écran peut le dire", async () => {
    const r = await modifierTache("user-1", 42, { scheduledDate: "2026-10-07", scheduledTime: "14:00" });
    expect(r).toMatchObject({ ok: true, vacances: true });
    expect(await modifierTache("user-1", 42, { scheduledDate: "2026-10-08" })).not.toHaveProperty("vacances");
  });

  it("menée au-delà de son échéance par les vacances : l'échéance ne bouge pas ; posée après par elle : si", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, dueDate: new Date("2026-10-08T20:00:00Z") });
    await modifierTache("user-1", 42, { scheduledDate: "2026-10-07" });
    expect(storageMock.updateTask.mock.calls.at(-1)![1]).not.toHaveProperty("dueDate");
    storageMock.getTask.mockResolvedValue({ ...TACHE, dueDate: new Date("2026-10-06T20:00:00Z") });
    await modifierTache("user-1", 42, { scheduledDate: "2026-10-07" });
    expect(storageMock.updateTask.mock.calls.at(-1)![1]).toHaveProperty("dueDate");
  });

  it("un jour off posé à la main : elle peut y mettre une tâche", async () => {
    storageMock.getDayAvailability.mockResolvedValue({ date: "2026-10-08", dayType: "off", notes: null });
    const r = await modifierTache("user-1", 42, { scheduledDate: "2026-10-08", scheduledTime: "14:00" });
    expect(r).not.toHaveProperty("vacances");
    expect(r.ok && r.tache).toMatchObject({ scheduledDate: "2026-10-08", scheduledTime: "14:00" });
  });

  it("un geste qui ne touche pas au jour ne dit rien ; la vie perso reste où elle est", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, scheduledDate: "2026-10-07" });
    expect(await modifierTache("user-1", 42, { title: "Autre titre" })).not.toHaveProperty("vacances");
    const r = await creerTache("user-1", { ...BASE, source: "vie_perso", scheduledDate: "2026-10-07", scheduledTime: "19:00", scheduledEndTime: "20:00" });
    expect(r.ok && r.tache).toMatchObject({ scheduledDate: "2026-10-07", scheduledTime: "19:00" });
  });
});

describe("demi-journée", () => {
  beforeEach(() => {
    storageMock.getUserPreferences.mockResolvedValue({ workDays: "mon,tue,wed,thu,fri", workDayStart: "10:00", workDayEnd: "18:00", lunchBreakStart: "12:00", lunchBreakEnd: "14:00" });
    storageMock.getDayAvailability.mockImplementation(async (_u: string, date: string) => (date === "2026-10-07" ? { date, dayType: "half-am", notes: null } : undefined));
  });

  it("déposée dans la moitié fermée : l'écran peut dire pourquoi elle va ailleurs", async () => {
    expect(await modifierTache("user-1", 42, { scheduledDate: "2026-10-07", scheduledTime: "15:00" })).toMatchObject({ ok: true, demiJournee: "half-am" });
  });

  it("dans la moitié ouverte, un autre jour, ou sans toucher à l'heure : rien à dire", async () => {
    expect(await modifierTache("user-1", 42, { scheduledDate: "2026-10-07", scheduledTime: "10:30" })).not.toHaveProperty("demiJournee");
    expect(await modifierTache("user-1", 42, { scheduledDate: "2026-10-08", scheduledTime: "15:00" })).not.toHaveProperty("demiJournee");
    expect(await modifierTache("user-1", 42, { title: "Autre titre" })).not.toHaveProperty("demiJournee");
  });
});

describe("creerTache", () => {
  it("crée la tâche (date sans heure → premier créneau libre)", async () => {
    const r = await creerTache("user-1", { ...BASE, scheduledDate: "2026-10-06", estimatedDuration: 30 });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.tache.userId).toBe("user-1");
    expect(r.tache.scheduledTime).toBe("09:00");
    expect(r.tache.scheduledEndTime).toBe("09:30");
  });

  it("refuse un projet qui n'appartient pas à l'utilisatrice → 404 project_not_found", async () => {
    storageMock.getProject.mockResolvedValue(undefined);
    const r = await creerTache("user-1", { ...BASE, projectId: 7 });
    expect(r).toEqual({ ok: false, status: 404, message: "project_not_found" });
    expect(storageMock.getProject).toHaveBeenCalledWith(7, "user-1");
    expect(storageMock.createTask).not.toHaveBeenCalled();
  });

  it("accepte un projet de l'utilisatrice", async () => {
    storageMock.getProject.mockResolvedValue({ id: 7, userId: "user-1" });
    const r = await creerTache("user-1", { ...BASE, projectId: 7 });
    expect(r.ok).toBe(true);
  });

  it("refuse un jalon verrouillé → 409 milestone_locked", async () => {
    storageMock.getMilestone.mockResolvedValue({ id: 3, userId: "user-1", status: "locked" });
    const r = await creerTache("user-1", { ...BASE, milestoneId: 3 });
    expect(r).toEqual({ ok: false, status: 409, message: "milestone_locked" });
    expect(storageMock.createTask).not.toHaveBeenCalled();
  });

  it("accepte un jalon actif", async () => {
    storageMock.getMilestone.mockResolvedValue({ id: 3, userId: "user-1", status: "active" });
    const r = await creerTache("user-1", { ...BASE, milestoneId: 3 });
    expect(r.ok).toBe(true);
  });

  it("refuse un jalon inexistant → 404 milestone_not_found, rien n'est créé", async () => {
    storageMock.getMilestone.mockResolvedValue(undefined);
    const r = await creerTache("user-1", { ...BASE, milestoneId: 3 });
    expect(r).toEqual({ ok: false, status: 404, message: "milestone_not_found" });
    expect(storageMock.createTask).not.toHaveBeenCalled();
  });

  it("refuse le jalon d'une autre utilisatrice → 404 milestone_not_found (même s'il est actif)", async () => {
    storageMock.getMilestone.mockResolvedValue({ id: 3, userId: "user-2", status: "active" });
    const r = await creerTache("user-1", { ...BASE, milestoneId: 3 });
    expect(r).toEqual({ ok: false, status: 404, message: "milestone_not_found" });
    expect(storageMock.createTask).not.toHaveBeenCalled();
  });

  it("refuse un jour non travaillé (400), comme aujourd'hui", async () => {
    // 2026-10-04 est un dimanche
    const r = await creerTache("user-1", { ...BASE, scheduledDate: "2026-10-04" });
    expect(r).toEqual({ ok: false, status: 400, message: "Sunday is not one of your work days." });
    expect(storageMock.createTask).not.toHaveBeenCalled();
  });

  it("accepte un jour non travaillé pour une tâche perso", async () => {
    const r = await creerTache("user-1", { ...BASE, source: "vie_perso", schedulingMode: "fixed", scheduledDate: "2026-10-04", scheduledTime: "10:00", estimatedDuration: 60 });
    expect(r.ok).toBe(true);
    expect(storageMock.createTask).toHaveBeenCalled();
  });
});

describe("modifierTache", () => {
  it("la tâche d'une autre → 404 task_not_found, rien n'est écrit", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, userId: "quelqu-un-d-autre" });
    const r = await modifierTache("user-1", 42, { title: "Piraté" });
    expect(r).toEqual({ ok: false, status: 404, message: "task_not_found" });
    expect(storageMock.updateTask).not.toHaveBeenCalled();
  });

  it("tâche introuvable → 404 task_not_found", async () => {
    storageMock.getTask.mockResolvedValue(undefined);
    const r = await modifierTache("user-1", 4242, { completed: true });
    expect(r).toEqual({ ok: false, status: 404, message: "task_not_found" });
  });

  it("renvoie `avant`, l'état complet d'avant l'écriture", async () => {
    const r = await modifierTache("user-1", 42, { completed: true, scheduledDate: "2026-10-07" });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.avant).toEqual(TACHE);
    expect(r.tache.completed).toBe(true);
    expect(r.tache.scheduledDate).toBe("2026-10-07");
  });

  // Chef d'orchestre (relecture du 19 nov.) : reporter une tâche après son échéance, c'est
  // décider de repousser l'échéance ; sinon le re-tassage la ramènerait aussitôt.
  it("reporter après l'échéance repousse l'échéance au nouveau jour (fin de journée à Paris)", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, dueDate: new Date("2026-10-07T21:59:00Z") });
    const r = await modifierTache("user-1", 42, { scheduledDate: "2026-10-14", scheduledTime: "10:00" });
    expect(r.ok).toBe(true);
    const patch = storageMock.updateTask.mock.calls[0][1];
    expect(new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(patch.dueDate)).toBe("2026-10-14");
  });
  it("reporter avant l'échéance, ou sans échéance : l'échéance ne bouge pas", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, dueDate: new Date("2026-10-20T21:59:00Z") });
    await modifierTache("user-1", 42, { scheduledDate: "2026-10-14", scheduledTime: "10:00" });
    expect("dueDate" in storageMock.updateTask.mock.calls[0][1]).toBe(false);
    storageMock.updateTask.mockClear();
    storageMock.getTask.mockResolvedValue({ ...TACHE });
    await modifierTache("user-1", 42, { scheduledDate: "2026-10-14", scheduledTime: "10:00" });
    expect("dueDate" in storageMock.updateTask.mock.calls[0][1]).toBe(false);
  });

  it("champ non éditable seul → 400 no_editable_fields", async () => {
    const r = await modifierTache("user-1", 42, { userId: "autre" });
    expect(r).toEqual({ ok: false, status: 400, message: "no_editable_fields" });
  });
});

describe("modifierTache / heure choisie", () => {
  it("une heure donnée par l'utilisatrice épingle la tâche, actionData conservé", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, actionData: { noeud: "x" } });
    await modifierTache("user-1", 42, { scheduledTime: "15:00" });
    expect(storageMock.updateTask.mock.calls[0][1].actionData).toEqual({ noeud: "x", heureChoisie: "2026-10-06" });
  });
  it("un jour choisi épingle le jour (l'équilibre des leviers n'y revient pas)", async () => {
    await modifierTache("user-1", 42, { scheduledDate: "2026-10-07" });
    expect(storageMock.updateTask.mock.calls[0][1].actionData).toEqual({ jourChoisi: "2026-10-07" });
  });
  it("une heure effacée n'épingle rien", async () => {
    await modifierTache("user-1", 42, { scheduledTime: null });
    for (const c of storageMock.updateTask.mock.calls) expect(c[1].actionData).toBeUndefined();
  });
});

describe("modifierTache : une tâche du plan que Naya avait laissée tomber", () => {
  const laissee = { ...TACHE, archivedAt: new Date("2026-10-05T04:00:00Z"), actionData: { planId: 9, cle: "liste|etape" } };
  it("un jour donné la remet dans le planning", async () => {
    storageMock.getTask.mockResolvedValue(laissee);
    await modifierTache("user-1", 42, { scheduledDate: "2026-10-08" });
    expect(storageMock.updateTask.mock.calls[0][1]).toMatchObject({ archivedAt: null, scheduledDate: "2026-10-08" });
  });
  it("un autre texte, une tâche déjà faite, ou une tâche hors plan : elle reste rangée", async () => {
    storageMock.getTask.mockResolvedValue(laissee);
    await modifierTache("user-1", 42, { title: "Autre" });
    storageMock.getTask.mockResolvedValue({ ...laissee, completed: true });
    await modifierTache("user-1", 42, { scheduledDate: "2026-10-08" });
    storageMock.getTask.mockResolvedValue({ ...laissee, actionData: null });
    await modifierTache("user-1", 42, { scheduledDate: "2026-10-08" });
    for (const [, patch] of storageMock.updateTask.mock.calls) expect(patch).not.toHaveProperty("archivedAt");
  });
});

describe("archiverTache", () => {
  it("pose archivedAt sur la tâche de l'utilisatrice, sans jamais la supprimer", async () => {
    const r = await archiverTache("user-1", 42);
    expect(r.ok).toBe(true);
    expect(storageMock.updateTask).toHaveBeenCalledTimes(1);
    const [id, patch] = storageMock.updateTask.mock.calls[0];
    expect(id).toBe(42);
    expect(Object.keys(patch)).toEqual(["archivedAt"]);
    expect(patch.archivedAt).toBeInstanceOf(Date);
  });

  it("tâche d'une autre, inconnue ou identifiant fictif : 404, rien d'écrit", async () => {
    expect(await archiverTache("user-2", 42)).toEqual({ ok: false, status: 404, message: "task_not_found" });
    storageMock.getTask.mockResolvedValue(undefined);
    expect(await archiverTache("user-1", 43)).toEqual({ ok: false, status: 404, message: "task_not_found" });
    expect(await archiverTache("user-1", -1)).toEqual({ ok: false, status: 404, message: "task_not_found" });
    expect(storageMock.updateTask).not.toHaveBeenCalled();
  });
});

describe("fusionnerActionData", () => {
  it("fusionne dans la clé demandée, le reste d'actionData intact", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, actionData: { lien: "/x", cloture: { autre: 1 } } });
    const r = await fusionnerActionData("user-1", 42, "cloture", { tranchee: "2026-11-09" });
    expect(r.ok).toBe(true);
    expect(storageMock.updateTask).toHaveBeenCalledTimes(1);
    expect(storageMock.updateTask).toHaveBeenCalledWith(42, { actionData: { lien: "/x", cloture: { autre: 1, tranchee: "2026-11-09" } } });
  });

  it("sans actionData : la crée ; tâche d'une autre : 404, rien d'écrit", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, actionData: null });
    await fusionnerActionData("user-1", 42, "cloture", { tranchee: "2026-11-09" });
    expect(storageMock.updateTask).toHaveBeenCalledWith(42, { actionData: { cloture: { tranchee: "2026-11-09" } } });
    storageMock.updateTask.mockClear();
    expect(await fusionnerActionData("user-2", 42, "cloture", { tranchee: "x" })).toEqual({ ok: false, status: 404, message: "task_not_found" });
    expect(storageMock.updateTask).not.toHaveBeenCalled();
  });
});

describe("modifierTache : ramenée à aujourd'hui", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T11:27:00Z") }); // mardi, 12 h 27 à Paris
    storageMock.getTask.mockResolvedValue({ ...TACHE, scheduledDate: "2026-12-16", scheduledTime: "10:00" });
    storageMock.findFirstFreeSlot.mockResolvedValue({ date: "2026-12-15", time: "14:00" });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("sans heure choisie : elle n'atterrit pas sur son ancienne heure, déjà passée", async () => {
    await modifierTache("user-1", 42, { scheduledDate: "2026-12-15" });
    expect(storageMock.updateTask).toHaveBeenCalledWith(42, expect.objectContaining({ scheduledDate: "2026-12-15", scheduledTime: "14:00", scheduledEndTime: "14:30" }));
  });

  it("à l'heure qu'elle choisit, ou si l'heure est encore à venir : respectée", async () => {
    await modifierTache("user-1", 42, { scheduledDate: "2026-12-15", scheduledTime: "11:00" });
    expect(storageMock.updateTask).toHaveBeenLastCalledWith(42, expect.objectContaining({ scheduledTime: "11:00" }));
    storageMock.getTask.mockResolvedValue({ ...TACHE, scheduledDate: "2026-12-16", scheduledTime: "16:00" });
    await modifierTache("user-1", 42, { scheduledDate: "2026-12-15" });
    expect(storageMock.findFirstFreeSlot).not.toHaveBeenCalled();
  });
});

describe("modifierTache : créneau régulier", () => {
  it("vers un jour qui a déjà le sien : refus clair (409), rien n'est écrit", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, ritualId: 5 });
    storageMock.getRitualTaskForDate.mockResolvedValue({ id: 77 });
    expect(await modifierTache("user-1", 42, { scheduledDate: "2026-10-07" })).toEqual({ ok: false, status: 409, message: "ritual_already_that_day" });
    expect(storageMock.updateTask).not.toHaveBeenCalled();
  });

  it("vers un jour libre, ou à une autre heure le même jour : accepté", async () => {
    storageMock.getTask.mockResolvedValue({ ...TACHE, ritualId: 5 });
    storageMock.getRitualTaskForDate.mockResolvedValue(undefined);
    expect((await modifierTache("user-1", 42, { scheduledDate: "2026-10-07" })).ok).toBe(true);
    storageMock.getRitualTaskForDate.mockResolvedValue({ id: 42 });
    expect((await modifierTache("user-1", 42, { scheduledTime: "15:00" })).ok).toBe(true);
  });
});

describe("modifierTache : un geste à la main", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-15T11:27:00Z") });
    storageMock.getTask.mockResolvedValue({ ...TACHE, scheduledDate: "2026-12-16", scheduledTime: "16:00", estimatedDuration: 60 });
  });
  afterEach(() => { vi.useRealTimers(); });

  it("étirée ou posée à une heure : seul ce qui est fixe la décale, et le re-tassage la garde", async () => {
    await modifierTache("user-1", 42, { estimatedDuration: 90 });
    expect(storageMock.checkSlotAvailability).toHaveBeenLastCalledWith("user-1", "2026-12-16", "16:00", 90, 42, true);
    expect(storageMock.fixOverlappingTasks).toHaveBeenLastCalledWith("user-1", expect.any(String), expect.objectContaining({ posee: 42 }));
    await modifierTache("user-1", 42, { scheduledTime: "14:00" });
    expect(storageMock.checkSlotAvailability).toHaveBeenLastCalledWith("user-1", "2026-12-16", "14:00", 60, 42, true);
  });

  it("un jour seul, ou un jour passé : elle se glisse où il y a de la place, comme avant", async () => {
    await modifierTache("user-1", 42, { scheduledDate: "2026-12-17" });
    expect(storageMock.checkSlotAvailability).toHaveBeenLastCalledWith("user-1", "2026-12-17", "16:00", 60, 42, false);
    expect(storageMock.fixOverlappingTasks).toHaveBeenLastCalledWith("user-1", expect.any(String), expect.objectContaining({ posee: null }));
    storageMock.getTask.mockResolvedValue({ ...TACHE, scheduledDate: "2026-12-14", scheduledTime: "16:00", estimatedDuration: 60 });
    await modifierTache("user-1", 42, { estimatedDuration: 90 });
    expect(storageMock.checkSlotAvailability).toHaveBeenLastCalledWith("user-1", "2026-12-14", "16:00", 90, 42, false);
  });

  it("rend sa vraie place, et les autres tâches qui ont changé de jour", async () => {
    storageMock.fixOverlappingTasks.mockImplementation(async (_u: string, _d: string, g: any) => {
      g.changes.set(42, { id: 42, titre: "Moi", jourAvant: "2026-12-16", jour: "2026-12-16", heure: "15:40", fin: "17:10" });
      g.changes.set(7, { id: 7, titre: "Relancer", jourAvant: "2026-12-16", jour: "2026-12-17", heure: "09:00", fin: "09:30" });
      g.changes.set(8, { id: 8, titre: "Décalée", jourAvant: "2026-12-16", jour: "2026-12-16", heure: "17:20", fin: "17:50" });
    });
    const r = await modifierTache("user-1", 42, { estimatedDuration: 90 });
    expect(r).toMatchObject({ ok: true, tache: { scheduledTime: "15:40", scheduledEndTime: "17:10" }, reportees: [{ id: 7, titre: "Relancer", jour: "2026-12-17", heure: "09:00" }] });
  });
});
