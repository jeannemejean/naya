// Isolation entre comptes (audit du 16 déc. 2026, suite de la faille du 10 déc. sur
// /api/tasks/:id/workspace) : un identifiant qui appartient à quelqu'un d'autre répond 404,
// comme un identifiant inexistant, et RIEN n'est lu ni écrit.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("./db", () => ({
  db: { select: vi.fn(() => ({ from: () => ({ where: () => Promise.resolve([]) }) })) },
  pool: { query: vi.fn(), on: vi.fn() },
}));

vi.mock("./auth", () => ({
  setupAuth: vi.fn(async () => {}),
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "moi"; next(); },
  hashPassword: vi.fn(), verifyPassword: vi.fn(), generateUserId: vi.fn(), generateJWT: vi.fn(),
}));

const genererTaches = vi.hoisted(() => vi.fn(async () => []));
vi.mock("./services/goal-tasks", async (orig) => ({ ...(await orig<any>()), generateGoalTasks: genererTaches }));

// Projet 1, tâche 1, objectif 1, jalon 1 : à moi. Le numéro 2 de chaque : à une autre personne.
const A = { moi: 1, autre: 2 };
const proprietaire = (id: number) => (id === A.moi ? "moi" : id === A.autre ? "autre" : null);
const appartientA = (id: number) => (proprietaire(id) ? { id, userId: proprietaire(id)! } : undefined);

const storageMock: Record<string, any> = {
  getProject: vi.fn(), getTask: vi.fn(), getProjectGoal: vi.fn(), getMilestone: vi.fn(),
  getMilestoneCondition: vi.fn(),
  updateProjectGoal: vi.fn(), deleteProjectGoal: vi.fn(), getGoalProgress: vi.fn(),
  fulfillCondition: vi.fn(), getMilestoneConditions: vi.fn(), getMilestones: vi.fn(),
  updateTaskListItem: vi.fn(),
  getScheduleEvents: vi.fn(), createScheduleEvent: vi.fn(),
  completeTask: vi.fn(), getTaskDependencies: vi.fn(), deleteTaskDependency: vi.fn(),
  updateTaskFeedback: vi.fn(), createTaskFeedback: vi.fn(),
  markPendingMessageRead: vi.fn(),
  getUserPreferences: vi.fn(), upsertUserPreferences: vi.fn(),
  getCampaign: vi.fn(), getLead: vi.fn(), getProspectionCampaign: vi.fn(), getClient: vi.fn(),
  getContentByIdMemeSupprime: vi.fn(), getContentById: vi.fn(), getCaptureEntry: vi.fn(),
  createClient: vi.fn(), updateClient: vi.fn(), createCaptureEntry: vi.fn(), updateCaptureEntry: vi.fn(),
  upsertBrandDnaForProject: vi.fn(), upsertBrandDna: vi.fn(), getBrandDna: vi.fn(),
  createMilestoneTrigger: vi.fn(), createMilestone: vi.fn(), updateMilestone: vi.fn(),
  createTaskList: vi.fn(), createTargetPersona: vi.fn(), getProjectGoals: vi.fn(), createWorkspaceEntry: vi.fn(),
  getTasksInRange: vi.fn(), createTask: vi.fn(), createContent: vi.fn(), updateContent: vi.fn(),
  createLead: vi.fn(), updateLead: vi.fn(), createMediaItem: vi.fn(), updateMediaItem: vi.fn(),
  createSafeSocialAccount: vi.fn(), updateSafeSocialAccount: vi.fn(),
  createCampaign: vi.fn(), updateCampaign: vi.fn(), updateProspectionCampaign: vi.fn(), createProspectionCampaign: vi.fn(),
  upsertDayAvailability: vi.fn(), upsertUserOperatingProfile: vi.fn(),
  getOutreachMessageById: vi.fn(), updateOutreachMessage: vi.fn(), ensureRoutine: vi.fn(),
};
vi.mock("./storage", () => ({ storage: storageMock }));

const { registerRoutes } = await import("./routes");

