import { beforeEach, describe, expect, it, vi } from "vitest";
import { poserVacances, rendreJour, retirerVacances, seRepete, vacancesDe, type DepsVacances, type TacheVacances } from "./index";
import { estJourDeVacances, joursEntre, periodesVacances, premierJourTravaille, type JourDispo } from "@shared/vacances";

const TOUS = "mon,tue,wed,thu,fri,sat,sun"; // le re-tassage simulé travaille tous les jours
const MAINTENANT = new Date("2026-12-24T17:00:00Z");
const t = (id: number, scheduledDate: string, plus: Partial<TacheVacances> = {}): TacheVacances =>
  ({ id, title: `Tâche ${id}`, source: "auto", completed: false, archivedAt: null, ritualId: null, scheduledDate, scheduledTime: "10:00", scheduledEndTime: "10:45", actionData: null, ...plus });
const levier = (id: number, date: string, title = "Suivi des contacts chauds") =>
  t(id, date, { title, source: "plan_rebours", pourquoi: "Levier du plan : Suivi des contacts chauds", actionData: { cle: `suivi|${date}`, planId: 1 } });

let taches: TacheVacances[], jours: Map<string, JourDispo>, d: DepsVacances;
beforeEach(() => {
  taches = []; jours = new Map();
  const off = (j: string) => { const x = jours.get(j); return !!x && estJourDeVacances(x); };
  d = {
    aujourdhui: () => "2026-12-24",
    jours: async (_u, a, b) => [...jours.values()].filter((j) => j.date >= a && j.date <= b),
    ecrireJours: vi.fn(async (_u, poser, vider) => { for (const j of poser) jours.set(j.date, j); for (const j of vider) jours.delete(j); }),
    premierJourTravaille: async (_u, j) => premierJourTravaille(j, TOUS, periodesVacances([...jours.values()])),
    taches: async (_u, a, b) => taches.filter((x) => !x.archivedAt && x.scheduledDate! >= a && x.scheduledDate! <= b).map((x) => ({ ...x })),
    marquees: async () => taches.filter((x) => (x.actionData as any)?.vacances).map((x) => ({ ...x })),
    modifier: vi.fn(async (_u, id, patch) => { Object.assign(taches.find((x) => x.id === id)!, patch); }),
    // Comme le vrai : ce qui est posé un jour off passe au premier jour ouvert, sans heure.
    retasser: vi.fn(async () => {
      for (const x of taches) {
        if (x.completed || x.archivedAt || x.source === "vie_perso" || x.title.startsWith("Publier —")) continue;
        while (off(x.scheduledDate!)) { x.scheduledDate = joursEntre({ debut: x.scheduledDate!, fin: "2027-12-31" })[1]; x.scheduledTime = null; }
      }
    }),
    reposerRepetitions: vi.fn(async () => {}),
    posts: async () => 2,
    joursDesPosts: async (_u, ids) => new Map(ids.map((id) => [id, "2026-12-30"])),
    seul: async (_u, fn) => ({ valeur: await fn() }),
  };
});
const voir = (id: number) => { const x = taches.find((y) => y.id === id)!; return [x.scheduledDate, x.scheduledTime, !!x.archivedAt]; };
const DEMANDE = { debut: "2026-12-28", fin: "2027-01-01" };

