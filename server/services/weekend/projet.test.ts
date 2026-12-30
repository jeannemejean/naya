import { describe, expect, it, vi } from "vitest";
vi.mock("../projets/pause-deps", () => ({ depsPause: {} }));
import { mettreEnPause, reprendreProjet, type DepsPause } from "../projets/pause";
import { allumer, apercu, confier, eteindre, prepareEnSemaine, refuser, type DepsProjetWeekend } from "./projet";

const VEN = new Date("2027-01-08T15:00:00.123Z");
const U = "u1", CUISINE = 18;
const ouvre = (j: string) => ![0, 6].includes(new Date(`${j}T12:00:00Z`).getUTCDay());

/** Un projet en mémoire. Une transaction qui échoue rend l'état d'avant ; elles passent une à la fois, comme sous verrou. */
function base() {
  const t = (id: number, source: string, plus = {}) => ({ id, userId: U, projectId: CUISINE, title: `T${id}`, source, taskType: "generic", contentId: null, ritualId: null, completed: false, archivedAt: null as Date | null, scheduledDate: "2027-01-12", scheduledTime: "09:00", scheduledEndTime: "09:30", actionData: null, ...plus });
  const monde: any = {
    projets: [{ id: CUISINE, userId: U, projectStatus: "active", pause: null, seFaitLeWeekend: false, weekendMemoire: null }, { id: 9, userId: "autre", projectStatus: "active", pause: null, seFaitLeWeekend: false, weekendMemoire: null }],
    taches: [
      t(1, "generated"), t(2, "auto", { scheduledDate: "2027-01-07" }), t(3, "ritual", { ritualId: 30 }), t(4, "manual"), t(5, "campaign", { contentId: 77 }),
      t(6, "vie_perso"), t(7, "auto", { completed: true }), t(8, "generated", { projectId: 9, userId: "autre" }), t(9, "auto", { projectId: 21 }), t(10, "auto", { actionData: { origine: "manual" } }),
    ],
    rituels: [
      { id: 30, userId: U, projectId: CUISINE, title: "Écriture", days: "tue", startTime: "09:00", active: true },
      { id: 31, userId: U, projectId: CUISINE, title: "Tournage", days: "sat", startTime: "10:00", active: true },
      { id: 32, userId: U, projectId: CUISINE, title: "Ancien", days: "mon", startTime: "10:00", active: false },
      { id: 33, userId: U, projectId: 21, title: "Autre projet", days: "mon", startTime: "10:00", active: true },
    ],
  };
  let maintenant = VEN, file: Promise<unknown> = Promise.resolve();
  const panne = { arreter: false };
  const ordre: string[] = [];
  const du = (l: any[], userId: string, projectId: number) => l.filter((x) => x.userId === userId && x.projectId === projectId);
  const d: DepsProjetWeekend = {
    projet: async (u, id) => { const p = monde.projets.find((x: any) => x.id === id && x.userId === u); return p && structuredClone(p); },
    tachesOuvertes: async (u, p) => structuredClone(du(monde.taches, u, p).filter((x) => !x.completed && !x.archivedAt)),
    rituelsActifs: async (u, p) => structuredClone(du(monde.rituels, u, p).filter((x) => x.active)),
    ecrire: async (u, id, patch) => { ordre.push("memoire"); Object.assign(monde.projets.find((x: any) => x.id === id && x.userId === u), structuredClone(patch)); },
    ranger: async (u, ids, le) => { ordre.push("ranger"); for (const x of monde.taches) if (x.userId === u && ids.includes(x.id) && !x.completed && !x.archivedAt) x.archivedAt = le; },
    marquer: async (u, ids, le) => { for (const x of monde.taches) if (x.userId === u && ids.includes(x.id) && !x.completed && x.archivedAt) x.archivedAt = le; },
    arreterRituels: async (u, ids) => { if (panne.arreter) throw new Error("base"); for (const r of monde.rituels) if (r.userId === u && ids.includes(r.id)) r.active = false; },
    rangees: async (u, ids, le) => structuredClone(monde.taches.filter((x: any) => x.userId === u && ids.includes(x.id) && !x.completed && x.archivedAt?.getTime() === le.getTime())),
    joursDesRituels: async (u, ids) => monde.taches.filter((x: any) => x.userId === u && ids.includes(x.ritualId)).map((x: any) => ({ ritualId: x.ritualId, jour: x.scheduledDate })),
    remettre: async (u, id, patch) => {
      const x = monde.taches.find((y: any) => y.id === id && y.userId === u);
      const jour = patch.scheduledDate ?? x.scheduledDate;
      if (x.ritualId != null && monde.taches.some((y: any) => y !== x && y.ritualId === x.ritualId && y.scheduledDate === jour)) throw new Error("tasks_ritual_date_uq");
      Object.assign(x, patch);
    },
    relancerRituels: async (u, ids) => { for (const r of monde.rituels) if (r.userId === u && ids.includes(r.id)) r.active = true; },
    transaction: (faire) => {
      const suite = file.then(async () => {
        const avant = structuredClone(monde);
        try { return await faire(d); } catch (e) { Object.assign(monde, avant); throw e; }
      });
      file = suite.catch(() => {});
      return suite as any;
    },
    joursTravailles: async () => ouvre,
    replacer: vi.fn(async () => {}),
    projetCuisine: (u) => (u === U ? CUISINE : null),
    maintenant: () => maintenant,
  };
  const pause: DepsPause = {
    projet: async (u, id) => d.projet(u, id) as any,
    tachesOuvertes: async (u, p) => d.tachesOuvertes(u, p) as any,
    archivees: async (u, ids) => structuredClone(monde.taches.filter((x: any) => x.userId === u && ids.includes(x.id) && x.archivedAt && !x.completed)),
    ecrireTache: async (id, p) => { await d.remettre(U, id, p as any); },
    joursDesRituels: d.joursDesRituels,
    campagnes: async () => [], changerCampagne: async () => {}, postsProgrammes: async () => 0,
    ecrire: async (u, id, p) => { await d.ecrire(u, id, p as any); },
    confierAuWeekend: (u, id, ids) => confier(u, id, ids, d),
    joursTravailles: async () => ouvre, replacer: async () => {},
  };
  return {
    d, pause, monde, panne, ordre, le: (x: Date) => { maintenant = x; },
    projet: () => monde.projets[0], tache: (id: number) => monde.taches.find((x: any) => x.id === id), rituel: (id: number) => monde.rituels.find((x: any) => x.id === id),
    rangees: () => monde.taches.filter((x: any) => x.archivedAt).map((x: any) => x.id),
  };
}

