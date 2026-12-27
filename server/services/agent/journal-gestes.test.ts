// Annuler un geste de Claude fait par le connecteur (spec 2026-12-21-claude-modifie-tout-etape-1).
// Le storage et le dépôt sont mockés : aucun test ne touche une vraie base.
import { describe, it, expect, vi, beforeEach } from "vitest";

const s = vi.hoisted(() => ({
  getTask: vi.fn(), updateTask: vi.fn(), deleteTask: vi.fn(), fixOverlappingTasks: vi.fn(),
  getWorkspaceEntries: vi.fn(), tacheALivrables: vi.fn(),
  getCaptureEntry: vi.fn(), updateCaptureEntry: vi.fn(), deleteCaptureEntry: vi.fn(), getCaptureEntries: vi.fn(),
  getProject: vi.fn(), updateProject: vi.fn(), deleteProject: vi.fn(),
  getProjectGoal: vi.fn(), updateProjectGoal: vi.fn(), deleteProjectGoal: vi.fn(), getProjectGoals: vi.fn(),
  getMilestone: vi.fn(), updateMilestone: vi.fn(), deleteMilestone: vi.fn(), getMilestones: vi.fn(), getMilestoneConditions: vi.fn(),
  getTasks: vi.fn(), getArchivedTasks: vi.fn(),
  getContentByIdMemeSupprime: vi.fn(), updateContent: vi.fn(), restaurerContenu: vi.fn(), mettreALaCorbeille: vi.fn(), getContent: vi.fn(),
  getCampaign: vi.fn(), updateCampaign: vi.fn(), deleteCampaign: vi.fn(), getCampaigns: vi.fn(),
  getTaskListItem: vi.fn(), updateTaskListItem: vi.fn(), deleteTaskListItem: vi.fn(), getTaskLists: vi.fn(),
}));
const d = vi.hoisted(() => ({ getAction: vi.fn(), marquerAnnulee: vi.fn() }));
const plan = vi.hoisted(() => ({ depsPlan: { planValide: vi.fn() } }));
vi.mock("../../storage", () => ({ storage: s }));
vi.mock("./depot", () => ({ depot: d }));
vi.mock("../memory/ranger", () => ({ lireSouvenir: vi.fn(), perimerSouvenir: vi.fn() }));
vi.mock("../fil/plan-deps", () => plan);
vi.mock("../gestion-posts/historique", () => ({ journaliser: vi.fn() }));
const strategie = vi.hoisted(() => ({ enCours: vi.fn() }));
vi.mock("../strategie/depot", () => strategie);

const { annulerAction, remettreLignes } = await import("./journal");

const CREEE = new Date("2026-12-21T09:00:00Z");
const MAINTENANT = new Date("2026-12-21T10:00:00Z");
const action = (lignes: any[]) => ({ id: 9, userId: "u1", outil: "connecteur:modifier", resume: "r", lignes, createdAt: CREEE, annuleeAt: null });

beforeEach(() => {
  vi.clearAllMocks();
  s.fixOverlappingTasks.mockResolvedValue(undefined);
  s.getWorkspaceEntries.mockResolvedValue([]);
  s.tacheALivrables.mockResolvedValue(false);
  for (const f of [s.getTasks, s.getArchivedTasks, s.getProjectGoals, s.getMilestones, s.getMilestoneConditions, s.getContent, s.getCampaigns, s.getCaptureEntries, s.getTaskLists]) f.mockResolvedValue([]);
  plan.depsPlan.planValide.mockResolvedValue(null);
});

