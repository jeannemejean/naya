import { describe, expect, it, vi } from "vitest";

vi.mock("./suivre-deps", () => ({ depsSuivre: {} }));
vi.mock("./mesures-deps", () => ({ sourcesMesures: {} }));
vi.mock("./vue-deps", () => ({ depsVue: {} }));
vi.mock("../fil/plan-placement-deps", () => ({ depsPlacementPlan: {} }));
vi.mock("../usage", () => ({ isAiBlocked: vi.fn() }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { fast: "f", smart: "s" } }));
vi.mock("../../db", () => ({ db: {} }));

import type { Strategie } from "@shared/schema";
import type { ItemPhoto } from "@shared/strategie/types";
import { annulerReprise } from "../reprise";
import { placerFenetre } from "../fil/plan-placement";
import { friseDuPlan } from "../methodes/preparer";
import { photoDuPlan } from "./photo";
import { ajouterIdee, changerIdee, completer, donnerChiffre, passerALaSuite, replacer, retirer, type DepsSuivre } from "./suivre";

const maintenant = new Date("2027-01-22T09:00:00Z"), AUJ = "2027-01-22"; // un vendredi
const item = (cle: string, jour: string, etape = 1): ItemPhoto => ({ noeud: cle.split("|")[0], cle, titre: cle.split("|")[0], etape, jour });
const ouvre = (j: string) => ![0, 6].includes(new Date(`${j}T00:00:00Z`).getUTCDay());
const strategie = (o: Partial<Strategie> = {}): Strategie => ({
  id: 5, userId: "u", projectId: 1, goalId: 40, planId: 9, statut: "en_cours", but: "Signer 3 clients", mesure: "clients", unite: "", depart: 0, cible: 3, echeance: "2027-03-31",
  echeanceInitiale: "2027-03-31", facon: null, heuresSemaine: 6, arretDate: null, arretMesure: null, arretSeuil: null, arretInitial: null, attente: [], rattrapage: null, releves: [],
  reference: [item("a|etape", "2027-01-04"), item("b|etape", "2027-01-05"), item("c|etape", "2027-01-06"), item("d|etape", "2027-01-07"), item("e|etape", "2027-01-27")],
  changements: [], annulation: null, brouillon: null, poseeLe: "2027-01-04", conclueLe: null, verdict: null, lecon: null, bilan: null, createdAt: null, updatedAt: null, ...o,
} as Strategie);

type T = { id: number; userId: string; title: string; cle: string; completed: boolean; archivedAt: Date | null; scheduledDate: string | null; scheduledTime: string | null; scheduledEndTime: string | null; estimatedDuration: number; jourChoisi?: string };
const tache = (id: number, cle: string, jour: string, o: Partial<T> = {}): T => ({
  id, userId: "u", title: `T${id}`, cle, completed: false, archivedAt: null, scheduledDate: jour, scheduledTime: "10:00", scheduledEndTime: "10:45", estimatedDuration: 45, ...o,
});