it("prepareEnSemaine : ni en pause, ni le week-end", () => {
  expect([{ projectStatus: "active" }, { projectStatus: null, seFaitLeWeekend: null }, { projectStatus: "paused" }, { projectStatus: "active", seFaitLeWeekend: true }].map(prepareEnSemaine)).toEqual([true, true, false, false]);
});

describe("apercu", () => {
  it("la liste exacte de ce qui serait rangé, et la proposition pour le projet de cuisine", async () => {
    const b = base();
    expect(await apercu(U, CUISINE, b.d)).toEqual({
      proposer: true, taches: [1, 2, 3].map((id) => ({ id, titre: `T${id}` })),
      rituels: [{ id: 30, titre: "Écriture", jours: "tue", heure: "09:00" }, { id: 31, titre: "Tournage", jours: "sat", heure: "10:00" }],
    });
    expect(b.ordre).toEqual([]);
  });
  it("pas de proposition : autre projet, déjà allumé, refusé, rien à ranger, sans l'option", async () => {
    const b = base();
    b.d.projetCuisine = () => 21;
    expect((await apercu(U, CUISINE, b.d)).proposer).toBe(false);
    b.d.projetCuisine = () => null;
    expect((await apercu(U, CUISINE, b.d)).proposer).toBe(false);
    b.d.projetCuisine = () => CUISINE;
    b.projet().seFaitLeWeekend = true;
    expect((await apercu(U, CUISINE, b.d)).proposer).toBe(false);
    const c = base();
    expect(await refuser(U, CUISINE, c.d)).toEqual({ ok: true });
    expect((await apercu(U, CUISINE, c.d))).toMatchObject({ proposer: false, taches: [{ id: 1 }, { id: 2 }, { id: 3 }] });
    expect(c.rangees()).toEqual([]);
    expect(c.projet().seFaitLeWeekend).toBe(false);
    const v = base();
    v.monde.taches = []; v.monde.rituels = [];
    expect(await apercu(U, CUISINE, v.d)).toEqual({ proposer: false, taches: [], rituels: [] });
  });
});

