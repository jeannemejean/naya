import { describe, it, expect, vi } from "vitest";
import { rangerLeMatin, type DepsRangement } from "./rangement";
import { annulerReprise } from "../reprise/index";

const AUJ = "2026-12-07"; // lundi
const DEMAIN = "2026-12-08";
const MATIN = new Date("2026-12-07T08:00:00Z"); // 9 h à Paris
const APREM = new Date("2026-12-07T13:00:00Z"); // 14 h à Paris
const OUVRES = ["2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-14", "2026-12-15"];

function base(taches: any[], profil: any = { prospection: "matin", creation: "apres_midi" }, aretes: { taskId: number; dependsOnTaskId: number }[] = []) {
  const t = new Map<number, any>(taches.map((x) => [x.id, {
    completed: false, archivedAt: null, schedulingMode: "flexible", ritualId: null, contentId: null, source: "generated",
    type: "planning", taskEnergyType: null, estimatedDuration: 30, scheduledEndTime: null, actionData: {}, critique: false,
    workflowGroup: null, priority: 2, dueDate: null, title: `t${x.id}`, userId: "u", ...x,
  }]));
  const journal: any[] = [];
  const fix = vi.fn(async () => 0);
  const deps: DepsRangement = {
    profil: async () => profil,
    prefs: async () => ({ debut: 540, fin: 1080, dejeunerDebut: 720, dejeunerFin: 780, dejeuner: true, respiration: 0 }),
    joursOuvres: async (_u, depuis, n) => OUVRES.filter((j) => j >= depuis).slice(0, n),
    agenda: async () => [],
    taches: async (_u, a, b) => [...t.values()].filter((x) => !x.archivedAt && x.scheduledDate >= a && x.scheduledDate <= b).map((x) => ({ ...x })),
    deplacer: async (id, p) => { t.set(id, { ...t.get(id), ...p }); },
    journal: async (l) => { journal.push(...l.map((x, i) => ({ ...x, id: journal.length + i + 1, annuleeAt: null }))); },
    fixOverlappingTasks: fix,
    dependances: async () => aretes,
  };
  const annulation = {
    getReprise: async (id: number) => journal.find((l) => l.id === id),
    marquerRepriseAnnulee: async (id: number) => { journal.find((l) => l.id === id).annuleeAt = new Date(); },
    getTask: async (id: number) => t.get(id),
    updateTask: async (id: number, p: any) => { t.set(id, { ...t.get(id), ...p }); return t.get(id); },
    fixOverlappingTasks: async () => 0,
  };
  return { deps, t, journal, fix, annulation };
}

