// Fuseau fixé à celui de la prod (Railway tourne en UTC) : les posts sont créés à 09:00
// heure du serveur et « Publier » est posé à l'heure de Paris correspondante. Sans cela, les
// instantanés ci-dessous dépendraient de la machine qui lance les tests (Mac en Paris, CI en UTC).
process.env.TZ = "UTC";
// Tests de caractérisation du placement d'une campagne (launch / regenerate-content /
// resume / redeploy).
//
// Ils figent le comportement des routes (dates, heures, nombre de tâches et de posts créés).
// Depuis oct. 2026, les tâches de production DÉRIVENT des posts (reliées par content_id,
// planifiées à rebours de la publication) : tout chemin qui crée des posts crée leurs
// tâches, et les tâches de contenu ou de prospection du texte généré ne sont plus placées.
import express from "express";
import http from "node:http";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

vi.mock("./db", () => ({
  db: { select: vi.fn(() => ({ from: () => ({ where: () => Promise.resolve([]) }) })) },
  pool: { query: vi.fn(), on: vi.fn() },
}));
vi.mock("./auth", () => ({
  setupAuth: vi.fn(async () => {}),
  isAuthenticated: (req: any, _res: any, next: any) => { req.userId = "user-1"; next(); },
  hashPassword: vi.fn(), verifyPassword: vi.fn(), generateUserId: vi.fn(), generateJWT: vi.fn(),
}));

let prochainPost = 100;
const storageMock = {
  getCampaign: vi.fn(),
  remplacerCampagnesDuProjet: vi.fn(async () => ({ remplacees: [], posts: 0 })),
  compterPostsAVenir: vi.fn(async () => 0),
  updateCampaign: vi.fn(async (_id: number, _u: string, d: any) => ({ id: 3, ...d })),
  getTasksInRange: vi.fn(async () => []),
  getTasks: vi.fn(async () => [] as any[]),
  getUserPreferences: vi.fn(async () => ({ workDays: "mon,tue,wed,thu,fri" })),
  getDayAvailabilityRange: vi.fn(async () => [{ date: "2026-10-14", dayType: "off" }]),
  checkSlotAvailability: vi.fn(async () => ({ available: true })),
  createTask: vi.fn(async (t: any) => ({ id: 1, ...t })),
  createContent: vi.fn(async (c: any) => ({ id: ++prochainPost, ...c })),
  getTasksForContents: vi.fn(async () => [] as any[]),
  // Atelier de contenu : les posts de la semaine sont ceux créés pendant l'appel.
  getPostsEntre: vi.fn(async (_u: string, debut: Date, fin: Date) =>
    storageMock.createContent.mock.calls.map(([c]: any[], i: number) => ({ id: 101 + i, ...c }))
      .filter((c: any) => c.scheduledFor >= debut && c.scheduledFor < fin)),
  getTachesAtelier: vi.fn(async () => [] as any[]),
  updateTask: vi.fn(async (id: number, p: any) => ({ id, ...p })),
  fixOverlappingTasks: vi.fn(async () => {}),
  deleteAllCampaignContent: vi.fn(async () => 5),
  getContent: vi.fn(async () => []),
  deleteCampaignContentItems: vi.fn(async (_cid: number, ids: number[]) => ids.length),
};
vi.mock("./storage", () => ({ storage: storageMock }));
const claudeMock = vi.hoisted(() => ({ callClaudeWithContext: vi.fn() }));
vi.mock("./services/claude", async (orig) => ({ ...(await orig<any>()), callClaudeWithContext: claudeMock.callClaudeWithContext }));
const gardeJalons = vi.hoisted(() => ({ marquerTachesDesJalonsVerrouilles: vi.fn(async () => 0) }));
vi.mock("./services/jalons-verrouilles", () => gardeJalons);

const budgetMock = vi.hoisted(() => ({
  budgetSiActif: vi.fn(async () => null as any),
  ecrireDansLeBudget: vi.fn(async () => null as any), dematerialiserPlan: vi.fn(async () => {}),
}));
vi.mock("./services/campagne/budget/ecrire-semaine-deps", () => budgetMock);
const rangement = vi.hoisted(() => ({ rendrePause: vi.fn(async () => null as any) }));
const regenerer = vi.hoisted(() => ({ postsTouches: vi.fn(async () => new Set<number>()), rangerPerimes: vi.fn(async () => 0) }));
vi.mock("./services/campagne/regenerer-deps", () => regenerer);
vi.mock("./services/rangement/deps", () => rangement);
const { registerRoutes } = await import("./routes");
const { lundiDe } = await import("@shared/atelier");