describe("allumer", () => {
  it("range ce que Naya a inventé, arrête les créneaux ; à elle, un post, la vie perso et le fait restent", async () => {
    const b = base();
    expect(await allumer(U, CUISINE, b.d)).toEqual({ ok: true });
    expect(b.rangees()).toEqual([1, 2, 3]);
    expect(b.monde.rituels.filter((r: any) => r.active).map((r: any) => r.id)).toEqual([33]);
    expect(b.projet()).toMatchObject({ seFaitLeWeekend: true, weekendMemoire: { propose: true, taches: [1, 2, 3], rituels: [30, 31], le: VEN.toISOString() } });
    expect(b.ordre).toEqual(["memoire", "ranger"]);
    expect(b.monde.taches).toHaveLength(10);
  });
  it("deux fois, ou deux appels ensemble : la mémoire du premier reste", async () => {
    const b = base();
    expect(await Promise.all([allumer(U, CUISINE, b.d), allumer(U, CUISINE, b.d)])).toEqual([{ ok: true }, { ok: true }]);
    b.le(new Date("2027-01-09T10:00:00Z"));
    await allumer(U, CUISINE, b.d);
    expect(b.projet().weekendMemoire).toEqual({ propose: true, taches: [1, 2, 3], rituels: [30, 31], le: VEN.toISOString() });
    expect(b.ordre).toEqual(["memoire", "ranger"]);
  });
  it("panne au milieu : rien n'est fait, et recommencer marche", async () => {
    const b = base();
    b.panne.arreter = true;
    await expect(allumer(U, CUISINE, b.d)).rejects.toThrow("base");
    expect(b.projet()).toMatchObject({ seFaitLeWeekend: false, weekendMemoire: null });
    expect(b.rangees()).toEqual([]);
    b.panne.arreter = false;
    await allumer(U, CUISINE, b.d);
    expect(b.projet().weekendMemoire.taches).toEqual([1, 2, 3]);
  });
});

describe("eteindre", () => {
  const MAR = new Date("2027-01-12T09:00:00Z"); // quatre jours après
  it("rend les mêmes tâches et créneaux ; un jour passé avance comme au retour d'une pause", async () => {
    const b = base();
    await allumer(U, CUISINE, b.d);
    b.le(MAR);
    expect(await eteindre(U, CUISINE, b.d)).toEqual({ ok: true });
    expect(b.rangees()).toEqual([]);
    expect(b.tache(1)).toMatchObject({ scheduledDate: "2027-01-12", scheduledTime: "09:00" });
    expect(b.tache(2)).toMatchObject({ scheduledDate: "2027-01-12", scheduledTime: null, scheduledEndTime: null }); // 7 + 4 = lundi 11, déjà passé
    expect(b.monde.rituels.filter((r: any) => r.active).map((r: any) => r.id)).toEqual([30, 31, 33]);
    expect(b.projet()).toMatchObject({ seFaitLeWeekend: false, weekendMemoire: { propose: true, taches: [], rituels: [], le: null } });
    expect(b.d.replacer).toHaveBeenCalledWith(U, "2027-01-12");
    expect((await apercu(U, CUISINE, b.d)).proposer).toBe(false);
  });
  it("cochée, ressortie, rangée à la main ou supprimée entre-temps : pas touchée", async () => {
    const b = base();
    await allumer(U, CUISINE, b.d);
    Object.assign(b.tache(1), { completed: true });
    Object.assign(b.tache(2), { archivedAt: null, scheduledDate: "2027-01-08" });
    const aLaMain = new Date("2027-01-09T10:00:00Z");
    Object.assign(b.tache(3), { archivedAt: aLaMain });
    b.le(MAR);
    await eteindre(U, CUISINE, b.d);
    expect(b.tache(1).archivedAt).toEqual(VEN);
    expect(b.tache(2).scheduledDate).toBe("2027-01-08");
    expect(b.tache(3).archivedAt).toEqual(aLaMain);
    const c = base();
    await allumer(U, CUISINE, c.d);
    c.monde.taches = c.monde.taches.filter((x: any) => x.id !== 1);
    expect(await eteindre(U, CUISINE, c.d)).toEqual({ ok: true });
    expect(c.rangees()).toEqual([]);
  });
  it("un créneau retiré de la mémoire (elle l'a arrêté elle-même) reste arrêté", async () => {
    const b = base();
    await allumer(U, CUISINE, b.d);
    b.projet().weekendMemoire.rituels = [30];
    await eteindre(U, CUISINE, b.d);
    expect([b.rituel(30).active, b.rituel(31).active, b.rituel(32).active]).toEqual([true, false, false]);
  });
  it("deux occurrences passées du même créneau ne retombent jamais sur le même jour", async () => {
    const b = base();
    Object.assign(b.tache(3), { scheduledDate: "2027-01-06" });
    b.monde.taches.push({ ...b.tache(3), id: 12, scheduledDate: "2027-01-07" }, { ...b.tache(3), id: 13, scheduledDate: "2027-01-13", completed: true });
    await allumer(U, CUISINE, b.d);
    b.le(MAR);
    expect(await eteindre(U, CUISINE, b.d)).toEqual({ ok: true });
    expect([b.tache(3).scheduledDate, b.tache(12).scheduledDate]).toEqual(["2027-01-12", "2027-01-14"]);
  });
  it("jamais allumé, ou deux fois : rien ne bouge", async () => {
    const b = base();
    expect(await eteindre(U, CUISINE, b.d)).toEqual({ ok: true });
    expect(b.ordre).toEqual([]);
    expect(b.d.replacer).not.toHaveBeenCalled();
  });
  it("le rangement du planning en échec n'annule pas le retour", async () => {
    const b = base();
    const erreur = vi.spyOn(console, "error").mockImplementation(() => {});
    await allumer(U, CUISINE, b.d);
    b.d.replacer = async () => { throw new Error("agenda\nparams: Léa"); };
    expect(await eteindre(U, CUISINE, b.d)).toEqual({ ok: true });
    expect(b.projet().seFaitLeWeekend).toBe(false);
    expect(erreur.mock.calls.flat().join(" ")).toContain("agenda");
    expect(erreur.mock.calls.flat().join(" ")).not.toContain("Léa");
    erreur.mockRestore();
  });
});