/** Une base en mémoire : `places` dit combien de tâches tiennent encore chaque jour. */
function monde(o: { st?: Partial<Strategie>; taches?: T[]; places?: Record<string, number>; vacances?: string[] } = {}) {
  const m = {
    st: strategie(o.st), taches: o.taches ?? [], places: { ...(o.places ?? {}) } as Record<string, number>, journal: [] as any[], plan: { reglages: [] as any[], retirees: [] as string[] },
    objectifs: [{ id: 40, projectId: 1, title: "Signer 3 clients", status: "active", targetValue: null as string | null }, { id: 43, projectId: 1, title: "Formation", status: "active", targetValue: null }] as any[],
    etapes: [
      { id: 11, title: "Écrire", status: "active", order: 0, completedAt: null as Date | null, activatedAt: null as Date | null },
      { id: 12, title: "Signer", status: "locked", order: 1, completedAt: null, activatedAt: null },
    ],
    placements: 0,
  };
  const libre = (jour: string) => (m.places[jour] ?? 9) - m.taches.filter((t) => t.scheduledDate === jour && !t.archivedAt && !t.completed).length > 0;
  const deps: DepsSuivre = {
    strategie: async (u, id) => (u === "u" && id === 5 ? m.st : null),
    maj: async (_id, _u, champs) => { Object.assign(m.st, champs); return m.st; },
    plan: async () => ({
      frise: { phases: [{ numero: 1, debut: "2027-01-04", fin: "2027-01-31", etapes: [], leviers: [{ id: "relances", nom: "Relances" }] }, { numero: 2, debut: "2027-02-01", fin: "2027-03-31", etapes: [], leviers: [] }] } as any,
      jalons: [{ phase: 1, milestoneId: 11 }, { phase: 2, milestoneId: 12 }],
    }),
    etapes: async () => m.etapes, vacances: async () => new Set(o.vacances ?? []),
    placees: async () => new Map(m.taches.map((t) => [t.cle, {
      id: t.id, completed: t.completed, completedAt: t.completed ? "2027-01-10" : null, titre: t.title, noeud: t.cle.split("|")[0], archivee: !!t.archivedAt, jour: t.scheduledDate, jourChoisi: t.jourChoisi ?? null,
    }])),
    joursTravailles: async () => ouvre,
    creneau: async (_u, jour) => (libre(jour) ? "10:00" : null),
    premierLibre: async (_u, depuis) => {
      const d = new Date(`${depuis}T00:00:00Z`);
      for (;; d.setUTCDate(d.getUTCDate() + 1)) { const j = d.toISOString().slice(0, 10); if (ouvre(j) && libre(j)) return { jour: j, heure: "11:00" }; }
    },
    tache: async (id) => m.taches.find((t) => t.id === id) as any,
    ecrireTache: async (id, patch) => { Object.assign(m.taches.find((t) => t.id === id)!, patch); },
    journal: async (l) => { m.journal.push({ id: 100 + m.journal.length, annuleeAt: null, ...l }); return m.journal.at(-1).id; },
    lignePlan: async () => m.plan as any,
    ecrireRetrait: async (_u, r) => {
      Object.assign(m.plan, r.plan); Object.assign(m.st, r.strategie);
      for (const id of r.archiver) m.taches.find((t) => t.id === id)!.archivedAt = maintenant;
    },
    confirmer: async (id) => {
      const i = m.etapes.findIndex((e) => e.id === id);
      Object.assign(m.etapes[i], { status: "completed", completedAt: maintenant });
      if (m.etapes[i + 1]) Object.assign(m.etapes[i + 1], { status: "unlocked" });
    },
    placer: async () => { m.placements++; },
    mesures: async () => [{ mesure: "clients", unite: "", valeur: 5, parSemaine: null, conseillee: true }, { mesure: "abonnes:12", unite: "Instagram", valeur: 1240, parSemaine: 5, conseillee: false }, { mesure: "main", unite: "", valeur: null, parSemaine: null, conseillee: false }],
    objectif: async (u, projectId, id) => m.objectifs.find((g) => u === "u" && g.projectId === projectId && g.id === id) ?? null,
    majObjectif: async (id, champs) => { Object.assign(m.objectifs.find((g) => g.id === id), champs); },
    creerObjectif: async (projectId, titre) => { const g = { id: 90, projectId, title: titre, status: "paused" }; m.objectifs.push(g); return g; },
    projetAMoi: async (u, id) => u === "u" && id === 1,
    strategiesEnCours: async () => [m.st],
  };
  const depsAnnulation: any = {
    getReprise: async (id: number) => m.journal.find((l) => l.id === id), marquerRepriseAnnulee: async (id: number) => { m.journal.find((l) => l.id === id).annuleeAt = new Date(); },
    getTask: deps.tache, updateTask: deps.ecrireTache, fixOverlappingTasks: vi.fn(), retablirRattrapage: async (_u: string, _id: number, r: any) => { m.st.rattrapage = r; },
  };
  return { m, deps, depsAnnulation };
}
const EN_RETARD = () => [
  tache(1, "a|etape", "2027-01-04"), tache(2, "b|etape", "2027-01-05"), tache(3, "c|etape", "2027-01-06", { archivedAt: new Date("2027-01-15T00:00:00Z") }), tache(4, "d|etape", "2027-01-07", { archivedAt: new Date("2027-01-15T00:00:00Z") }),
];
/** Cinq jours travaillés après le vendredi 22 : du 25 au 29. */
const PLACES = { "2027-01-25": 1, "2027-01-26": 0, "2027-01-27": 1, "2027-01-28": 0, "2027-01-29": 1, "2027-02-01": 0, "2027-02-02": 4 };