describe("poserVacances", () => {
  it("les tâches passent après le retour ; ce qui se répète est rangé, jamais coché", async () => {
    taches = [t(1, "2026-12-28"), t(2, "2026-12-30", { ritualId: 7 }), levier(3, "2026-12-31"), levier(4, "2026-12-31", "Relancer Adidas"), t(5, "2027-01-05")];
    const r = await poserVacances(d, "u", DEMANDE, MAINTENANT);
    expect(r).toEqual({ ok: true, periodes: [DEMANDE], deplacees: 2, avancees: 0, rangees: 2, posts: 2, echeances: [] });
    expect([1, 2, 3, 4, 5].map(voir)).toEqual([
      ["2027-01-02", null, false], ["2026-12-30", "10:00", true], ["2026-12-31", "10:00", true], ["2027-01-02", null, false], ["2027-01-05", "10:00", false],
    ]);
    expect(taches.every((x) => !x.completed)).toBe(true);
    expect((taches[2].actionData as any).cle).toBe("suivi|2026-12-31"); // le reste d'actionData est gardé
  });

  it("ne touche ni la vie perso, ni « Publier », ni ce qui est fait", async () => {
    taches = [t(1, "2026-12-29", { source: "vie_perso" }), t(2, "2026-12-29", { title: "Publier — Le sapin" }), t(3, "2026-12-29", { completed: true })];
    expect(await poserVacances(d, "u", DEMANDE, MAINTENANT)).toMatchObject({ deplacees: 0, rangees: 0 });
    expect(d.modifier).not.toHaveBeenCalled();
  });

  it("le bilan : ce qui passe avant le départ, et ce qui manquera son échéance", async () => {
    taches = [
      t(1, "2026-12-29", { title: "Devis Adidas", actionData: { echeanceDure: "2026-12-30" } }),
      t(2, "2026-12-29", { title: "Relancer Léa", source: "relance_prospect" }),
      t(3, "2026-12-29", { title: "Déjà en retard", actionData: { echeanceDure: "2026-12-20" } }),
      t(4, "2026-12-29", { title: "Avancée", actionData: { echeanceDure: "2026-12-29" } }),
    ];
    const retasser = d.retasser;
    d.retasser = async (u, j) => { taches[3].scheduledDate = "2026-12-24"; return retasser(u, j); };
    expect(await poserVacances(d, "u", DEMANDE, MAINTENANT)).toMatchObject({ deplacees: 3, avancees: 1, echeances: ["Devis Adidas"] });
  });

  it("une demande refusée ou une reprise en cours : rien n'est écrit", async () => {
    expect(await poserVacances(d, "u", { debut: "2027-01-05", fin: "2027-01-01" }, MAINTENANT)).toEqual({ ok: false, raison: "ordre" });
    d.seul = async () => null;
    expect(await poserVacances(d, "u", DEMANDE, MAINTENANT)).toEqual({ ok: false, raison: "occupe" });
    expect(d.ecrireJours).not.toHaveBeenCalled();
  });
});