describe("annuler un rangement", () => {
  it("tâche archivée par Claude : elle sort de l'archive", async () => {
    d.getAction.mockResolvedValue(action([{ table: "tasks", id: 3, avant: { archivedAt: null }, apres: { archivedAt: "2026-12-21T09:00:00.000Z" } }]));
    s.getTask.mockResolvedValue({ id: 3, userId: "u1", archivedAt: new Date("2026-12-21T09:00:00Z") });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateTask).toHaveBeenCalledWith(3, { archivedAt: null });
  });

  it("tâche restaurée par Claude : elle retourne à l'archive, à sa date d'archivage", async () => {
    d.getAction.mockResolvedValue(action([{ table: "tasks", id: 3, avant: { archivedAt: "2026-12-20T08:00:00.000Z" }, apres: { archivedAt: null } }]));
    s.getTask.mockResolvedValue({ id: 3, userId: "u1", archivedAt: null });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateTask).toHaveBeenCalledWith(3, { archivedAt: new Date("2026-12-20T08:00:00Z") });
  });

  it("note rangée : elle revient dans la boîte de réception", async () => {
    d.getAction.mockResolvedValue(action([{ table: "quick_capture_entries", id: 5, avant: { routingStatus: "inbox" }, apres: { routingStatus: "dismissed" } }]));
    s.getCaptureEntry.mockResolvedValue({ id: 5, userId: "u1", routingStatus: "dismissed" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateCaptureEntry).toHaveBeenCalledWith(5, "u1", { routingStatus: "inbox" });
  });

  it("contenu mis à la corbeille : il en sort ; restauré : il y retourne", async () => {
    d.getAction.mockResolvedValue(action([{ table: "content", id: 7, avant: { supprimeLe: null }, apres: { supprimeLe: "2026-12-21T09:00:00.000Z" } }]));
    s.getContentByIdMemeSupprime.mockResolvedValue({ id: 7, userId: "u1", supprimeLe: new Date("2026-12-21T09:00:00Z") });
    s.restaurerContenu.mockResolvedValue(true);
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.restaurerContenu).toHaveBeenCalledWith(7, "u1");

    vi.clearAllMocks();
    d.getAction.mockResolvedValue(action([{ table: "content", id: 7, avant: { supprimeLe: "2026-12-20T09:00:00.000Z" }, apres: { supprimeLe: null } }]));
    s.getContentByIdMemeSupprime.mockResolvedValue({ id: 7, userId: "u1", supprimeLe: null });
    s.mettreALaCorbeille.mockResolvedValue(true);
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.mettreALaCorbeille).toHaveBeenCalledWith(7, "u1");
  });
});

describe("annuler une modification de contenu", () => {
  const ligne = {
    table: "content", id: 7,
    avant: { body: "Ancien texte", scheduledFor: "2026-12-23T09:00:00.000Z", autoPost: true, contentStatus: "ready" },
    apres: { body: "Nouveau texte", scheduledFor: "2026-12-24T09:00:00.000Z", autoPost: false, contentStatus: "draft" },
  };

  it("remet le texte et la date, mais ne revalide jamais : le post reste à relire", async () => {
    d.getAction.mockResolvedValue(action([ligne]));
    s.getContentByIdMemeSupprime.mockResolvedValue({ id: 7, userId: "u1", body: "Nouveau texte", scheduledFor: new Date("2026-12-24T09:00:00Z"), autoPost: false, contentStatus: "draft", supprimeLe: null });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateContent).toHaveBeenCalledWith(7, { body: "Ancien texte", scheduledFor: new Date("2026-12-23T09:00:00Z") });
    const ecrit = s.updateContent.mock.calls[0][1];
    for (const champ of ["autoPost", "contentStatus", "postStatus"]) expect(ecrit).not.toHaveProperty(champ);
  });

  it("revalidé par elle depuis : refus, rien n'est écrit", async () => {
    d.getAction.mockResolvedValue(action([ligne]));
    s.getContentByIdMemeSupprime.mockResolvedValue({ id: 7, userId: "u1", body: "Nouveau texte", scheduledFor: new Date("2026-12-24T09:00:00Z"), autoPost: true, contentStatus: "ready", supprimeLe: null });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: false, raison: "modifiee" });
    expect(s.updateContent).not.toHaveBeenCalled();
  });
});