describe("replacer", () => {
  it("quatre en retard, trois places : trois dans la semaine, une au premier jour libre d'après", async () => {
    const { m, deps } = monde({ taches: EN_RETARD(), places: PLACES });
    const r = await replacer("u", 5, maintenant, deps);
    expect(r).toMatchObject({ ok: true, replacees: 3, debordent: 1, jusquau: "2027-02-02" });
    expect(m.taches.map((t) => t.scheduledDate)).toEqual(["2027-01-25", "2027-01-27", "2027-01-29", "2027-02-02"]);
    expect(m.taches.every((t) => t.archivedAt === null && t.scheduledTime)).toBe(true);
    expect(m.taches[0]).toMatchObject({ scheduledTime: "10:00", scheduledEndTime: "10:45" });
    expect(m.st.rattrapage).toEqual({ le: AUJ, jusquau: "2027-02-02", cles: ["a|etape", "b|etape", "c|etape", "d|etape"] });
    expect(m.journal).toHaveLength(1);
    expect(m.journal[0]).toMatchObject({ action: "rattrapage_strategie", taskId: null });
    expect(m.journal[0].vueAt).toBeTruthy(); // son propre geste : l'accueil n'a pas à le lui raconter
  });
  it("de la place partout : une par jour, la plus ancienne d'abord", async () => {
    const { m, deps } = monde({ taches: EN_RETARD() });
    await replacer("u", 5, maintenant, deps);
    expect(m.taches.map((t) => t.scheduledDate)).toEqual(["2027-01-25", "2027-01-26", "2027-01-27", "2027-01-28"]);
  });
  it("plus de tâches que de jours : l'ordre du plan tient, « valider » reste avant « lancer »", async () => {
    const cles = ["a", "b", "c", "d", "e", "f", "g"], jours = cles.map((_, i) => `2027-01-${String(4 + i).padStart(2, "0")}`);
    const { m, deps } = monde({ st: { reference: cles.map((c, i) => item(`${c}|etape`, jours[i])) }, taches: cles.map((c, i) => tache(i + 1, `${c}|etape`, jours[i])) });
    expect(await replacer("u", 5, maintenant, deps)).toMatchObject({ replacees: 7, debordent: 0, jusquau: "2027-01-29" });
    const obtenus = m.taches.map((t) => t.scheduledDate!);
    expect(obtenus).toEqual([...obtenus].sort());
    expect(new Set(obtenus).size).toBe(5);
  });
  it("les derniers jours sont pleins : les premiers servent encore, sans passer devant", async () => {
    const { m, deps } = monde({ taches: EN_RETARD(), places: { "2027-01-25": 4, "2027-01-26": 4, "2027-01-27": 0, "2027-01-28": 0, "2027-01-29": 0 } });
    expect(await replacer("u", 5, maintenant, deps)).toMatchObject({ replacees: 4, debordent: 0 });
    expect(m.taches.map((t) => t.scheduledDate)).toEqual(["2027-01-25", "2027-01-26", "2027-01-26", "2027-01-26"]);
  });
  it("placée à la main à une date à venir : pas touchée", async () => {
    const { m, deps } = monde({ taches: [tache(1, "a|etape", "2027-01-04"), tache(2, "b|etape", "2027-01-27", { jourChoisi: "2027-01-27" }), tache(3, "c|etape", "2027-01-27", { jourChoisi: "2027-01-27", archivedAt: new Date() })] });
    expect(await replacer("u", 5, maintenant, deps)).toMatchObject({ replacees: 1, debordent: 0 });
    expect(m.taches[1]).toMatchObject({ scheduledDate: "2027-01-27", scheduledTime: "10:00" });
    expect(m.taches[2].archivedAt).toBeTruthy();
  });
  it("en vacances : refus expliqué, rien ne bouge", async () => {
    const { m, deps } = monde({ taches: EN_RETARD(), vacances: [AUJ] });
    expect(await replacer("u", 5, maintenant, deps)).toMatchObject({ ok: false, status: 409, code: "en_vacances" });
    expect(m.journal).toHaveLength(0);
  });
  it("plus rien en retard (double clic) : refus, pas de second passage", async () => {
    const { m, deps } = monde({ taches: EN_RETARD() });
    await replacer("u", 5, maintenant, deps);
    expect(await replacer("u", 5, maintenant, deps)).toMatchObject({ ok: false, code: "rien_a_replacer" });
    expect(m.journal).toHaveLength(1);
  });
  it("annulé : les jours d'avant reviennent, sauf ce qui a été coché ou déplacé depuis", async () => {
    const { m, deps, depsAnnulation } = monde({ taches: EN_RETARD() });
    const r: any = await replacer("u", 5, maintenant, deps);
    m.taches[0].completed = true;
    m.taches[1].scheduledDate = "2027-02-10";
    expect(await annulerReprise(depsAnnulation, "u", r.reprise, AUJ)).toBe(true);
    expect(m.taches[0].scheduledDate).toBe("2027-01-25");
    expect(m.taches[1].scheduledDate).toBe("2027-02-10");
    expect(m.taches[2]).toMatchObject({ scheduledDate: "2027-01-06", scheduledTime: "10:00", archivedAt: new Date("2027-01-15T00:00:00Z") });
    expect(m.st.rattrapage).toBeNull();
    expect(await annulerReprise(depsAnnulation, "u", r.reprise, AUJ)).toBe(false);
  });
  it("pas la mienne, ou déjà conclue : introuvable", async () => {
    const { deps } = monde({ taches: EN_RETARD() });
    expect(await replacer("autre", 5, maintenant, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await replacer("u", 5, maintenant, monde({ st: { statut: "conclue" } }).deps)).toMatchObject({ ok: false, status: 409, code: "pas_en_cours" });
  });
});

describe("retirer", () => {
  const relances = ["2027-01-05", "2027-01-12", "2027-01-19", "2027-01-26"].map((j) => item(`relances|${j}`, j));
  it("une tâche de méthode : retenue dans le plan, archivée, hors du compte, l'état d'avant gardé", async () => {
    const { m, deps } = monde({ taches: EN_RETARD() });
    const avant = m.st.reference;
    expect(await retirer("u", 5, "b|etape", maintenant, deps)).toMatchObject({ ok: true, taches: 1 });
    expect(m.plan.retirees).toEqual(["b"]);
    expect(m.taches[1].archivedAt).toBeTruthy();
    expect(m.st.reference.find((i) => i.cle === "b|etape")!.retiree).toBe(true);
    expect(m.st.changements).toEqual([{ le: AUJ, genre: "retiree", avant: "b", apres: null }]);
    expect(m.st.annulation).toMatchObject({ geste: "retrait", avant: { reference: avant, retirees: [], reglages: [], taches: [2], changements: [] } });
    expect(new Date(m.st.annulation!.jusqua).getTime() - maintenant.getTime()).toBe(24 * 3600_000);
  });
  it("juste après la pose, deux retraits : la pose reste annulable dessous", async () => {
    const pose = { geste: "pose" as const, le: "", jusqua: "2027-01-23T00:00:00.000Z", avant: { goalId: 40 } }, { m, deps } = monde({ st: { annulation: pose }, taches: EN_RETARD() });
    await retirer("u", 5, "b|etape", maintenant, deps); await retirer("u", 5, "c|etape", maintenant, deps);
    expect(m.st.annulation!.geste).toBe("retrait"); expect(m.st.annulation!.avant.dessous).toEqual(pose);
  });
  it("un geste régulier : éteint, ses tâches ouvertes archivées, ce qui est fait reste compté", async () => {
    const { m, deps } = monde({ st: { reference: relances }, taches: [
      tache(1, "relances|2027-01-06", "2027-01-06", { completed: true }), tache(2, "relances|2027-01-13", "2027-01-13"), tache(3, "relances|2027-01-20", "2027-01-20", { archivedAt: new Date() }),
    ] });
    expect(await retirer("u", 5, "relances|2027-01-13", maintenant, deps)).toMatchObject({ ok: true, taches: 1 });
    expect(m.plan.reglages).toEqual([{ id: "relances", actif: false }]);
    expect(m.taches.map((t) => !!t.archivedAt)).toEqual([false, true, true]);
    expect(m.st.reference.map((i) => !!i.retiree)).toEqual([false, true, true, true]);
    expect(m.st.changements[0].avant).toBe("Relances");
  });
  it("déjà faite, inconnue ou déjà retirée : refus", async () => {
    const { deps } = monde({ taches: [tache(1, "a|etape", "2027-01-04", { completed: true })] });
    expect(await retirer("u", 5, "a|etape", maintenant, deps)).toMatchObject({ ok: false, code: "deja_faite" });
    expect(await retirer("u", 5, "zzz|etape", maintenant, deps)).toMatchObject({ ok: false, status: 404 });
    await retirer("u", 5, "b|etape", maintenant, deps);
    expect(await retirer("u", 5, "b|etape", maintenant, deps)).toMatchObject({ ok: false, status: 404 });
  });
  it("une tâche de campagne se retire si elle est dans le planning ; sinon elle se règle dans la campagne", async () => {
    const cle = "couche|c1|2027-01-25|lancer", ref = [{ ...item(cle, "2027-01-25"), noeud: "couche:c1", titre: "Lancer la vague" }];
    const a = monde({ st: { reference: ref }, taches: [tache(1, cle, "2027-01-25")] });
    expect(await retirer("u", 5, cle, maintenant, a.deps)).toMatchObject({ ok: true, taches: 1 });
    expect(a.m.plan).toEqual({ reglages: [], retirees: [] });
    expect(await retirer("u", 5, cle, maintenant, monde({ st: { reference: ref } }).deps)).toMatchObject({ ok: false, code: "campagne" });
  });
  it("au passage du matin, rien de ce qui est retiré ne revient", async () => {
    const base = { methodeId: "premier-client-agence-creative", methodeVersion: 1, provisoire: false, methode: null, pointDeDepart: { reseau: false }, ajouts: [], reglages: [] as any[], retirees: [] as string[], echeance: "2027-07-16", aujourdhui: AUJ };
    const ligne: any = { id: 9, userId: "u", goalId: 40, statut: "valide", placeJusqua: null, ...base };
    const frise = () => friseDuPlan({ ...ligne, echeanceProposee: false });
    ligne.jalons = frise().phases.map((p, i) => ({ phase: p.numero, milestoneId: 11 + i }));
    const { m, deps } = monde({ st: { reference: photoDuPlan(frise(), ouvre) } });
    m.plan = ligne;
    deps.plan = async () => ({ frise: frise(), jalons: ligne.jalons });
    const matin = (jour: string): any => ({
      lirePlan: async () => ligne, plansValides: async () => [9], etapeActive: async () => ({ id: 11 }), projetDe: async () => 1, tachesPlacees: deps.placees, lier: async () => true, aujourdhui: () => jour,
      creer: async (_u: string, d: any) => { m.taches.push(tache(m.taches.length + 1, d.actionData.cle, d.scheduledDate, { title: d.title })); return { ok: true, tache: { id: m.taches.length } }; },
      majPlacement: async (_i: number, x: any) => { Object.assign(ligne, x); }, joursTravailles: async () => ouvre, photoDuPlan: async () => m.st.reference,
    });
    await placerFenetre("u", 9, maintenant, matin(AUJ));
    const methode = m.st.reference.find((i) => i.etape === 1 && i.cle.endsWith("|etape"))!, geste = m.st.reference.find((i) => /\|\d{4}/.test(i.cle) && m.taches.some((t) => t.cle.startsWith(`${i.noeud}|2`)))!;
    expect(await retirer("u", 5, methode.cle, maintenant, deps)).toMatchObject({ ok: true });
    expect(await retirer("u", 5, geste.cle, maintenant, deps)).toMatchObject({ ok: true });
    const n = m.taches.length;
    for (const jour of ["2027-01-23", "2027-01-30", "2027-02-06"]) await placerFenetre("u", 9, new Date(`${jour}T06:00:00Z`), matin(jour));
    expect(m.taches.slice(n).filter((t) => [methode.noeud, geste.noeud].includes(t.cle.split("|")[0]))).toEqual([]);
    expect(m.taches.filter((t) => [methode.noeud, geste.noeud].includes(t.cle.split("|")[0]) && !t.archivedAt)).toEqual([]);
  });
});

describe("passerALaSuite", () => {
  it("ferme l'étape, ouvre la suivante, place ses tâches, et s'annule comme une reprise", async () => {
    const { m, deps } = monde();
    expect(await passerALaSuite("u", 5, 11, maintenant, deps)).toMatchObject({ ok: true, suivante: "Signer", reprise: 100 });
    expect(m.etapes.map((e) => e.status)).toEqual(["completed", "unlocked"]);
    expect(m.placements).toBe(1);
    expect(m.journal[0]).toMatchObject({ action: "phase_avancee", avant: { title: "Écrire", etapes: [{ id: 11, status: "active" }, { id: 12, status: "locked" }] }, apres: { title: "Signer" } });
  });
  it("la dernière : plus d'étape à ouvrir ; ensuite, plus rien à passer", async () => {
    const { m, deps } = monde();
    await passerALaSuite("u", 5, 11, maintenant, deps);
    expect(await passerALaSuite("u", 5, 12, maintenant, deps)).toMatchObject({ ok: true, suivante: null });
    expect(m.etapes.map((e) => e.status)).toEqual(["completed", "completed"]);
    expect(await passerALaSuite("u", 5, 12, maintenant, deps)).toMatchObject({ ok: false, code: "tout_est_fait" });
  });
  it("un autre onglet, ou le matin, vient de fermer cette étape : la suivante n'est pas fermée à sa place", async () => {
    const { m, deps } = monde(); await passerALaSuite("u", 5, 11, maintenant, deps); const avant = structuredClone(m.etapes);
    expect(await passerALaSuite("u", 5, 11, maintenant, deps)).toMatchObject({ ok: false, status: 409, code: "autre_etape" });
    expect(m.etapes).toEqual(avant); expect(m.placements).toBe(1);
  });
  it("le placement échoue : l'étape est passée quand même, les tâches viendront au matin", async () => {
    const { m, deps } = monde();
    deps.placer = async () => { throw new Error("base"); };
    const muet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await passerALaSuite("u", 5, 11, maintenant, deps)).toMatchObject({ ok: true });
    expect(m.etapes[1].status).toBe("unlocked");
    muet.mockRestore();
  });
});