describe("retirerVacances", () => {
  it("remet chaque tâche à son jour et à son heure, et ressort ce qui était rangé", async () => {
    taches = [t(1, "2026-12-28"), t(2, "2026-12-30", { ritualId: 7 }), levier(3, "2026-12-31")];
    await poserVacances(d, "u", DEMANDE, MAINTENANT);
    expect(await retirerVacances(d, "u", "2026-12-28", MAINTENANT)).toEqual({ ok: true, periodes: [], deplacees: 1, avancees: 0, rangees: 2, posts: 0, echeances: [] });
    expect(d.reposerRepetitions).toHaveBeenCalledWith("u", DEMANDE, MAINTENANT);
    expect(jours.size).toBe(0);
    expect([1, 2, 3].map(voir)).toEqual([["2026-12-28", "10:00", false], ["2026-12-30", "10:00", false], ["2026-12-31", "10:00", false]]);
    expect(taches.every((x) => !(x.actionData as any)?.vacances)).toBe(true);
  });

  it("prolonger garde la toute première place ; une tâche faite ou rangée entre-temps ne revient pas", async () => {
    taches = [t(1, "2026-12-28"), t(2, "2026-12-28"), t(3, "2026-12-28")];
    await poserVacances(d, "u", DEMANDE, MAINTENANT);
    await poserVacances(d, "u", { debut: "2027-01-02", fin: "2027-01-08" }, MAINTENANT);
    expect(await vacancesDe(d, "u", MAINTENANT)).toEqual([{ debut: "2026-12-28", fin: "2027-01-08" }]);
    taches[1].completed = true; taches[2].archivedAt = new Date();
    await retirerVacances(d, "u", "2026-12-28", MAINTENANT);
    expect(voir(1)).toEqual(["2026-12-28", "10:00", false]);
    expect(voir(2)).toEqual(["2027-01-09", null, false]);
    expect(voir(3)[2]).toBe(true);
  });

  it("une tâche qu'elle a remise ailleurs entre-temps garde son choix", async () => {
    taches = [t(1, "2026-12-28"), t(2, "2026-12-28", { actionData: { jourChoisi: "2026-12-28" } })];
    await poserVacances(d, "u", DEMANDE, MAINTENANT);
    Object.assign(taches[0], { scheduledDate: "2027-01-12", actionData: { ...(taches[0].actionData as any), jourChoisi: "2027-01-12" } });
    expect(await retirerVacances(d, "u", "2026-12-28", MAINTENANT)).toMatchObject({ deplacees: 1 });
    expect(taches.map((x) => x.scheduledDate)).toEqual(["2027-01-12", "2026-12-28"]);
    expect(taches[0].actionData).toEqual({ jourChoisi: "2027-01-12" });
  });

  it("la marque d'anciennes vacances ne compte pas pour les suivantes", async () => {
    taches = [t(1, "2027-02-10", { actionData: { vacances: { date: "2026-12-28", heure: "10:00", fin: "10:45", choisi: null } } })];
    await poserVacances(d, "u", { debut: "2027-02-08", fin: "2027-02-12" }, MAINTENANT);
    await retirerVacances(d, "u", "2027-02-08", MAINTENANT);
    expect(voir(1)).toEqual(["2027-02-10", "10:00", false]);
  });

  it("retour plus tôt : ce qui était prévu les jours déjà passés se fait dès la reprise ; une répétition passée reste rangée", async () => {
    taches = [t(1, "2026-12-24"), t(2, "2026-12-26"), t(3, "2026-12-24", { ritualId: 7 }), t(4, "2026-12-26", { ritualId: 8 })];
    await poserVacances(d, "u", { debut: "2026-12-24", fin: "2027-01-08" }, MAINTENANT);
    d.aujourdhui = () => "2026-12-26";
    expect(await retirerVacances(d, "u", "2026-12-24", MAINTENANT)).toMatchObject({ ok: true, periodes: [], deplacees: 2, rangees: 1 });
    expect([1, 2, 3, 4].map(voir)).toEqual([["2026-12-26", null, false], ["2026-12-26", "10:00", false], ["2026-12-24", "10:00", true], ["2026-12-26", "10:00", false]]);
    expect(jours.get("2026-12-25")!.dayType).toBe("off");
    expect(d.reposerRepetitions).toHaveBeenCalledWith("u", { debut: "2026-12-26", fin: "2027-01-08" }, MAINTENANT);
  });

  describe("deux semaines posées séparément", () => {
    const S1 = { debut: "2026-12-28", fin: "2027-01-01" }, S2 = { debut: "2027-01-03", fin: "2027-01-08" }; // le 2 est libre
    beforeEach(async () => {
      taches = [t(1, "2026-12-29"), t(2, "2026-12-30", { ritualId: 7 })];
      await poserVacances(d, "u", S1, MAINTENANT);
      Object.assign(taches[0], { scheduledDate: "2027-01-04" }); // le 2 est plein : elle a glissé dans la 2e semaine
      await poserVacances(d, "u", S2, MAINTENANT);
      expect(voir(1)).toEqual(["2027-01-09", null, false]);
    });
    it("la 2e retirée : elle revient au retour de la 1re ; puis la 1re : à sa toute première place", async () => {
      expect(await retirerVacances(d, "u", S2.debut, MAINTENANT)).toMatchObject({ periodes: [S1] });
      expect(voir(1)).toEqual(["2027-01-02", null, false]);
      await retirerVacances(d, "u", S1.debut, MAINTENANT);
      expect([1, 2].map(voir)).toEqual([["2026-12-29", "10:00", false], ["2026-12-30", "10:00", false]]);
    });
    it("la 1re retirée seule : sa première place aussi", async () => {
      await retirerVacances(d, "u", S1.debut, MAINTENANT);
      expect(voir(1)).toEqual(["2026-12-29", "10:00", false]);
      expect(periodesVacances([...jours.values()])).toEqual([S2]);
    });
  });

  it("un jour réglé à la main avant les vacances retrouve son réglage", async () => {
    jours.set("2026-12-29", { date: "2026-12-29", dayType: "off", notes: null });
    jours.set("2026-12-30", { date: "2026-12-30", dayType: "half-am", notes: null });
    await poserVacances(d, "u", DEMANDE, MAINTENANT);
    expect(periodesVacances([...jours.values()])).toEqual([DEMANDE]);
    await retirerVacances(d, "u", DEMANDE.debut, MAINTENANT);
    expect([...jours.values()].map((j) => [j.date, j.dayType, j.notes])).toEqual([["2026-12-29", "off", null], ["2026-12-30", "half-am", null]]);
  });

  it("un plan illisible n'empêche pas les tâches de reprendre leur place", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    taches = [t(1, "2026-12-28")];
    await poserVacances(d, "u", DEMANDE, MAINTENANT);
    d.reposerRepetitions = async () => { throw new Error("base"); };
    expect(await retirerVacances(d, "u", DEMANDE.debut, MAINTENANT)).toMatchObject({ ok: true, deplacees: 1 });
    expect(voir(1)).toEqual(["2026-12-28", "10:00", false]);
  });

  it("une période inconnue : refus", async () => {
    expect(await retirerVacances(d, "u", "2026-12-28", MAINTENANT)).toEqual({ ok: false, raison: "introuvable" });
  });
});