describe("annuler une modification", () => {
  it("projet : remet le nom et le statut", async () => {
    d.getAction.mockResolvedValue(action([{ table: "projects", id: 4, avant: { name: "A", projectStatus: "active" }, apres: { name: "B", projectStatus: "paused" } }]));
    s.getProject.mockResolvedValue({ id: 4, userId: "u1", name: "B", projectStatus: "paused" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateProject).toHaveBeenCalledWith(4, "u1", { name: "A" });
    expect(s.updateProject).toHaveBeenCalledWith(4, "u1", { projectStatus: "active", pause: null }); // par la vraie reprise
  });

  it("objectif : remet le titre, le statut et l'échéance", async () => {
    d.getAction.mockResolvedValue(action([{ table: "project_goals", id: 6, avant: { title: "A", status: "active", dueDate: "2026-12-31T11:00:00.000Z" }, apres: { title: "B", status: "paused", dueDate: null } }]));
    s.getProjectGoal.mockResolvedValue({ id: 6, projectId: 4, title: "B", status: "paused", dueDate: null });
    s.getProject.mockResolvedValue({ id: 4, userId: "u1" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateProjectGoal).toHaveBeenCalledWith(6, { title: "A", status: "active", dueDate: new Date("2026-12-31T11:00:00Z") });
  });

  it("objectif qui porte maintenant une stratégie : son statut ne revient pas à côté, son titre oui", async () => {
    for (const v of ["FIL_CONDUCTEUR_USERS", "PLAN_REBOURS_USERS", "STRATEGIES_USERS"]) vi.stubEnv(v, "u1");
    try {
      strategie.enCours.mockResolvedValue({ goalId: 6 });
      s.getProjectGoal.mockResolvedValue({ id: 6, projectId: 4, title: "B", status: "active", dueDate: null });
      s.getProject.mockResolvedValue({ id: 4, userId: "u1" });
      d.getAction.mockResolvedValue(action([{ table: "project_goals", id: 6, avant: { status: "paused" }, apres: { status: "active" } }]));
      expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: false, raison: "modifiee" });
      expect(s.updateProjectGoal).not.toHaveBeenCalled();
      d.getAction.mockResolvedValue(action([{ table: "project_goals", id: 6, avant: { title: "A" }, apres: { title: "B" } }]));
      expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    } finally { vi.unstubAllEnvs(); }
  });

  it("jalon : remet son statut (et re-verrouille celui que la cascade avait ouvert)", async () => {
    d.getAction.mockResolvedValue(action([
      { table: "project_milestones", id: 11, avant: { status: "active" }, apres: { status: "completed" } },
      { table: "project_milestones", id: 12, avant: { status: "locked", activatedAt: null }, apres: { status: "unlocked", activatedAt: "2026-12-21T09:00:00.000Z" } },
    ]));
    s.getMilestone.mockImplementation(async (id: number) => (id === 11
      ? { id: 11, userId: "u1", status: "completed" }
      : { id: 12, userId: "u1", status: "unlocked", activatedAt: new Date("2026-12-21T09:00:00Z") }));
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateMilestone).toHaveBeenNthCalledWith(1, 12, { status: "locked", activatedAt: null });
    expect(s.updateMilestone).toHaveBeenNthCalledWith(2, 11, { status: "active" });
  });

  it("campagne : remet le nom, jamais le statut", async () => {
    d.getAction.mockResolvedValue(action([{ table: "campaigns", id: 2, avant: { name: "A", status: "active" }, apres: { name: "B" } }]));
    s.getCampaign.mockResolvedValue({ id: 2, userId: "u1", name: "B" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateCampaign).toHaveBeenCalledWith(2, "u1", { name: "A" });
  });

  it("élément de liste : remet son texte et sa coche", async () => {
    d.getAction.mockResolvedValue(action([{ table: "task_list_items", id: 21, avant: { title: "Lait", completed: false }, apres: { title: "Lait d'avoine", completed: true } }]));
    s.getTaskListItem.mockResolvedValue({ id: 21, listId: 3, title: "Lait d'avoine", completed: true });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateTaskListItem).toHaveBeenCalledWith(21, "u1", { title: "Lait", completed: false });
  });
});