let server: http.Server;
let port: number;
beforeEach(async () => {
  vi.clearAllMocks();
  prochainPost = 100;
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-10-12T09:00:00"));
  const app = express();
  app.use(express.json());
  server = await registerRoutes(app);
  await new Promise<void>((r) => server.listen(0, r));
  const a = server.address();
  port = typeof a === "object" && a ? a.port : 0;
});
afterEach(async () => {
  vi.useRealTimers();
  server.closeAllConnections?.();
  await new Promise<void>((r) => server.close(() => r()));
});

const task = (title: string, phase: number, type = "other") => ({
  title, description: `d ${title}`, type, category: "marketing", priority: 1,
  estimatedDuration: 30, taskEnergyType: "creative", phase,
});
const piece = (week: string, angle: string) => ({
  phase: 1, week, platform: "linkedin", format: "carousel", angle, pillar: "p", goal: "g", copyDirections: `c ${angle}`,
});
const campagne = (over: any = {}) => ({
  id: 3, userId: "user-1", projectId: 9, status: "draft", duration: "1_month",
  startDate: "2026-10-12", endDate: "2026-11-11",
  phases: [{ number: 1, name: "A", duration: "2 weeks" }, { number: 2, name: "B", duration: "2 weeks" }],
  generatedTasks: [
    task("Write post one", 1, "content"), task("Plan review", 1), task("Envoyer 10 DM aux prospects", 1, "outreach"),
    task("Publish video two", 2, "content"), task("Wrap up", 2),
  ],
  contentPlan: [
    piece("Week 1", "a1"), piece("Week 1", "a2"), piece("Week 1", "a3"), piece("Week 1", "a4"),
    piece("Week 2", "b1"), piece("Month 2", "b2"),
  ],
  ...over,
});

