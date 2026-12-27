import { describe, expect, it, vi } from "vitest";
import { ecart, jourPlus } from "@shared/strategie/jours";
import { estRepetition } from "@shared/strategie/mise-en-place";
import type { Strategie } from "@shared/schema";
vi.mock("./poser-deps", () => ({ depsPoser: {}, depsAnnuler: {} }));
vi.mock("./facons-deps", () => ({ depsFacons: {} }));
vi.mock("./suivre-deps", () => ({ depsSuivre: {} }));
vi.mock("./vue-deps", () => ({ depsVue: {} }));
vi.mock("./modifier-deps", () => ({ depsModifier: {} }));
import { friseDuPlan } from "../methodes/preparer";
import { annuler } from "./annuler";
import { apercuModification, modifier, type DepsModifier } from "./modifier";
import { PLAN } from "./monde-pose";
import { photoDuPlan } from "./photo";

const POSE = "2027-01-22", AUJ = "2027-02-12", NOW = new Date("2027-02-12T09:00:00Z");
const semaine = (j: string) => ![0, 6].includes(new Date(`${j}T12:00:00Z`).getUTCDay());
const FRISE = friseDuPlan(PLAN), PHOTO = photoDuPlan(FRISE, semaine);

/** Trois semaines après la pose (`debut` : trois jours) : ce qui était prévu dans les deux semaines qui viennent est créé. */
function monde(o: { st?: Partial<Strategie>; panne?: "etapes"; debut?: true } = {}) {
  const creees = PHOTO.filter((i) => i.etape === 1 || (!o.debut && i.etape === 2 && i.jour < "2027-02-26")), ouverte = o.debut ? 0 : 1;
  const w = {
    st: {
      id: 7, userId: "u", projectId: 1, goalId: 40, planId: 9, statut: "en_cours", but: "Signer 3 clients", mesure: "clients", unite: "", cible: 3, depart: 0, heuresSemaine: 5, poseeLe: POSE, createdAt: null,
      echeance: PLAN.echeance, echeanceInitiale: PLAN.echeance, arretDate: "2027-03-12", arretInitial: "2027-03-12", arretMesure: "rendez_vous", arretSeuil: 2, reference: PHOTO, changements: [], releves: [], attente: [], annulation: null, rattrapage: null, ...o.st,
    } as any as Strategie,
    plan: { id: 9, statut: "valide", methodeId: PLAN.methodeId, methodeVersion: PLAN.methodeVersion, provisoire: false, methode: null, pointDeDepart: {}, ajouts: [], reglages: PLAN.reglages, retirees: [], echeance: PLAN.echeance, aujourdhui: POSE, echeanceSuggeree: "2027-05-14", jalons: FRISE.phases.map((p, i) => ({ phase: p.numero, milestoneId: 21 + i })) } as any,
    objectif: { id: 40, title: "Signer 3 clients", status: "active", dueDate: new Date(`${PLAN.echeance}T12:00:00Z`), targetValue: "3 clients" } as any,
    etapes: FRISE.phases.map((p, i) => ({ id: 21 + i, status: i < ouverte ? "completed" : i === ouverte ? "active" : "locked", targetDate: p.fin, critique: p.critique })) as any[],
    taches: creees.map((i, k) => ({ id: 200 + k, cle: i.cle, noeud: i.noeud, title: i.titre, completed: !o.debut && i.etape === 1, scheduledDate: i.jour, scheduledTime: "09:00", scheduledEndTime: "09:45", estimatedDuration: 45, archivedAt: null, jourChoisi: null as string | null })),
    places: 0,
  };
  const communs = {
    strategie: async (u: string, id: number) => (u === "u" && id === 7 ? w.st : null),
    maj: async (_i: number, _u: string, c: any) => { Object.assign(w.st, c); return w.st; },
    majObjectifs: async (_u: string, _i: number[], c: any) => { Object.assign(w.objectif, c); },
    etapes: async () => w.etapes.map((e) => ({ ...e })),
    majEtapes: async (_u: string, ids: number[], c: any) => { if (o.panne === "etapes" && c.targetDate && ids[0] === 23 && !("vu" in w)) { (w as any).vu = 1; throw new Error("base coupée"); } w.etapes.filter((e) => ids.includes(e.id)).forEach((e) => Object.assign(e, c)); },
    majTaches: async (_u: string, ids: number[], c: any) => { w.taches.filter((t) => ids.includes(t.id)).forEach((t) => Object.assign(t, c)); },
    plansValides: async () => [9], majPlan: async (_u: string, _i: number, c: any) => { Object.assign(w.plan, c); },
    placees: async () => new Map(w.taches.map((t) => [t.cle, { id: t.id, completed: t.completed, completedAt: t.completed ? t.scheduledDate : null, titre: t.title, noeud: t.noeud, archivee: !!t.archivedAt, jour: t.scheduledDate, jourChoisi: t.jourChoisi }])),
    retirerPropositions: async () => {}, replacerJournees: async () => {}, premierLibre: async (_u: string, jour: string) => ({ jour, heure: "10:00" }),
  };
  const deps = {
    ...communs, lirePlan: async () => w.plan, objectif: async () => ({ ...w.objectif }),
    taches: async (_u: string, ids: number[]) => w.taches.filter((t) => ids.includes(t.id)).map((t) => ({ ...t })), ouvre: async () => semaine, vacances: async () => new Set<string>(),
    placer: async () => { w.places++; },
  } as any as DepsModifier;
  const etat = () => JSON.parse(JSON.stringify({ st: { ...w.st, annulation: null }, plan: w.plan, objectif: w.objectif, etapes: w.etapes, taches: w.taches }));
  return { w, deps, etat, annulerDeps: communs as any };
}
const ok = <T extends object>(r: T) => { if (!("ok" in r) || !(r as any).ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
const PLUS_TARD = jourPlus(PLAN.echeance, 21);

describe("modifier : la date de fin", () => {
  it("l'aperçu et l'application donnent les mêmes nombres, et l'aperçu n'écrit rien", async () => {
    const { deps, etat } = monde(), avant = etat();
    const a = ok(await apercuModification("u", 7, { echeance: PLUS_TARD }, NOW, deps));
    expect(etat()).toEqual(avant);
    expect(a.decalees + a.ajoutees).toBeGreaterThan(0); expect(a.retirees).toBe(0);
    expect(a.arret).toEqual({ avant: "2027-03-12", apres: "2027-04-02" });
    expect(await modifier("u", 7, { echeance: PLUS_TARD }, NOW, deps)).toEqual(a);
  });
  it("le passé de la photo ne bouge pas, la date de départ non plus", async () => {
    const { w, deps } = monde();
    await modifier("u", 7, { echeance: PLUS_TARD, raison: " les fêtes ont pris deux semaines " }, NOW, deps);
    for (const i of PHOTO.filter((x) => x.jour < AUJ)) expect(w.st.reference.find((x) => x.cle === i.cle)?.jour, i.cle).toBe(i.jour);
    expect(w.st).toMatchObject({ echeance: PLUS_TARD, echeanceInitiale: PLAN.echeance, arretDate: "2027-04-02", arretInitial: "2027-03-12" });
    expect(w.st.changements).toEqual([
      { le: AUJ, genre: "date", avant: PLAN.echeance, apres: PLUS_TARD, raison: "les fêtes ont pris deux semaines" },
      { le: AUJ, genre: "arret", avant: "2027-03-12", apres: "2027-04-02" }]);
  });
  it("le but, le plan et les étapes à venir suivent ; une étape finie garde sa date", async () => {
    const { w, deps } = monde(), finie = w.etapes[0].targetDate;
    await modifier("u", 7, { echeance: PLUS_TARD }, NOW, deps);
    expect(w.objectif.dueDate.toISOString().slice(0, 10)).toBe(PLUS_TARD);
    expect(w.plan).toMatchObject({ echeance: PLUS_TARD, echeanceSuggeree: null });
    expect(w.etapes[0].targetDate).toBe(finie); expect(w.etapes.at(-1)!.targetDate).toBe(PLUS_TARD);
    expect(w.places).toBe(1);
  });
  it("une tâche déjà dans le planning suit son nouveau jour ; un jour choisi à la main reste", async () => {
    const tot = new Date("2027-01-25T09:00:00Z"), loin = jourPlus(PLAN.echeance, 70), libre = monde({ debut: true });
    await modifier("u", 7, { echeance: loin }, tot, libre.deps);
    const photo = new Map(libre.w.st.reference.map((i) => [i.cle, i.jour])), avant = new Map(PHOTO.map((i) => [i.cle, i.jour]));
    const bougees = libre.w.taches.filter((t) => !estRepetition(t.cle) && !t.completed && avant.get(t.cle)! >= "2027-01-25" && photo.get(t.cle) !== avant.get(t.cle));
    expect(bougees.length).toBeGreaterThan(0);
    for (const t of bougees) expect(t).toMatchObject({ scheduledDate: photo.get(t.cle), scheduledTime: "10:00", scheduledEndTime: "10:45" });

    const { w, deps } = monde({ debut: true }), t = w.taches.find((x) => x.id === bougees[0].id)!;
    t.jourChoisi = t.scheduledDate = "2027-01-29";
    await modifier("u", 7, { echeance: loin }, tot, deps);
    expect(t.scheduledDate).toBe("2027-01-29"); expect(w.st.reference.find((i) => i.cle === t.cle)!.jour).toBe(avant.get(t.cle));
  });
  it("les fois déjà placées d'un geste régulier restent où elles sont", async () => {
    const { w, deps } = monde(), creees = w.taches.filter((t) => estRepetition(t.cle));
    await modifier("u", 7, { echeance: PLUS_TARD }, NOW, deps);
    for (const t of creees) expect(w.st.reference.find((i) => i.cle === t.cle)?.jour, t.cle).toBe(PHOTO.find((i) => i.cle === t.cle)!.jour);
    expect(w.taches.filter((t) => t.archivedAt)).toEqual([]);
  });
  it("trop tôt pour ce plan : la première date possible est donnée, rien ne s'écrit", async () => {
    const { deps, etat } = monde(), avant = etat();
    const a = ok(await apercuModification("u", 7, { echeance: "2027-02-15" }, NOW, deps));
    expect(a.tropCourte! > "2027-02-15").toBe(true); expect(ecart(POSE, a.tropCourte!)).toBeLessThan(100);
    expect(await modifier("u", 7, { echeance: "2027-02-15" }, NOW, deps)).toMatchObject({ ok: false, code: "date_courte" });
    expect(etat()).toEqual(avant);
  });
  it("une date passée, une stratégie d'un autre, rien à changer : refus", async () => {
    const { deps } = monde();
    expect(await apercuModification("u", 7, { echeance: AUJ }, NOW, deps)).toMatchObject({ ok: false, code: "date_passee" });
    expect(await modifier("autre", 7, { echeance: PLUS_TARD }, NOW, deps)).toMatchObject({ ok: false, status: 404 });
    expect(await modifier("u", 7, { echeance: PLAN.echeance, heures: 5 }, NOW, deps)).toMatchObject({ ok: false, code: "rien_a_changer" });
    expect(await modifier("u", 7, { heures: 8 }, NOW, monde({ st: { statut: "conclue" } }).deps)).toMatchObject({ ok: false, code: "pas_en_cours" });
  });
});

describe("modifier : le point d'arrêt et le temps", () => {
  it("« continuer deux semaines » : seul le point d'arrêt change, l'ancien reste noté", async () => {
    const { w, deps } = monde({ st: { arretDate: "2027-02-10" } });
    const r = ok(await modifier("u", 7, { arret: { date: "2027-02-26", seuil: 2 } }, NOW, deps));
    expect(r).toMatchObject({ decalees: 0, ajoutees: 0, retirees: 0, arret: { avant: "2027-02-10", apres: "2027-02-26" } });
    expect(w.st).toMatchObject({ arretDate: "2027-02-26", arretInitial: "2027-03-12", arretSeuil: 2, echeance: PLAN.echeance, reference: PHOTO });
    expect(w.st.changements).toEqual([{ le: AUJ, genre: "arret", avant: "2027-02-10", apres: "2027-02-26" }]);
    expect(await modifier("u", 7, { arret: { date: "2028-01-01", seuil: 2 } }, NOW, deps)).toMatchObject({ code: "arret_date" });
  });
  it("donné avec la date, il gagne ; avancer la fin ne le met jamais dans le passé", async () => {
    expect(ok(await apercuModification("u", 7, { echeance: PLUS_TARD, arret: { date: "2027-03-20", seuil: 2 } }, NOW, monde().deps)).arret?.apres).toBe("2027-03-20");
    const proche = monde({ st: { arretDate: "2027-02-20" } });
    const a = ok(await apercuModification("u", 7, { echeance: jourPlus(PLAN.echeance, -14) }, NOW, proche.deps));
    expect(a.arret!.apres > AUJ).toBe(true); expect(a.arret!.apres <= jourPlus(PLAN.echeance, -14)).toBe(true);
  });
  it("moins de temps : les gestes ralentissent ; plus de temps ensuite : leur rythme revient", async () => {
    const { w, deps } = monde();
    const r = ok(await modifier("u", 7, { heures: 1 }, NOW, deps));
    expect(r.retirees).toBeGreaterThan(0); expect(w.st.heuresSemaine).toBe(1);
    expect(w.st.changements).toEqual([{ le: AUJ, genre: "heures", avant: "5", apres: "1" }]);
    const lents = (w.plan.reglages as any[]).filter((x) => x.cadenceMin !== undefined);
    expect(lents.length).toBeGreaterThan(0);
    await modifier("u", 7, { heures: 20 }, NOW, deps);
    expect((w.plan.reglages as any[]).filter((x) => x.cadenceMin !== undefined)).toEqual([]);
  });
});

describe("annuler une modification", () => {
  it("les tâches déplacées reviennent ; celle entrée depuis reprend le jour que le plan lui donnait", async () => {
    const tot = new Date("2027-01-25T09:00:00Z"), { w, deps, etat, annulerDeps } = monde({ debut: true }), avant = etat(), plusTard = PHOTO.find((i) => i.etape === 2 && !estRepetition(i.cle))!;
    await modifier("u", 7, { echeance: jourPlus(PLAN.echeance, 70) }, tot, deps);
    expect(etat().taches).not.toEqual(avant.taches);
    w.taches.push({ ...w.taches[0], id: 900, cle: plusTard.cle, noeud: plusTard.noeud, completed: false, scheduledDate: "2027-01-28" });
    await annuler("u", 7, "modification", tot, annulerDeps);
    expect(w.taches.pop()).toMatchObject({ id: 900, scheduledDate: plusTard.jour, scheduledTime: "10:00" });
    expect(etat()).toEqual(avant);
  });
  it("un jour choisi, ou donné par « Replacer », depuis la modification reste", async () => {
    const tot = new Date("2027-01-25T09:00:00Z"), { w, deps, annulerDeps } = monde({ debut: true }), avant = new Map(w.taches.map((t) => [t.id, t.scheduledDate])), plusTard = PHOTO.find((i) => i.etape === 2 && !estRepetition(i.cle))!;
    await modifier("u", 7, { echeance: jourPlus(PLAN.echeance, 70) }, tot, deps);
    const [main, naya] = w.taches.filter((t) => t.scheduledDate !== avant.get(t.id)); expect(naya).toBeDefined();
    Object.assign(main, { scheduledDate: "2027-02-10", jourChoisi: "2027-02-10" }); naya.scheduledDate = "2027-02-08";
    w.taches.push({ ...w.taches[0], id: 900, cle: plusTard.cle, noeud: plusTard.noeud, completed: false, scheduledDate: "2027-02-11", jourChoisi: "2027-02-11" });
    await annuler("u", 7, "modification", tot, annulerDeps);
    expect([main.scheduledDate, naya.scheduledDate, w.taches.at(-1)!.scheduledDate]).toEqual(["2027-02-10", "2027-02-08", "2027-02-11"]);
  });
  it("rend l'état exact d'avant, et l'annulation de la pose qui était dessous", async () => {
    const dessous = { geste: "pose" as const, le: NOW.toISOString(), jusqua: "2027-02-13T09:00:00Z", avant: {} };
    const { w, deps, etat, annulerDeps } = monde({ st: { annulation: dessous as any } }), avant = etat();
    await modifier("u", 7, { echeance: PLUS_TARD, heures: 3, raison: "x" }, NOW, deps);
    expect(etat()).not.toEqual(avant); expect(w.st.annulation).toMatchObject({ geste: "modification" });
    expect(await annuler("u", 7, "modification", NOW, annulerDeps)).toEqual({ ok: true, geste: "modification" });
    expect(etat()).toEqual(avant); expect(w.st.annulation).toEqual(dessous);
  });
  it("une écriture qui échoue remet tout, et le dit", async () => {
    const { deps, etat, w } = monde({ panne: "etapes" }), avant = etat();
    expect(await modifier("u", 7, { echeance: PLUS_TARD }, NOW, deps)).toMatchObject({ ok: false, code: "modif_ratee" });
    expect(etat()).toEqual(avant); expect(w.st.annulation).toBeNull();
  });
});