describe("rangerLeMatin", () => {
  it("la prospection de l'après-midi passe le matin, avec une ligne annulable", async () => {
    const { deps, t, journal, fix } = base([{ id: 1, taskEnergyType: "social", scheduledDate: DEMAIN, scheduledTime: "15:00" }]);
    expect((await rangerLeMatin("u", MATIN, deps)).deplacees).toBe(1);
    expect(t.get(1)).toMatchObject({ scheduledTime: "09:00", scheduledEndTime: "09:30" });
    expect(journal).toHaveLength(1);
    expect(journal[0]).toMatchObject({ action: "moment", taskId: 1, avant: { scheduledTime: "15:00" }, apres: { scheduledTime: "09:00" } });
    expect(fix).toHaveBeenCalledTimes(1);
  });

  it("heure choisie, créneau régulier, étape de post, tâche faite : jamais déplacés", async () => {
    const commun = { taskEnergyType: "creative", scheduledDate: DEMAIN, scheduledTime: "09:00" };
    const { deps, t } = base([
      { id: 1, ...commun, actionData: { heureChoisie: DEMAIN } },
      { id: 2, ...commun, scheduledTime: "09:30", schedulingMode: "fixed", ritualId: 4 },
      { id: 3, ...commun, scheduledTime: "10:00", contentId: 9 },
      { id: 4, ...commun, scheduledTime: "10:30", completed: true },
    ]);
    await rangerLeMatin("u", MATIN, deps);
    expect([1, 2, 3, 4].map((i) => t.get(i).scheduledTime)).toEqual(["09:00", "09:30", "10:00", "10:30"]);
  });

  it("aujourd'hui à 14 h : une tâche de 10 h non faite n'est pas rangée", async () => {
    const { deps, t } = base([{ id: 1, taskEnergyType: "creative", scheduledDate: AUJ, scheduledTime: "10:00" }]);
    await rangerLeMatin("u", APREM, deps);
    expect(t.get(1).scheduledTime).toBe("10:00");
  });

  it("second passage : rien ne bouge, aucune ligne", async () => {
    const { deps, journal } = base([
      { id: 1, taskEnergyType: "social", scheduledDate: DEMAIN, scheduledTime: "15:00" },
      { id: 2, taskEnergyType: "creative", scheduledDate: DEMAIN, scheduledTime: "09:00" },
    ]);
    await rangerLeMatin("u", MATIN, deps);
    const n = journal.length;
    expect((await rangerLeMatin("u", MATIN, deps)).deplacees).toBe(0);
    expect(journal).toHaveLength(n);
  });

  it("à rang égal, l'ordre ne dépend pas de l'ordre de lecture (sinon deux tâches s'échangent chaque matin)", async () => {
    const a = { id: 1, taskEnergyType: "deep_work", scheduledDate: DEMAIN, scheduledTime: "11:00" };
    const b = { id: 2, taskEnergyType: "deep_work", scheduledDate: DEMAIN, scheduledTime: "10:00" };
    const x = base([a, b]), y = base([b, a]);
    await rangerLeMatin("u", MATIN, x.deps); await rangerLeMatin("u", MATIN, y.deps);
    expect([x.t.get(1).scheduledTime, x.t.get(2).scheduledTime]).toEqual([y.t.get(1).scheduledTime, y.t.get(2).scheduledTime]);
  });

  it("respiration après une tâche flexible que le rangement ne touche pas, comme le re-tassage", async () => {
    const { deps, t } = base([
      { id: 1, source: "relance_prospect", scheduledDate: DEMAIN, scheduledTime: "09:00", scheduledEndTime: "09:30" },
      { id: 2, taskEnergyType: "social", scheduledDate: DEMAIN, scheduledTime: "15:00" },
    ]);
    deps.prefs = async () => ({ debut: 540, fin: 1080, dejeunerDebut: 720, dejeunerFin: 780, dejeuner: true, respiration: 10 });
    await rangerLeMatin("u", MATIN, deps);
    expect(t.get(2).scheduledTime).toBe("09:40");
  });

  it("l'épingle ne vaut que pour le jour choisi : déplacée par Naya un autre jour, la tâche se range de nouveau", async () => {
    const { deps, t } = base([{ id: 1, taskEnergyType: "social", scheduledDate: DEMAIN, scheduledTime: "15:00", actionData: { heureChoisie: AUJ } }]);
    await rangerLeMatin("u", MATIN, deps);
    expect(t.get(1).scheduledTime).toBe("09:00");
  });

  it("une tâche liée par « doit exister avant » à une autre tâche ouverte n'est pas rangée", async () => {
    const { deps, t } = base([
      { id: 1, taskEnergyType: "creative", scheduledDate: DEMAIN, scheduledTime: "09:00" },
      { id: 2, taskEnergyType: "social", scheduledDate: DEMAIN, scheduledTime: "15:00" },
    ], undefined, [{ taskId: 2, dependsOnTaskId: 1 }]);
    await rangerLeMatin("u", MATIN, deps);
    expect([t.get(1).scheduledTime, t.get(2).scheduledTime]).toEqual(["09:00", "15:00"]);
  });

  const occ = (id: number) => ({ id, source: "plan_rebours", scheduledDate: DEMAIN, scheduledTime: null, actionData: { planId: 1, noeud: "engagement", cle: `engagement|${DEMAIN}` } });

  it("profil jamais demandé : pas de moments, mais l'équilibre tourne", async () => {
    const { deps, t } = base([{ id: 1, taskEnergyType: "creative", scheduledDate: DEMAIN, scheduledTime: "09:00" }, occ(2), occ(3), occ(4)], null);
    await rangerLeMatin("u", MATIN, deps);
    expect(t.get(1).scheduledTime).toBe("09:00");
    expect([2, 3, 4].map((i) => t.get(i).scheduledDate)).toEqual(["2026-12-08", "2026-12-09", "2026-12-10"]);
  });

  it("une occurrence liée, ou faite, compte comme fixe et n'est pas déplacée", async () => {
    const { deps, t } = base([occ(2), { ...occ(3), completed: true }, occ(4)], null, [{ taskId: 4, dependsOnTaskId: 99 }, { taskId: 99, dependsOnTaskId: 4 }]);
    await rangerLeMatin("u", MATIN, deps);
    expect(t.get(3).scheduledDate).toBe(DEMAIN);
    expect(t.get(2).scheduledDate).toBe("2026-12-09");
  });

  it("équilibre : trois occurrences le même jour sont réparties, avec une ligne chacune déplacée", async () => {
    const { deps, journal } = base([occ(2), occ(3), occ(4)]);
    await rangerLeMatin("u", MATIN, deps);
    expect(journal.filter((l) => l.action === "equilibre").map((l) => l.taskId)).toEqual([3, 4]);
    expect(journal.find((l) => l.taskId === 3).raison).toMatch(/mercredi 9 décembre/);
  });

  it("annuler un rangement remet l'heure et l'épingle ; le lendemain, il ne bouge plus", async () => {
    const { deps, t, journal, annulation } = base([{ id: 1, taskEnergyType: "social", scheduledDate: DEMAIN, scheduledTime: "15:00" }]);
    await rangerLeMatin("u", MATIN, deps);
    expect(await annulerReprise(annulation as any, "u", journal[0].id, AUJ)).toBe(true);
    expect(t.get(1)).toMatchObject({ scheduledTime: "15:00", actionData: { heureChoisie: DEMAIN } });
    await rangerLeMatin("u", MATIN, deps);
    expect(t.get(1).scheduledTime).toBe("15:00");
  });

  it("annuler un équilibre remet le jour et l'épingle", async () => {
    const { deps, t, journal, annulation } = base([occ(2), occ(3), occ(4)], null);
    await rangerLeMatin("u", MATIN, deps);
    const l = journal.find((x) => x.taskId === 4);
    expect(await annulerReprise(annulation as any, "u", l.id, AUJ)).toBe(true);
    expect(t.get(4)).toMatchObject({ scheduledDate: DEMAIN, actionData: { jourChoisi: DEMAIN } });
    await rangerLeMatin("u", MATIN, deps);
    expect(t.get(4).scheduledDate).toBe(DEMAIN);
  });

  it("annuler une place laissée à un objectif : la tâche revient à son jour et n'en bouge plus", async () => {
    const { t, journal, annulation } = base([{ id: 9, scheduledDate: DEMAIN, scheduledTime: null, actionData: { cedeLaPlace: AUJ } }]);
    journal.push({ id: 90, userId: "u", lot: "place-x", taskId: 9, action: "cede_place", raison: "", annuleeAt: null,
      avant: { title: "t9", scheduledDate: AUJ, scheduledTime: "14:00" }, apres: { scheduledDate: DEMAIN } });
    expect(await annulerReprise(annulation as any, "u", 90, AUJ)).toBe(true);
    expect(t.get(9)).toMatchObject({ scheduledDate: AUJ, actionData: { jourChoisi: AUJ } });
  });
});

it("demi-journée : le rangement du matin ne pose rien l'après-midi de ce jour-là", async () => {
  const { deps, t } = base([
    { id: 1, taskEnergyType: "creative", scheduledDate: AUJ, scheduledTime: "10:00" },
    { id: 2, taskEnergyType: "creative", scheduledDate: DEMAIN, scheduledTime: "10:00" },
  ]);
  const pleine = deps.prefs;
  deps.prefs = async (u, jour) => ({ ...(await pleine(u, jour)), ...(jour === AUJ ? { fin: 720 } : {}) });
  await rangerLeMatin("u", MATIN, deps);
  expect(t.get(1).scheduledTime < "12:00").toBe(true);
  expect(t.get(2).scheduledTime >= "13:00").toBe(true);
});