describe("annuler une création", () => {
  it("jalon créé, rien dessous : supprimé", async () => {
    d.getAction.mockResolvedValue(action([{ table: "project_milestones", id: 11, avant: null, apres: { title: "Lancement" } }]));
    s.getMilestone.mockResolvedValue({ id: 11, userId: "u1", projectId: 4, title: "Lancement" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.deleteMilestone).toHaveBeenCalledWith(11, "u1");
  });

  it("jalon créé avec une tâche dessous depuis : refus, rien n'est supprimé", async () => {
    d.getAction.mockResolvedValue(action([{ table: "project_milestones", id: 11, avant: null, apres: { title: "Lancement" } }]));
    s.getMilestone.mockResolvedValue({ id: 11, userId: "u1", projectId: 4, title: "Lancement" });
    s.getTasks.mockResolvedValue([{ id: 40, milestoneId: 11 }]);
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: false, raison: "modifiee" });
    expect(s.deleteMilestone).not.toHaveBeenCalled();
  });

  it("projet créé, vide : supprimé ; avec un objectif depuis : refus", async () => {
    d.getAction.mockResolvedValue(action([{ table: "projects", id: 4, avant: null, apres: { name: "Atelier" } }]));
    s.getProject.mockResolvedValue({ id: 4, userId: "u1", name: "Atelier" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.deleteProject).toHaveBeenCalledWith(4, "u1");

    vi.clearAllMocks();
    d.getAction.mockResolvedValue(action([{ table: "projects", id: 4, avant: null, apres: { name: "Atelier" } }]));
    s.getProject.mockResolvedValue({ id: 4, userId: "u1", name: "Atelier" });
    for (const f of [s.getTasks, s.getArchivedTasks, s.getMilestones, s.getContent, s.getCampaigns, s.getCaptureEntries, s.getTaskLists]) f.mockResolvedValue([]);
    s.getProjectGoals.mockResolvedValue([{ id: 6 }]);
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: false, raison: "modifiee" });
    expect(s.deleteProject).not.toHaveBeenCalled();
  });

  it("objectif créé avec un plan depuis : refus", async () => {
    d.getAction.mockResolvedValue(action([{ table: "project_goals", id: 6, avant: null, apres: { title: "10 clients" } }]));
    s.getProjectGoal.mockResolvedValue({ id: 6, projectId: 4, title: "10 clients" });
    s.getProject.mockResolvedValue({ id: 4, userId: "u1" });
    plan.depsPlan.planValide.mockResolvedValue({ id: 1 });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: false, raison: "modifiee" });
    expect(s.deleteProjectGoal).not.toHaveBeenCalled();
  });

  it("campagne créée avec un contenu rangé dedans depuis : refus", async () => {
    d.getAction.mockResolvedValue(action([{ table: "campaigns", id: 2, avant: null, apres: { name: "Noël" } }]));
    s.getCampaign.mockResolvedValue({ id: 2, userId: "u1", name: "Noël" });
    s.getContent.mockResolvedValue([{ id: 7 }]);
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: false, raison: "modifiee" });
    expect(s.deleteCampaign).not.toHaveBeenCalled();
  });

  it("élément de liste ajouté : retiré", async () => {
    d.getAction.mockResolvedValue(action([{ table: "task_list_items", id: 21, avant: null, apres: { title: "Pain" } }]));
    s.getTaskListItem.mockResolvedValue({ id: 21, listId: 3, title: "Pain", completed: false });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.deleteTaskListItem).toHaveBeenCalledWith(21, "u1");
  });
});

describe("remettreLignes (une écriture a échoué en route)", () => {
  it("remet chaque ligne, de la dernière à la première, sans rien vérifier", async () => {
    s.getTask.mockResolvedValue({ id: 3, userId: "u1" });
    await remettreLignes("u1", [
      { table: "tasks", id: 3, avant: null, apres: {} },
      { table: "quick_capture_entries", id: 5, avant: { content: "a" }, apres: { content: "b" } },
    ]);
    expect(s.updateCaptureEntry).toHaveBeenCalledWith(5, "u1", { content: "a" });
    expect(s.deleteTask).toHaveBeenCalledWith(3);
    expect(s.updateCaptureEntry.mock.invocationCallOrder[0]).toBeLessThan(s.deleteTask.mock.invocationCallOrder[0]);
  });
});