describe("isolation entre comptes", () => {
  let server: http.Server;
  let port: number;

  beforeEach(async () => {
    vi.clearAllMocks();
    for (const f of Object.values(storageMock)) f.mockResolvedValue(undefined);
    storageMock.getProject.mockImplementation(async (id: number, userId: string) => {
      const p = appartientA(id);
      return p && p.userId === userId ? { ...p, name: "Projet" } : undefined;
    });
    storageMock.getTask.mockImplementation(async (id: number) => {
      const t = appartientA(id);
      return t && { ...t, title: "Titre privé", type: "x", category: "y", source: "manual", projectId: id };
    });
    storageMock.getProjectGoal.mockImplementation(async (id: number) =>
      proprietaire(id) ? { id, projectId: id, title: "Objectif privé", status: "active" } : null);
    storageMock.getMilestone.mockImplementation(async (id: number) => {
      const j = appartientA(id);
      return j && { ...j, projectId: id, status: "active" };
    });
    storageMock.getMilestoneCondition.mockImplementation(async (id: number) =>
      proprietaire(id) ? { id, milestoneId: id } : undefined);
    const aMoi = async (id: number, userId: string) => {
      const x = appartientA(id);
      return x && x.userId === userId ? { ...x } : undefined;
    };
    for (const n of ["getCampaign", "getLead", "getContentByIdMemeSupprime", "getContentById"]) storageMock[n].mockImplementation(aMoi);
    for (const n of ["getProspectionCampaign", "getClient", "getOutreachMessageById"]) {
      storageMock[n].mockImplementation(async (id: number) => appartientA(id));
    }
    storageMock.updateProjectGoal.mockImplementation(async (id: number, d: any) => ({ id, ...d }));
    storageMock.deleteProjectGoal.mockResolvedValue(true);
    storageMock.getGoalProgress.mockResolvedValue({ completed: 1, total: 2 });
    storageMock.fulfillCondition.mockImplementation(async (id: number) => ({ id, milestoneId: id, isFulfilled: true }));
    storageMock.getMilestones.mockResolvedValue([]);
    storageMock.getMilestoneConditions.mockResolvedValue([]);
    storageMock.completeTask.mockImplementation(async (id: number) => ({ id, completed: true }));
    storageMock.getTaskDependencies.mockResolvedValue([]);
    storageMock.getScheduleEvents.mockResolvedValue([]);
    storageMock.createScheduleEvent.mockImplementation(async (d: any) => ({ id: 9, ...d }));
    storageMock.createTaskFeedback.mockResolvedValue({ id: 9 });

    const app = express();
    app.use(express.json());
    server = await registerRoutes(app);
    await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
    port = (server.address() as any).port;
  });
  afterEach(() => new Promise<void>((ok) => server.close(() => ok())));

  const appel = (methode: string, chemin: string, corps?: unknown) =>
    fetch(`http://127.0.0.1:${port}${chemin}`, {
      method: methode,
      headers: { "Content-Type": "application/json" },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });

  describe("objectifs", () => {
    it("modifier l'objectif d'une autre personne via MON projet → 404, rien n'est écrit", async () => {
      expect((await appel("PATCH", "/api/projects/1/goals/2", { title: "Pris" })).status).toBe(404);
      expect((await appel("PATCH", "/api/projects/1/goals/99", { title: "x" })).status).toBe(404);
      expect((await appel("PATCH", "/api/projects/1/goals/abc", { title: "x" })).status).toBe(404);
      expect(storageMock.updateProjectGoal).not.toHaveBeenCalled();
    });
    it("supprimer l'objectif d'une autre personne via MON projet → 404", async () => {
      expect((await appel("DELETE", "/api/projects/1/goals/2")).status).toBe(404);
      expect(storageMock.deleteProjectGoal).not.toHaveBeenCalled();
    });
    it("mon objectif se modifie et se supprime ; il ne change ni d'identifiant ni de projet", async () => {
      const r = await appel("PATCH", "/api/projects/1/goals/1", { title: "Nouveau", projectId: 2, id: 2 });
      expect(r.status).toBe(200);
      expect(storageMock.updateProjectGoal).toHaveBeenCalledWith(1, { title: "Nouveau" });
      expect((await appel("DELETE", "/api/projects/1/goals/1")).status).toBe(200);
      expect(storageMock.deleteProjectGoal).toHaveBeenCalledWith(1);
    });
    it("l'avancement de l'objectif d'une autre personne → 404, sans son titre", async () => {
      const r = await appel("GET", "/api/goals/2/progress");
      expect(r.status).toBe(404);
      expect(await r.text()).not.toContain("privé");
      expect((await appel("GET", "/api/goals/1/progress")).status).toBe(200);
    });
    it("générer des tâches depuis l'objectif d'une autre personne → 404, aucun appel à l'IA", async () => {
      expect((await appel("POST", "/api/goals/2/generate-tasks")).status).toBe(404);
      expect(genererTaches).not.toHaveBeenCalled();
    });
  });

  describe("jalons, listes, messages", () => {
    it("valider la condition d'un jalon d'une autre personne → 404, rien n'est écrit", async () => {
      expect((await appel("POST", "/api/milestone-conditions/2/fulfill")).status).toBe(404);
      expect((await appel("POST", "/api/milestone-conditions/99/fulfill")).status).toBe(404);
      expect((await appel("POST", "/api/milestone-conditions/abc/fulfill")).status).toBe(404);
      expect(storageMock.fulfillCondition).not.toHaveBeenCalled();
    });
    it("ma condition se valide", async () => {
      expect((await appel("POST", "/api/milestone-conditions/1/fulfill")).status).toBe(200);
      expect(storageMock.fulfillCondition).toHaveBeenCalledWith(1);
    });
    it("élément de liste : le compte est transmis au stockage, seuls les champs utiles passent", async () => {
      storageMock.updateTaskListItem.mockResolvedValue({ id: 5, completed: true });
      const r = await appel("PATCH", "/api/task-list-items/5", { completed: true, listId: 777, id: 8 });
      expect(r.status).toBe(200);
      expect(storageMock.updateTaskListItem).toHaveBeenCalledWith(5, "moi", { completed: true });
      storageMock.updateTaskListItem.mockResolvedValue(null);
      expect((await appel("PATCH", "/api/task-list-items/6", { completed: true })).status).toBe(404);
    });
    it("message en attente : lu seulement si c'est le mien", async () => {
      storageMock.markPendingMessageRead.mockResolvedValue(true);
      expect((await appel("POST", "/api/companion/pending/5/read")).status).toBe(200);
      expect(storageMock.markPendingMessageRead).toHaveBeenCalledWith(5, "moi");
      storageMock.markPendingMessageRead.mockResolvedValue(false);
      expect((await appel("POST", "/api/companion/pending/6/read")).status).toBe(404);
    });
  });

  describe("tâches", () => {
    it("cocher la tâche d'une autre personne → 404, rien n'est écrit", async () => {
      expect((await appel("POST", "/api/tasks/2/complete")).status).toBe(404);
      expect((await appel("POST", "/api/tasks/99/complete")).status).toBe(404);
      expect((await appel("POST", "/api/tasks/abc/complete")).status).toBe(404);
      expect(storageMock.completeTask).not.toHaveBeenCalled();
      expect((await appel("POST", "/api/tasks/1/complete")).status).toBe(200);
      expect(storageMock.completeTask).toHaveBeenCalledWith(1);
    });
    it("avis sur la tâche d'une autre personne → 404, son titre n'est pas copié chez moi", async () => {
      expect((await appel("POST", "/api/tasks/2/feedback", { reason: "not_useful" })).status).toBe(404);
      expect(storageMock.createTaskFeedback).not.toHaveBeenCalled();
      expect((await appel("POST", "/api/tasks/1/feedback", { reason: "not_useful" })).status).toBe(200);
    });
    it("modifier un avis : le compte est transmis au stockage, 404 sinon", async () => {
      storageMock.updateTaskFeedback.mockResolvedValue({ id: 5 });
      expect((await appel("PATCH", "/api/tasks/feedback/5", { impactScore: 3 })).status).toBe(200);
      expect(storageMock.updateTaskFeedback).toHaveBeenCalledWith(5, "moi", { impactScore: 3 });
      storageMock.updateTaskFeedback.mockResolvedValue(undefined);
      expect((await appel("PATCH", "/api/tasks/feedback/6", { impactScore: 3 })).status).toBe(404);
    });
    it("historique de planification : le lire ou l'écrire sur la tâche d'une autre personne → 404", async () => {
      expect((await appel("GET", "/api/task-schedule-events/2")).status).toBe(404);
      expect(storageMock.getScheduleEvents).not.toHaveBeenCalled();
      expect((await appel("POST", "/api/task-schedule-events", { taskId: 2, eventType: "moved" })).status).toBe(404);
      expect(storageMock.createScheduleEvent).not.toHaveBeenCalled();
      expect((await appel("GET", "/api/task-schedule-events/1")).status).toBe(200);
    });
    it("dépendances : lire celles d'une autre personne → 404 ; supprimer passe par le compte", async () => {
      expect((await appel("GET", "/api/tasks/2/dependencies")).status).toBe(404);
      expect(storageMock.getTaskDependencies).not.toHaveBeenCalled();
      expect((await appel("GET", "/api/tasks/1/dependencies")).status).toBe(200);
      storageMock.deleteTaskDependency.mockResolvedValue(false);
      expect((await appel("DELETE", "/api/tasks/dependencies/7")).status).toBe(404);
      expect(storageMock.deleteTaskDependency).toHaveBeenCalledWith(7, "moi");
      storageMock.deleteTaskDependency.mockResolvedValue(true);
      expect((await appel("DELETE", "/api/tasks/dependencies/8")).status).toBe(200);
    });
  });

  describe("préférences", () => {
    it("projet actif d'une autre personne → 404, rien n'est écrit ; le mien et « tous » passent", async () => {
      expect((await appel("PATCH", "/api/preferences", { activeProjectId: 2 })).status).toBe(404);
      expect(storageMock.upsertUserPreferences).not.toHaveBeenCalled();
      storageMock.upsertUserPreferences.mockImplementation(async (_u: string, d: any) => d);
      expect((await appel("PATCH", "/api/preferences", { activeProjectId: 1 })).status).toBe(200);
      expect((await appel("PATCH", "/api/preferences", { activeProjectId: null })).status).toBe(200);
      expect(storageMock.upsertUserPreferences).toHaveBeenLastCalledWith("moi", { activeProjectId: null });
    });
    it("la clé SendGrid (même chiffrée) ne part jamais vers le navigateur", async () => {
      const prefs = { userId: "moi", language: "fr", prospectionSendgridApiKey: "chiffre:xyz" };
      storageMock.getUserPreferences.mockResolvedValue(prefs);
      storageMock.upsertUserPreferences.mockResolvedValue(prefs);
      const lu = await (await appel("GET", "/api/preferences")).json();
      const ecrit = await (await appel("PATCH", "/api/preferences", { language: "fr" })).json();
      for (const r of [lu, ecrit]) {
        expect(r.language).toBe("fr");
        expect(r).not.toHaveProperty("prospectionSendgridApiKey");
      }
    });
  });

  // Rattacher MON objet au projet (à la campagne, au jalon…) d'une autre personne : refusé avant
  // toute écriture et tout appel à l'IA.
  describe("rattachements", () => {
    it.each<[string, string, Record<string, unknown>, string]>([
      ["POST", "/api/clients", { name: "X", parentProjectId: 2 }, "createClient"],
      ["PATCH", "/api/clients/1", { parentProjectId: 2 }, "updateClient"],
      ["POST", "/api/projects/2/notes", { content: "note" }, "createCaptureEntry"],
      ["PATCH", "/api/projects/2/brand-dna", { businessName: "X" }, "upsertBrandDnaForProject"],
      ["POST", "/api/milestone-triggers", { rawCondition: "x", projectId: 2 }, "createMilestoneTrigger"],
      ["POST", "/api/projects/2/milestones", { title: "x" }, "createMilestone"],
      ["POST", "/api/task-lists", { title: "x", projectId: 2 }, "createTaskList"],
      ["POST", "/api/capture", { content: "x", projectId: 2 }, "createCaptureEntry"],
      ["PATCH", "/api/capture/1", { projectId: 2 }, "updateCaptureEntry"],
      ["POST", "/api/persona/analyze-target", { description: "x", projectId: 2 }, "createTargetPersona"],
      ["POST", "/api/persona/match-strategy", { projectId: 2, goalId: 2 }, "getProjectGoals"],
      ["POST", "/api/tasks/1/workspace", { content: "x", projectId: 2 }, "createWorkspaceEntry"],
      ["POST", "/api/tasks/generate-monthly", { projectId: 2 }, "getBrandDna"],
      ["POST", "/api/tasks/generate-weekly", { projectId: 2 }, "getProjectGoals"],
      ["POST", "/api/tasks/generate-daily", { projectId: 2 }, "getBrandDna"],
      ["POST", "/api/tasks/replan", { projectId: 2 }, "getTasksInRange"],
      ["POST", "/api/tasks/replan/apply", { projectId: 2, tasks: [{ title: "x" }] }, "createTask"],
      ["POST", "/api/content", { title: "x", body: "x", platform: "linkedin", projectId: 2 }, "createContent"],
      ["POST", "/api/content", { title: "x", body: "x", platform: "linkedin", campaignId: 2 }, "createContent"],
      ["PATCH", "/api/content/1", { projectId: 2 }, "updateContent"],
      ["PATCH", "/api/content/1", { campaignId: "2" }, "updateContent"],
      ["POST", "/api/leads", { name: "x", projectId: 2 }, "createLead"],
      ["PATCH", "/api/leads/1", { prospectionCampaignId: 2 }, "updateLead"],
      ["PATCH", "/api/leads/1", { projectId: 2 }, "updateLead"],
      ["POST", "/api/media-library", { filename: "x", originalName: "x", mimeType: "image/png", size: 1, url: "https://m.exemple/x.png", projectId: 2 }, "createMediaItem"],
      ["PATCH", "/api/media-library/1", { projectId: 2 }, "updateMediaItem"],
      ["POST", "/api/social-accounts", { platform: "linkedin", accountName: "x", accountId: "x", accessToken: "x", projectId: 2 }, "createSafeSocialAccount"],
      ["PATCH", "/api/social-accounts/1", { projectId: 2 }, "updateSafeSocialAccount"],
      ["PATCH", "/api/campaigns/1", { projectId: 2 }, "updateCampaign"],
    ])("%s %s %j → 404", async (methode, chemin, corps, ecriture) => {
      const r = await appel(methode, chemin, corps);
      expect(r.status).toBe(404);
      expect(storageMock[ecriture]).not.toHaveBeenCalled();
    });

    it("mon projet, aucun projet, ou un champ vide : rien ne change", async () => {
      storageMock.createTaskList.mockResolvedValue({ id: 3 });
      storageMock.getCaptureEntry.mockResolvedValue({ id: 1 });
      storageMock.updateCaptureEntry.mockResolvedValue({ id: 1 });
      expect((await appel("PATCH", "/api/capture/1", { projectId: 1 })).status).toBe(200);
      expect((await appel("PATCH", "/api/capture/1", { projectId: null })).status).toBe(200);
      expect((await appel("PATCH", "/api/capture/1", { isProcessed: true })).status).toBe(200);
      expect(storageMock.updateCaptureEntry).toHaveBeenNthCalledWith(1, 1, "moi", { projectId: 1 });
      expect(storageMock.updateCaptureEntry).toHaveBeenNthCalledWith(2, 1, "moi", { projectId: null });
    });
  });

  // Un corps écrit tel quel en base ne change jamais le propriétaire ni le numéro de la ligne.
  describe("le propriétaire ne vient jamais du corps", () => {
    const pirate = { id: 50, userId: "autre", createdAt: "2020-01-01" };
    it.each<[string, string, Record<string, unknown>, string]>([
      ["PATCH", "/api/clients/1", { name: "N" }, "updateClient"],
      ["PATCH", "/api/milestones/1", { title: "N" }, "updateMilestone"],
      ["PATCH", "/api/capture/1", { content: "N" }, "updateCaptureEntry"],
      ["PATCH", "/api/content/1", { title: "N" }, "updateContent"],
      ["PATCH", "/api/campaigns/1", { name: "N" }, "updateCampaign"],
      ["POST", "/api/campaigns", { name: "N" }, "createCampaign"],
      ["PATCH", "/api/prospection/campaigns/1", { name: "N" }, "updateProspectionCampaign"],
      ["PATCH", "/api/projects/1/brand-dna", { businessName: "N" }, "upsertBrandDnaForProject"],
      ["PATCH", "/api/brand-dna", { businessName: "N" }, "upsertBrandDna"],
      ["PUT", "/api/availability/2026-12-16", { dayType: "off" }, "upsertDayAvailability"],
      ["PATCH", "/api/me/operating-profile", { energyRhythm: "matin" }, "upsertUserOperatingProfile"],
      ["PATCH", "/api/outreach/1", { body: "N" }, "updateOutreachMessage"],
    ])("%s %s", async (methode, chemin, corps, ecriture) => {
      storageMock.getBrandDna.mockResolvedValue({ id: 3, userId: "moi" });
      storageMock[ecriture].mockResolvedValue({ id: 1, userId: "moi" });
      expect((await appel(methode, chemin, { ...corps, ...pirate })).status).toBe(200);
      const ecrit = storageMock[ecriture].mock.calls[0].at(-1);
      expect(ecrit).toMatchObject(corps);
      expect(ecrit.userId ?? "moi").toBe("moi");
      expect(ecrit.id).not.toBe(50);
      expect(ecrit.createdAt).not.toBe("2020-01-01");
    });
    it("un jalon ou une campagne ne change pas de projet vers celui d'un autre", async () => {
      expect((await appel("PATCH", "/api/milestones/1", { title: "N", projectId: 2 })).status).toBe(404);
      expect(storageMock.updateMilestone).not.toHaveBeenCalled();
    });
  });
});