describe("donnerChiffre", () => {
  it("deux fois le même jour : la dernière valeur, dans l'ordre des jours", async () => {
    const { m, deps } = monde({ st: { mesure: "main", unite: "inscrits", releves: [{ jour: "2027-01-15", valeur: 4 }] } });
    await donnerChiffre("u", 5, 6, maintenant, deps);
    expect(await donnerChiffre("u", 5, 7, maintenant, deps)).toEqual({ ok: true });
    expect(m.st.releves).toEqual([{ jour: "2027-01-15", valeur: 4 }, { jour: AUJ, valeur: 7 }]);
  });
  it("un texte, un négatif, ou une mesure que Naya relève seule : refus", async () => {
    const { deps } = monde({ st: { mesure: "main" } });
    expect(await donnerChiffre("u", 5, Number.NaN, maintenant, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await donnerChiffre("u", 5, -1, maintenant, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await donnerChiffre("u", 5, 3, maintenant, monde().deps)).toMatchObject({ ok: false, code: "relevee_par_naya" });
  });
});

describe("completer", () => {
  const vide = { mesure: null, cible: null, depart: null };
  it("un plan repris reçoit sa mesure, son départ, sa cible et son point d'arrêt", async () => {
    const { m, deps } = monde({ st: vide });
    expect(await completer("u", 5, { mesure: "clients", unite: "", depart: 4, cible: 3, arret: { date: "2027-02-22", mesure: "rendez_vous", seuil: 3 } }, maintenant, deps)).toEqual({ ok: true });
    expect(m.st).toMatchObject({ mesure: "clients", depart: 4, cible: 3, arretDate: "2027-02-22", arretInitial: "2027-02-22", arretMesure: "rendez_vous", arretSeuil: 3 });
    expect(m.objectifs[0].targetValue).toBe("3 clients");
  });
  it("cible déjà atteinte, mesure d'un autre projet, chiffre sans nom : refus avec un code", async () => {
    const { m, deps } = monde({ st: vide });
    const essai = (o: any) => completer("u", 5, { mesure: "clients", unite: "", depart: 0, cible: 3, arret: null, ...o }, maintenant, deps);
    expect(await essai({})).toMatchObject({ ok: false, status: 400, code: "cible_atteinte" }); // 5 signés, aucun avant
    expect(await essai({ mesure: "abonnes:12", cible: 1200 })).toMatchObject({ code: "cible_atteinte" });
    expect(await essai({ mesure: "abonnes:99", cible: 9000 })).toMatchObject({ code: "mesure_manque" });
    expect(await essai({ mesure: "main", unite: "" })).toMatchObject({ code: "unite_manque" });
    expect(m.st.mesure).toBeNull();
    expect(await essai({ mesure: "abonnes:12", cible: 2000 })).toEqual({ ok: true });
    expect(m.st).toMatchObject({ unite: "Instagram", depart: 1240 });
  });
  it("déjà complète : c'est « Modifier » qui change ses chiffres", async () => {
    expect(await completer("u", 5, { mesure: "clients", unite: "", depart: 4, cible: 3, arret: null }, maintenant, monde().deps)).toMatchObject({ ok: false, code: "deja_complete" });
  });
});

describe("ce qui attend", () => {
  it("ajouter une idée : un objectif qui attend, sans aucune tâche", async () => {
    const { m, deps } = monde();
    expect(await ajouterIdee("u", 1, "  Lancer un podcast ", deps)).toMatchObject({ ok: true, id: 90 });
    expect(m.objectifs.at(-1)).toMatchObject({ title: "Lancer un podcast", status: "paused" });
    expect(await ajouterIdee("u", 1, "   ", deps)).toMatchObject({ ok: false, status: 400 });
    expect(await ajouterIdee("autre", 1, "x", deps)).toMatchObject({ ok: false, status: 404 });
  });
  it("mettre en attente, renommer, terminer ; jamais celui de la stratégie en cours", async () => {
    const { m, deps } = monde();
    expect(await changerIdee("u", 1, 43, { statut: "paused" }, deps)).toEqual({ ok: true, avant: { titre: "Formation", statut: "active" } });
    await changerIdee("u", 1, 43, { titre: "Formation en ligne", statut: "completed" }, deps);
    expect(m.objectifs[1]).toMatchObject({ title: "Formation en ligne", status: "completed" });
    expect(await changerIdee("u", 1, 40, { statut: "paused" }, deps)).toMatchObject({ ok: false, status: 409, code: "strategie_en_cours" });
    expect(await changerIdee("u", 1, 43, { statut: "zzz" as any }, deps)).toMatchObject({ ok: false, status: 400 });
    expect(await changerIdee("u", 2, 43, { statut: "paused" }, deps)).toMatchObject({ ok: false, status: 404 });
  });
});