// Heure des posts lue EN HEURE DE PARIS : depuis le lot 7, le placement pose l'heure murale de
// Paris (avant, celle du process : « 9 h » partait à 9 h UTC, soit 10 h ou 11 h à Paris).
const local = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
const tasksCreated = () => storageMock.createTask.mock.calls.map(([t]: any[]) => `${t.scheduledDate} ${t.scheduledTime}-${t.scheduledEndTime} ${t.title} [${t.source}/${t.campaignId}/${t.projectId}${t.contentId ? `/#${t.contentId}` : ""}]`);
const tachesProduction = () => storageMock.createTask.mock.calls.map(([t]: any[]) => t).filter((t: any) => t.contentId);
const jourDe = (d: Date) => local(d).slice(0, 10);
/**
 * Atelier de contenu (spec 2026-10-14) : aucune tâche par post pour un carrousel ; chaque
 * semaine qui a un post à venir a son atelier, posé avant le premier post de la semaine.
 */
function verifierProduction() {
  const posts = storageMock.createContent.mock.calls.map(([c]: any[], i: number) => ({ id: 101 + i, jour: jourDe(c.scheduledFor) }));
  expect(tachesProduction()).toEqual([]);
  const ateliers = storageMock.createTask.mock.calls.map(([t]: any[]) => t).filter((t: any) => t.taskType === "atelier_contenu");
  for (const p of posts.filter((x) => x.jour >= "2026-10-12")) {
    const lundi = lundiDe(p.jour);
    const siens = ateliers.filter((t: any) => t.actionData.semaine === lundi);
    expect(siens.length).toBeGreaterThan(0);
    for (const t of siens) expect(t.scheduledDate >= "2026-10-12" && t.scheduledDate <= p.jour).toBe(true);
  }
  return posts.length;
}
const titresAtelier = () => storageMock.createTask.mock.calls.map(([t]: any[]) => t)
  .filter((t: any) => t.taskType).map((t: any) => `${t.scheduledDate} ${t.title}`);
// Lancement le lundi 12 avec un post le jour même : l'atelier de cette semaine ne peut être
// qu'aujourd'hui (ses deux parties), sans validation ; les semaines suivantes ont la leur.
const ATELIERS_LANCEMENT = [
  "2026-10-12 Atelier contenu — semaine du 12 oct. (1/2)",
  "2026-10-12 Atelier contenu — semaine du 12 oct. (2/2)",
  "2026-10-13 Atelier contenu — semaine du 19 oct.",
  "2026-10-15 Valider la semaine — 19 oct.",
  "2026-11-04 Atelier contenu — semaine du 9 nov.",
  "2026-11-05 Valider la semaine — 9 nov.",
];
const postsCreated = () => storageMock.createContent.mock.calls.map(([c]: any[]) => `${local(c.scheduledFor)} ${c.title} ${c.contentType} auto=${c.autoPost}`);
const call = (path: string, body: any = {}) => fetch(`http://127.0.0.1:${port}/api/campaigns/3/${path}`, {
  method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
});

describe("placement de campagne : caractérisation des routes", () => {
  it("launch sous budget : la semaine est écrite, le plan n'est pas placé d'avance", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne());
    budgetMock.budgetSiActif.mockResolvedValueOnce({ habituel: 1, max: 2 });
    budgetMock.ecrireDansLeBudget.mockResolvedValueOnce({ sources: 1, declinaisons: 2 });
    const res = await call("launch", { startDate: "2026-10-12" });
    const json: any = await res.json();
    expect(res.status).toBe(200);
    expect(json.contentCreated).toBe(3);
    expect(storageMock.createContent).not.toHaveBeenCalled();
    expect(budgetMock.ecrireDansLeBudget).toHaveBeenCalledWith("user-1", 9);
    // La campagne est active AVANT l'écriture (l'écriture ne lit que les campagnes actives).
    expect(storageMock.updateCampaign.mock.invocationCallOrder[0]).toBeLessThan(budgetMock.ecrireDansLeBudget.mock.invocationCallOrder[0]);
  });

  it("regenerate-content sous budget : plan redevenu sujets, semaine réécrite", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "active" }));
    budgetMock.budgetSiActif.mockResolvedValueOnce({ habituel: 1, max: 2 });
    budgetMock.ecrireDansLeBudget.mockResolvedValueOnce({ sources: 1, declinaisons: 1 });
    const res = await call("regenerate-content", {});
    const json: any = await res.json();
    expect(res.status).toBe(200);
    expect(json.contentCreated).toBe(2);
    expect(storageMock.createContent).not.toHaveBeenCalled();
    expect(budgetMock.dematerialiserPlan).toHaveBeenCalledWith(3, new Map());
  });

  it("launch : la nouvelle campagne remplace celle qui tournait sur le projet, avant l'écriture de la semaine", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne());
    storageMock.remplacerCampagnesDuProjet.mockResolvedValueOnce({ remplacees: [{ id: 7, name: "Ancienne" }], posts: 5 });
    budgetMock.budgetSiActif.mockResolvedValueOnce({ habituel: 1, max: 2 });
    budgetMock.ecrireDansLeBudget.mockResolvedValueOnce({ sources: 1, declinaisons: 0 });
    const res = await call("launch", { startDate: "2026-10-12" });
    const json: any = await res.json();
    expect(storageMock.remplacerCampagnesDuProjet).toHaveBeenCalledWith("user-1", 9, 3);
    expect(storageMock.remplacerCampagnesDuProjet.mock.invocationCallOrder[0]).toBeLessThan(budgetMock.ecrireDansLeBudget.mock.invocationCallOrder[0]);
    expect(json.remplacees).toEqual([{ id: 7, name: "Ancienne" }]);
    expect(json.postsRetires).toBe(5);
  });

  it("launch : lancée plus tard que sa date prévue, le plan suit la date de lancement", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ startDate: "2026-09-28", contentPlan: [piece("Week 3", "x1"), piece("Week 1", "passee")] }));
    await call("launch", { startDate: "2026-10-12" });
    const avecPlan = storageMock.updateCampaign.mock.calls.map((c: any[]) => c[2]).find((d: any) => d.contentPlan);
    expect(avecPlan.contentPlan.map((p: any) => [p.week, p.angle])).toEqual([["Week 1", "x1"]]);
    expect(storageMock.createContent.mock.calls.map(([c]: any[]) => c.title)).toEqual(["x1"]);
  });

  it("regenerate-content et launch disent l'état réel : les posts à venir de la campagne, et si Naya écrit semaine par semaine", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "active" }));
    storageMock.compterPostsAVenir.mockResolvedValueOnce(7).mockResolvedValueOnce(7);
    budgetMock.budgetSiActif.mockResolvedValueOnce({ habituel: 1, max: 2 });
    budgetMock.ecrireDansLeBudget.mockResolvedValueOnce({ sources: 0, declinaisons: 0 });
    const r1: any = await (await call("regenerate-content", {})).json();
    expect([r1.postsAVenir, r1.parSemaine]).toEqual([7, true]);
    storageMock.getCampaign.mockResolvedValue(campagne());
    const r2: any = await (await call("launch", { startDate: "2026-10-12" })).json();
    expect([r2.postsAVenir, r2.parSemaine]).toEqual([7, false]);
    expect(storageMock.compterPostsAVenir).toHaveBeenCalledWith("user-1", 3);
  });

  it("launch : tâches et posts placés, campagne activée", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne());
    const res = await call("launch", { startDate: "2026-10-12" });
    const json: any = await res.json();
    expect(res.status).toBe(200);
    // Ateliers des 3 semaines de posts (12 oct. en 2 parties, 19 oct., 9 nov., avec leurs
    // validations quand il reste un jour) + 2 tâches hors contenu (ni contenu ni prospection).
    expect(verifierProduction()).toBe(6);
    expect(titresAtelier()).toEqual(ATELIERS_LANCEMENT);
    expect({ tasksCreated: json.tasksCreated, contentCreated: json.contentCreated }).toEqual({ tasksCreated: ATELIERS_LANCEMENT.length + 2, contentCreated: 6 });
    const autres = storageMock.createTask.mock.calls.map(([t]: any[]) => t).filter((t: any) => !t.taskType);
    expect(autres.map((t: any) => t.title)).toEqual(["Plan review", "Wrap up"]);
    expect(tasksCreated()).toMatchSnapshot("launch tâches");
    expect(postsCreated()).toMatchSnapshot("launch posts");
    expect(storageMock.updateCampaign).toHaveBeenCalledWith(3, "user-1", { tasksGenerated: true, status: "active", startDate: "2026-10-12", endDate: "2026-11-11" });
    expect(storageMock.fixOverlappingTasks).toHaveBeenCalledWith("user-1", "2026-10-12");
    expect(storageMock.checkSlotAvailability).toHaveBeenCalled();
    expect(storageMock.getTasksInRange).toHaveBeenCalledWith("user-1", "2026-10-12", "2026-11-11");
    expect(storageMock.getDayAvailabilityRange).toHaveBeenCalledWith("user-1", "2026-10-12", "2026-11-11");
  });

  it("launch : un créneau pris en base décale l'heure de la tâche", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne());
    storageMock.checkSlotAvailability.mockImplementation(async (_u: string, _d: string, time: string) =>
      time === "09:00" ? { available: false, nextAvailableTime: "10:30" } : { available: true });
    await call("launch", { startDate: "2026-10-12" });
    expect(tasksCreated()).toMatchSnapshot("launch créneau pris");
  });

  it("launch : campagne déjà active refusée", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "active" }));
    const res = await call("launch", {});
    expect(res.status).toBe(400);
    expect(storageMock.createTask).not.toHaveBeenCalled();
  });

  it("regenerate-content : recrée les posts du plan depuis la date de début", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "active" }));
    const res = await call("regenerate-content");
    const json: any = await res.json();
    expect(res.status).toBe(200);
    expect(json.contentCreated).toBe(6);
    expect(postsCreated()).toMatchSnapshot("regenerate posts");
    // Les nouveaux posts arrivent avec leurs ateliers, et seulement eux.
    expect(titresAtelier()).toEqual(ATELIERS_LANCEMENT);
    expect(json.tasksCreated).toBe(ATELIERS_LANCEMENT.length);
    expect(storageMock.createTask).toHaveBeenCalledTimes(ATELIERS_LANCEMENT.length);
    expect(verifierProduction()).toBe(6);
    expect(storageMock.getDayAvailabilityRange).toHaveBeenCalledWith("user-1", "2026-10-12", "2026-11-11");
  });

  it("regenerate-content : seules les idées brutes du plan sont replacées ; un post travaillé reste, son sujet n'est pas recréé", async () => {
    const c = campagne({ status: "active", contentPlan: [piece("Week 1", "brute"), piece("Week 1", "retouchée"), piece("Week 2", "publiée"), piece("Week 2", "neuve")] });
    storageMock.getCampaign.mockResolvedValue(c);
    const de = (id: number, i: number, o = {}) => ({
      id, title: c.contentPlan[i].angle, body: c.contentPlan[i].copyDirections, platform: c.contentPlan[i].platform,
      postStatus: "pending", contentStatus: "idea", publishedAt: null, scheduledFor: new Date("2026-10-14T09:00:00Z"), ...o,
    });
    storageMock.getContent.mockResolvedValue([de(1, 0), de(2, 1, { body: "MON TEXTE", contentStatus: "draft" }), de(3, 2, { publishedAt: new Date() })] as any);
    const res = await call("regenerate-content");
    const json: any = await res.json();
    expect(res.status).toBe(200);
    expect(storageMock.deleteCampaignContentItems).toHaveBeenCalledWith(3, [1], "user-1");
    expect(storageMock.deleteAllCampaignContent).not.toHaveBeenCalled();
    expect(storageMock.createContent.mock.calls.map(([p]: any[]) => p.title)).toEqual(["brute", "neuve"]);
    expect(json).toMatchObject({ gardes: 1, contentCreated: 2 });
  });

  it("regenerate-content : sans date de fin, disponibilités sur 365 jours", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "active", endDate: null }));
    await call("regenerate-content");
    expect(storageMock.getDayAvailabilityRange).toHaveBeenCalledWith("user-1", "2026-10-12", "2027-10-12");
  });

  it("redeploy : tâches replacées depuis aujourd'hui, sans contrôle de créneau en base, puis re-tassage commun (chef d'orchestre, étape 4)", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "paused" }));
    const res = await call("redeploy");
    const json: any = await res.json();
    expect(res.status).toBe(200);
    expect(json.tasksCreated).toBe(2);
    expect(tasksCreated()).toMatchSnapshot("redeploy tâches");
    expect(storageMock.checkSlotAvailability).not.toHaveBeenCalled();
    expect(storageMock.createContent).not.toHaveBeenCalled();
    expect(storageMock.fixOverlappingTasks).toHaveBeenCalledWith("user-1", expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(storageMock.updateCampaign.mock.calls.map((c: any[]) => c[2])).toEqual([
      { status: "active", tasksGenerated: false, startDate: "2026-10-12", endDate: "2026-11-11" },
      { tasksGenerated: true },
    ]);
  });

  it("resume : reprise aujourd'hui, les semaines du plan suivent la nouvelle date de début", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "paused", startDate: "2026-09-28", contentPlan: [piece("Week 3", "x1"), piece("Week 4", "x2")] }));
    await call("resume");
    const avecDebut = storageMock.updateCampaign.mock.calls.map((c: any[]) => c[2]).find((d: any) => d.startDate);
    expect(avecDebut.startDate).toBe("2026-10-12");
    expect(avecDebut.contentPlan.map((p: any) => p.week)).toEqual(["Week 1", "Week 2"]);
  });

  it("resume : ce que la pause avait rangé revient ; si les posts glissent, les sujets pas encore écrits glissent d'autant", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "paused", startDate: "2026-09-28", contentPlan: [piece("Week 2", "x1"), piece("Week 4", "x2")] }));
    rangement.rendrePause.mockResolvedValueOnce({ posts: 4, taches: 6, aRevalider: 2, semaines: 1 });
    const json: any = await (await call("resume")).json();
    expect(rangement.rendrePause).toHaveBeenCalledWith("user-1", 3, { planReecrit: false, auMoins: 0 });
    const avecDebut = storageMock.updateCampaign.mock.calls.map((c: any[]) => c[2]).find((d: any) => d.startDate);
    // La Week 2 (5 oct.) et la Week 4 (19 oct.) passent aux semaines du 12 et du 26 oct.
    expect(avecDebut.contentPlan.map((p: any) => [p.week, p.angle])).toEqual([["Week 1", "x1"], ["Week 3", "x2"]]);
    expect(json).toMatchObject({ postsRevenus: 4, aRevalider: 2, semaines: 1 });
    expect(json.tasksCreated).toBeGreaterThanOrEqual(6);
  });

  it("redeploy : la date de début remise à aujourd'hui, les semaines du plan suivent (plan repensé en Week 3…)", async () => {
    // Campagne démarrée le 28 sept. : la semaine du 12 oct. est sa Week 3.
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "active", startDate: "2026-09-28", contentPlan: [piece("Week 3", "x1"), piece("Week 4", "x2"), piece("Week 1", "passee")] }));
    await call("redeploy");
    const premier = storageMock.updateCampaign.mock.calls[0][2];
    expect(premier.startDate).toBe("2026-10-12");
    expect(premier.contentPlan.map((p: any) => [p.week, p.angle])).toEqual([["Week 1", "x1"], ["Week 2", "x2"]]);
  });

  it("redeploy : rien n'est effacé ; une tâche du plan déjà là est déplacée, celles qu'elle a ajoutées ou épinglées ne bougent pas", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "active", generatedTasks: [task("Plan review", 1), task("Bilan", 1), task("Wrap up", 2)] }));
    storageMock.getTasks.mockResolvedValueOnce([
      { id: 70, title: "Plan review", source: "campaign", completed: false },
      { id: 71, title: "Bilan", source: "campaign", completed: false, schedulingMode: "fixed" },
      { id: 72, title: "Appeler la galerie", source: "manual", completed: false },
    ]);
    const json: any = await (await call("redeploy")).json();
    expect(storageMock.createTask.mock.calls.map(([t]: any[]) => t).filter((t: any) => !t.taskType).map((t: any) => t.title)).toEqual(["Wrap up"]);
    expect(storageMock.updateTask.mock.calls.map(([id, p]: any[]) => [id, Object.keys(p)])).toEqual([[70, ["scheduledDate", "scheduledTime", "scheduledEndTime"]]]);
    expect(json.tasksCreated).toBe(2);
  });

  it("redeploy : les posts à venir retrouvent leurs tâches de production manquantes", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "active" }));
    storageMock.getContent.mockResolvedValue([
      { id: 40, title: "Mon post", postFormat: "feed_image", contentType: "post", autoPost: false, campaignId: 3, projectId: 9,
        scheduledFor: new Date("2026-10-16T11:00:00"), publishedAt: null, postStatus: "pending", contentStatus: "idea" },
      { id: 41, title: "Publié", postFormat: "feed_image", contentType: "post", autoPost: false, campaignId: 3, projectId: 9,
        scheduledFor: new Date("2026-10-15T11:00:00"), publishedAt: new Date(), postStatus: "posted", contentStatus: "published" },
    ] as any);
    storageMock.getPostsEntre.mockImplementation(async () => (await storageMock.getContent()) as any);
    const res = await call("redeploy");
    const json: any = await res.json();
    expect(res.status).toBe(200);
    expect(storageMock.getContent).toHaveBeenCalledWith("user-1", expect.any(Number), undefined, 3);
    // Post du vendredi 16 (mercredi 14 indisponible) : atelier lundi 12, validation mardi 13.
    expect(tachesProduction()).toEqual([]);
    expect(titresAtelier()).toEqual([
      "2026-10-12 Atelier contenu — semaine du 12 oct.",
      "2026-10-13 Valider la semaine — 12 oct.",
    ]);
    expect(json.tasksCreated).toBe(4);
    expect(storageMock.checkSlotAvailability).not.toHaveBeenCalled();
  });

  it("resume : placement partagé (plus de copie en ligne), production des posts restants, sans prospection", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "paused", pauseNote: null }));
    storageMock.getContent.mockResolvedValue([
      { id: 40, title: "Mon post", postFormat: "carousel", contentType: "carousel", autoPost: false, campaignId: 3, projectId: 9,
        scheduledFor: new Date("2026-10-16T11:00:00"), publishedAt: null, postStatus: "pending", contentStatus: "idea" },
    ] as any);
    storageMock.getTasksForContents.mockResolvedValue([
      { contentId: 40, title: "Structurer le carrousel — Mon post", completed: true },
    ]);
    storageMock.getPostsEntre.mockImplementation(async () => (await storageMock.getContent()) as any);
    const res = await call("resume");
    const json: any = await res.json();
    expect(res.status).toBe(200);
    const toutes = storageMock.createTask.mock.calls.map(([t]: any[]) => t);
    // Une étape déjà faite (et plus aucune d'écran à faire) : le post rejoint l'atelier de sa semaine.
    expect(toutes.filter((t: any) => t.contentId === 40)).toEqual([]);
    expect(titresAtelier()).toEqual([
      "2026-10-12 Atelier contenu — semaine du 12 oct.",
      "2026-10-13 Valider la semaine — 12 oct.",
    ]);
    expect(toutes.filter((t: any) => !t.taskType).map((t: any) => t.title)).toEqual(["Plan review", "Wrap up"]);
    expect(toutes.some((t: any) => /prospect|DM|Write|Publish|Script/.test(t.title))).toBe(false);
    expect(json.tasksCreated).toBe(4);
    expect(storageMock.createContent).not.toHaveBeenCalled();
    expect(storageMock.checkSlotAvailability).toHaveBeenCalled();
  });

  it("resume et redeploy : une tâche déjà faite (ou encore dans l'agenda) n'est pas recréée", async () => {
    for (const route of ["resume", "redeploy"]) {
      storageMock.createTask.mockClear();
      storageMock.getCampaign.mockResolvedValue(campagne({ status: "paused", pauseNote: null, generatedTasks: [task("Plan review", 1), task("Bilan", 1), task("Bilan", 2), task("Wrap up", 2)] }));
      storageMock.getTasks.mockResolvedValueOnce([
        { id: 70, title: "Plan review", completed: true }, { id: 71, title: "Bilan ", completed: true },
      ]);
      await call(route);
      expect(storageMock.getTasks, route).toHaveBeenLastCalledWith("user-1", undefined, undefined, 3);
      // Deux « Bilan » au plan, un seul fait : l'autre reste à placer.
      expect(storageMock.createTask.mock.calls.map(([t]: any[]) => t).filter((t: any) => !t.taskType).map((t: any) => t.title), route).toEqual(["Bilan", "Wrap up"]);
    }
  });

  it("resume avec une note : la réponse de l'IA entourée de balises est lue (la consigne n'est pas perdue en silence)", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "paused", pauseNote: "Retire la revue" }));
    claudeMock.callClaudeWithContext.mockResolvedValue("Voici :\n```json\n" + JSON.stringify([task("Wrap up", 2)]) + "\n```");
    await call("resume");
    const ecrit = storageMock.updateCampaign.mock.calls.map((c: any[]) => c[2]).find((d: any) => d.generatedTasks);
    expect(ecrit.generatedTasks.map((t: any) => t.title)).toEqual(["Wrap up"]);
    // Le plan a changé : les anciennes tâches du plan ne reviennent pas en plus des nouvelles.
    expect(rangement.rendrePause).toHaveBeenCalledWith("user-1", 3, { planReecrit: true, auMoins: 0 });
  });

  it("resume avec « Décaler de 2 semaines » : appliqué aux posts et au plan, sans appel à l'IA", async () => {
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "paused", startDate: "2026-10-05", pauseNote: "Décaler de 2 semaines", contentPlan: [piece("Week 2", "x1")] }));
    const json: any = await (await call("resume")).json();
    expect(claudeMock.callClaudeWithContext).not.toHaveBeenCalled();
    expect(rangement.rendrePause).toHaveBeenCalledWith("user-1", 3, { planReecrit: false, auMoins: 2 });
    // La Week 2 (12 oct.) passe à la semaine du 26, et aucune tâche du plan n'est posée avant.
    const avecDebut = storageMock.updateCampaign.mock.calls.map((c: any[]) => c[2]).find((d: any) => d.startDate);
    expect(avecDebut.contentPlan.map((p: any) => p.week)).toEqual(["Week 3"]);
    const jours = storageMock.createTask.mock.calls.map(([t]: any[]) => t).filter((t: any) => t.contentId == null && t.campaignId === 3).map((t: any) => t.scheduledDate);
    expect(jours.length).toBeGreaterThan(0);
    expect(jours.every((j: string) => j >= "2026-10-26")).toBe(true);
    expect(json.semaines).toBe(2);
  });

  it("resume avec une note : une tâche réécrite qui ferait avancer un jalon verrouillé n'est pas gardée", async () => {
    const { marquer } = await import("./services/marques-jalons");
    storageMock.getCampaign.mockResolvedValue(campagne({ status: "paused", pauseNote: "Prépare aussi les inscriptions" }));
    claudeMock.callClaudeWithContext.mockResolvedValue(JSON.stringify([task("Plan review", 1), task("Ouvrir les inscriptions", 1)]));
    gardeJalons.marquerTachesDesJalonsVerrouilles.mockImplementationOnce(async (ts: any[]) => { marquer(ts[1]); return 1; });
    await call("resume");
    expect(gardeJalons.marquerTachesDesJalonsVerrouilles.mock.calls[0][1]).toBe("user-1");
    const ecrit = storageMock.updateCampaign.mock.calls.map((c: any[]) => c[2]).find((d: any) => d.generatedTasks);
    expect(ecrit.generatedTasks.map((t: any) => t.title)).toEqual(["Plan review"]);
  });
});