describe("rendreJour : un seul jour redevient travaillé", () => {
  it("ce qui était prévu ce jour-là revient ; le reste des vacances ne bouge pas, et se retire encore", async () => {
    taches = [t(1, "2026-12-29"), t(2, "2026-12-30"), t(3, "2026-12-30", { ritualId: 7 })];
    await poserVacances(d, "u", DEMANDE, MAINTENANT);
    expect(await rendreJour(d, "u", "2026-12-30", MAINTENANT)).toMatchObject({ ok: true, deplacees: 1, rangees: 1 });
    expect([1, 2, 3].map(voir)).toEqual([["2027-01-02", null, false], ["2026-12-30", "10:00", false], ["2026-12-30", "10:00", false]]);
    expect(await vacancesDe(d, "u", MAINTENANT)).toEqual([{ debut: "2026-12-28", fin: "2026-12-29" }, { debut: "2026-12-31", fin: "2027-01-01" }]);
    await retirerVacances(d, "u", "2026-12-28", MAINTENANT);
    expect(voir(1)).toEqual(["2026-12-29", "10:00", false]);
  });
  it("travaillé le matin seulement : le jour est déjà une demi-journée quand le travail se range", async () => {
    taches = [t(2, "2026-12-30", { scheduledTime: "15:00" })];
    await poserVacances(d, "u", DEMANDE, MAINTENANT);
    let vu: JourDispo | undefined;
    d.retasser = async () => { vu = jours.get("2026-12-30"); };
    await rendreJour(d, "u", "2026-12-30", MAINTENANT, "half-am");
    expect(vu).toEqual({ date: "2026-12-30", dayType: "half-am", notes: null });
  });
  it("un jour passé : rien à rendre ; une reprise en cours : refus", async () => {
    expect(await rendreJour(d, "u", "2026-12-23", MAINTENANT)).toBeNull();
    d.seul = async () => null;
    expect(await rendreJour(d, "u", "2026-12-30", MAINTENANT)).toEqual({ ok: false, raison: "occupe" });
  });
});

it("seRepete : le nom générique du levier, avec ou sans (1/2), critique ou non", () => {
  expect(seRepete(levier(1, "2026-12-31"))).toBe(true);
  expect(seRepete({ ...levier(1, "2026-12-31"), title: "Suivi des contacts chauds (2/3)" })).toBe(true);
  expect(seRepete({ ...levier(1, "2026-12-31"), pourquoi: "Critique : « Suivi des contacts chauds » bloque d'autres leviers." })).toBe(true);
  expect(seRepete(levier(1, "2026-12-31", "Relancer Adidas"))).toBe(false);
  expect(seRepete(t(1, "2026-12-31"))).toBe(false);
});

describe("un jour de salon", () => {
  const SALON = { debut: "2027-01-02", fin: "2027-01-02" };
  it("ferme la journée et déplace ses tâches, sans jamais s'afficher comme des vacances", async () => {
    taches = [t(1, "2027-01-02")];
    expect(await poserVacances(d, "u", SALON, MAINTENANT, 12)).toMatchObject({ ok: true, periodes: [], deplacees: 1 });
    expect(voir(1)[0]).toBe("2027-01-03");
    expect(jours.get("2027-01-02")?.notes).toBe("vacances||salon:12");
    expect(await vacancesDe(d, "u", MAINTENANT)).toEqual([]);
    expect(await rendreJour(d, "u", "2027-01-02", MAINTENANT)).toMatchObject({ ok: true, deplacees: 1 });
    expect(voir(1)).toEqual(["2027-01-02", "10:00", false]);
    expect(jours.has("2027-01-02")).toBe(false);
  });
  it("collé à des vacances : elles se retirent seules, le salon reste", async () => {
    await poserVacances(d, "u", DEMANDE, MAINTENANT);
    await poserVacances(d, "u", SALON, MAINTENANT, 12);
    expect(await vacancesDe(d, "u", MAINTENANT)).toEqual([DEMANDE]);
    expect(await retirerVacances(d, "u", DEMANDE.debut, MAINTENANT)).toMatchObject({ ok: true, periodes: [] });
    expect([...jours.keys()]).toEqual(["2027-01-02"]);
  });
});