it("projet d'une autre personne : introuvable, rien n'est écrit", async () => {
  const b = base(), avant = structuredClone(b.monde);
  for (const f of [allumer, eteindre, refuser]) expect(await f(U, 9, b.d)).toEqual({ ok: false, erreur: "introuvable" });
  expect(await apercu(U, 9, b.d)).toEqual({ proposer: false, taches: [], rituels: [] });
  expect(b.monde).toEqual(avant);
});

// La pause range aussi le travail d'un post (tâche 5), le week-end non : c'est la règle d'avant.
describe("avec la pause du projet", () => {
  const LUN = new Date("2027-01-11T09:00:00Z"), MAR = new Date("2027-01-12T09:00:00Z");
  const reprendre = (b: ReturnType<typeof base>, quand = LUN) => reprendreProjet(U, CUISINE, { campagnes: false }, quand, b.pause);
  const nouvelle = (b: ReturnType<typeof base>) => b.monde.taches.push({ ...b.tache(1), id: 20, archivedAt: null });
  /** Tout est revenu, une seule fois, jamais dans le passé, et plus rien n'est retenu. */
  const toutRevenu = (b: ReturnType<typeof base>) => {
    expect(b.rangees()).toEqual([]);
    expect(b.monde.taches.filter((x: any) => x.projectId === CUISINE && !x.completed && x.scheduledDate < "2027-01-11")).toEqual([]);
    expect(b.projet()).toMatchObject({ projectStatus: "active", pause: null, seFaitLeWeekend: false, weekendMemoire: { taches: [], rituels: [], le: null } });
    expect([b.rituel(30).active, b.rituel(31).active, b.rituel(32).active]).toEqual([true, true, false]);
  };

  it("week-end, pause, week-end éteint : rien ne se rouvre sur un projet en pause, la pause rend tout", async () => {
    const b = base();
    await allumer(U, CUISINE, b.d);
    nouvelle(b);
    await mettreEnPause(U, CUISINE, LUN, b.pause);
    expect(b.rangees()).toEqual([1, 2, 3, 5, 20]);
    b.le(MAR);
    expect(await eteindre(U, CUISINE, b.d)).toEqual({ ok: true });
    expect(b.rangees()).toEqual([1, 2, 3, 5, 20]);
    expect(b.projet()).toMatchObject({ projectStatus: "paused", seFaitLeWeekend: false, weekendMemoire: { taches: [], le: null }, pause: { depuis: "2027-01-11" } });
    expect([...b.projet().pause.taches].sort((x: number, y: number) => x - y)).toEqual([1, 2, 3, 5, 20]);
    expect(b.d.replacer).not.toHaveBeenCalled();
    expect(await reprendre(b, MAR)).toMatchObject({ taches: 5 });
    toutRevenu(b);
  });
  it("week-end, pause, reprise : le projet du week-end ne se rouvre pas ; l'éteindre rend tout", async () => {
    const b = base();
    await allumer(U, CUISINE, b.d);
    nouvelle(b);
    await mettreEnPause(U, CUISINE, LUN, b.pause);
    expect(await reprendre(b)).toMatchObject({ taches: 1 }); // le travail du post
    expect(b.rangees()).toEqual([1, 2, 3, 20]);
    expect(b.projet()).toMatchObject({ projectStatus: "active", pause: null, seFaitLeWeekend: true, weekendMemoire: { taches: [1, 2, 3, 20], le: VEN.toISOString() } });
    b.le(MAR);
    await eteindre(U, CUISINE, b.d);
    toutRevenu(b);
  });
  it("pause, week-end, reprise : les tâches passent au week-end, qui les rend", async () => {
    const b = base();
    await mettreEnPause(U, CUISINE, LUN, b.pause);
    await allumer(U, CUISINE, b.d);
    expect(b.projet().weekendMemoire).toMatchObject({ taches: [], rituels: [30, 31] });
    await reprendre(b);
    expect(b.rangees()).toEqual([1, 2, 3]);
    expect(b.projet().weekendMemoire.taches).toEqual([1, 2, 3]);
    b.le(MAR);
    await eteindre(U, CUISINE, b.d);
    toutRevenu(b);
  });
  it("pause, week-end, week-end éteint : la pause garde tout, puis le rend", async () => {
    const b = base();
    await mettreEnPause(U, CUISINE, LUN, b.pause);
    await allumer(U, CUISINE, b.d);
    await eteindre(U, CUISINE, b.d);
    expect(b.rangees()).toEqual([1, 2, 3, 5]);
    expect(b.projet().projectStatus).toBe("paused");
    await reprendre(b);
    toutRevenu(b);
  });
  it("séances confiées à la pause : la reprise les pose à deux jours différents", async () => {
    const b = base();
    b.monde.taches.push({ ...b.tache(3), id: 12, scheduledDate: "2027-01-19" }); // la 3 : 12 janvier
    await allumer(U, CUISINE, b.d);
    const FEV = new Date("2027-02-01T09:00:00Z");
    await mettreEnPause(U, CUISINE, FEV, b.pause);
    b.le(FEV);
    await eteindre(U, CUISINE, b.d);
    expect(await reprendre(b, new Date("2027-02-02T09:00:00Z"))).toMatchObject({ ok: true });
    expect([b.tache(3).scheduledDate, b.tache(12).scheduledDate].sort()).toEqual(["2027-02-02", "2027-02-03"]);
    toutRevenu(b);
  });
  it("en pause sans liste (ancien statut) : éteindre en ouvre une", async () => {
    const b = base();
    await allumer(U, CUISINE, b.d);
    b.projet().projectStatus = "paused";
    b.le(MAR);
    await eteindre(U, CUISINE, b.d);
    expect(b.projet().pause).toEqual({ depuis: "2027-01-12", taches: [1, 2, 3], campagnes: [] });
  });
  it("cochée ou ressortie entre-temps : ni confiée, ni rendue", async () => {
    const b = base();
    await mettreEnPause(U, CUISINE, LUN, b.pause);
    b.tache(1).completed = true;
    b.tache(2).archivedAt = null;
    await allumer(U, CUISINE, b.d);
    await reprendre(b);
    expect(b.projet().weekendMemoire.taches).toEqual([2, 3]); // 2 : rangée par le week-end lui-même
  });
  it("une tâche de toute la semaine revient avec la reprise, même projet au week-end", async () => {
    const b = base();
    Object.assign(b.tache(1), { taskType: "atelier_contenu" });
    await mettreEnPause(U, CUISINE, LUN, b.pause);
    await allumer(U, CUISINE, b.d);
    await reprendre(b);
    expect(b.rangees()).toEqual([2, 3]);
  });
});

it("les tâches de tous les projets, posées sur celui par défaut, restent : ni aperçu, ni rangement", async () => {
  const b = base();
  const t = (id: number, source: string, taskType = "generic") => b.monde.taches.push({ ...b.tache(1), id, source, taskType });
  t(40, "campaign", "atelier_contenu"); t(41, "campaign", "atelier_validation"); t(42, "fil_cloture"); t(43, "engagement"); t(44, "communaute"); t(45, "campaign");
  expect((await apercu(U, CUISINE, b.d)).taches.map((x) => x.id)).toEqual([1, 2, 3, 45]);
  await allumer(U, CUISINE, b.d);
  expect(b.rangees()).toEqual([1, 2, 3, 45]);
});
