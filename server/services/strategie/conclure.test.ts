import { describe, expect, it, vi } from "vitest";
import type { Strategie } from "@shared/schema";
import type { VueStrategie } from "@shared/strategie/vue";
vi.mock("./poser-deps", () => ({ depsPoser: {}, depsAnnuler: {} }));
vi.mock("./facons-deps", () => ({ depsFacons: {} }));
vi.mock("./suivre-deps", () => ({ depsSuivre: {} }));
vi.mock("./vue-deps", () => ({ depsVue: {} }));
vi.mock("./conclure-deps", () => ({ depsConclure: {} }));
import { annuler } from "./annuler";
import { conclure, preparerConclusion, type DepsConclure } from "./conclure";

const NOW = new Date("2027-04-16T09:00:00Z"), plusTard = (h: number) => new Date(NOW.getTime() + h * 3600_000);
type Tache = { id: number; milestoneId: number | null; source: string | null; completed: boolean; archivedAt: Date | null };

/** Au dernier jour : l'étape 2 en cours, 30 tâches faites sur 34, quatre qui restent, une campagne qui envoie. */
function monde(o: { vue?: Partial<VueStrategie>; st?: Partial<Strategie>; refuse?: number; panne?: "etapes" } = {}) {
  const w = {
    st: {
      id: 7, userId: "u", projectId: 1, goalId: 40, planId: 9, statut: "en_cours", but: "Signer 3 clients", mesure: "clients", unite: "", cible: 3, depart: 1, poseeLe: "2027-01-22", createdAt: null, echeance: "2027-04-30",
      rattrapage: { le: "2027-04-10", jusquau: "2027-04-17", cles: ["a"] }, annulation: null, reference: [], changements: [], releves: [], attente: [43],
    } as any as Strategie,
    objectifs: [{ id: 40, status: "active" }, { id: 43, status: "paused" }],
    plans: [{ id: 9, statut: "valide" }],
    etapes: [{ id: 21, status: "completed" }, { id: 22, status: "active" }, { id: 23, status: "locked" }],
    taches: [
      { id: 100, milestoneId: 21, source: "plan", completed: true, archivedAt: null }, { id: 101, milestoneId: 22, source: "plan", completed: false, archivedAt: null },
      { id: 102, milestoneId: 22, source: "plan", completed: false, archivedAt: null }, { id: 103, milestoneId: 22, source: "manual", completed: false, archivedAt: null }] as Tache[],
    campagnes: [{ id: 6, nom: "Hôtels", statut: "active" }, { id: 8, nom: "Déco", statut: "paused" }],
    propositions: [77], autreEnCours: false,
  };
  const avec = <T extends { id: number }>(l: T[], ids: number[]) => l.filter((x) => ids.includes(x.id));
  let vu = false;
  const deps = {
    strategie: async (u: string, id: number) => (u === "u" && id === 7 ? { ...w.st } : null),
    maj: async (_i: number, _u: string, c: any) => { Object.assign(w.st, c); return w.st; },
    conclure: async (_i: number, _u: string, c: any) => (w.st.statut === "en_cours" ? Object.assign(w.st, c, { statut: "conclue" }) : null),
    enCours: async () => (w.autreEnCours ? ({ id: 12 } as any) : w.st.statut === "en_cours" ? w.st : null),
    vue: async () => ({
      strategie: { id: 7 }, miseEnPlace: { faites: 30, prevues: 32, total: 34 }, resultat: { valeur: 2, le: "2027-04-16", indisponible: null, part: 0.66 },
      avant: [{ cle: "messages", valeur: 80, attendu: 75 }, { cle: "reponses", valeur: 9, attendu: null }], ...o.vue,
    }) as VueStrategie,
    objectif: async (_u: string, id: number) => w.objectifs.find((g) => g.id === id) ?? null,
    majObjectifs: async (_u: string, ids: number[], c: any) => { avec(w.objectifs, ids).forEach((g) => Object.assign(g, c)); },
    etapes: async () => w.etapes.map((e) => ({ ...e })),
    majEtapes: async (_u: string, ids: number[], c: any) => { if (o.panne === "etapes" && !vu) { vu = true; throw new Error("base coupée"); } avec(w.etapes, ids).forEach((e) => Object.assign(e, c)); },
    majTaches: async (_u: string, ids: number[], c: any) => { avec(w.taches, ids).forEach((t) => Object.assign(t, c)); },
    plansValides: async () => w.plans.filter((p) => p.statut === "valide").map((p) => p.id),
    majPlan: async (_u: string, id: number, c: any) => { avec(w.plans, [id]).forEach((p) => Object.assign(p, c)); },
    tachesOuvertes: async () => w.taches.filter((t) => !t.completed && !t.archivedAt).map(({ id, milestoneId, source }) => ({ id, milestoneId, source })),
    campagnesDuPlan: async () => w.campagnes.map((c) => ({ ...c })),
    campagnes: async (_u: string, ids: number[]) => avec(w.campagnes, ids).map((c) => ({ ...c })),
    changerCampagne: async (_u: string, id: number, statut: string) => { if (o.refuse === id) throw new Error("refus"); avec(w.campagnes, [id]).forEach((c) => { c.statut = statut; }); },
    retirerPropositions: async () => w.propositions.splice(0),
    remettrePropositions: async (_u: string, ids: number[]) => { w.propositions.push(...ids); },
    placees: async () => new Map(), replacerJournees: async () => {}, premierLibre: async () => ({ jour: "", heure: "" }),
  } as any as DepsConclure;
  Object.assign(w.st, o.st);
  const etat = () => JSON.parse(JSON.stringify({ ...w, st: { ...w.st, verdict: null, lecon: null, bilan: null, conclueLe: null } }));
  return { w, deps, etat };
}
const ok = <T extends object>(r: T) => { if (!(r as any).ok) throw new Error(JSON.stringify(r)); return r as Extract<T, { ok: true }>; };
const CHOIX = { verdict: "partie" as const, lecon: " Il faut 40 marques contactées pour un client. ", taches: "retirer" as const, campagnes: "pause" as const };

describe("préparer la conclusion", () => {
  it("les deux chiffres, un verdict proposé, ce qui reste et les campagnes qui envoient encore", async () => {
    const { deps, etat } = monde(), avant = etat();
    const r = ok(await preparerConclusion("u", 7, NOW, deps));
    expect(r.bilan).toEqual({ faites: 30, prevues: 32, total: 34, valeur: 2, cible: 3, unite: "", mesure: "clients", depart: 1 });
    expect(r).toMatchObject({ verdict: "partie", semaines: 12, tachesRestantes: 2, tachesGardees: 1, campagnes: [{ id: 6, nom: "Hôtels" }] });
    expect(r.avant).toContainEqual({ cle: "messages", valeur: 80, attendu: 75 });
    expect(etat()).toEqual(avant);
  });
  it("source en panne : « indisponible », et aucun verdict", async () => {
    const { deps } = monde({ vue: { resultat: { valeur: null, le: "2027-04-02", indisponible: "agenda", part: 0 } } });
    expect(ok(await preparerConclusion("u", 7, NOW, deps))).toMatchObject({ verdict: null, bilan: { valeur: null, indisponible: "2027-04-02" } });
    const jamais = monde({ vue: { resultat: { valeur: null, le: null, indisponible: "lecture", part: 0 } } });
    expect(ok(await preparerConclusion("u", 7, NOW, jamais.deps)).bilan.indisponible).toBe("jamais");
  });
  it("plan repris sans chiffre : pas de verdict non plus, et rien ne casse", async () => {
    const { deps } = monde({ vue: { resultat: null, avant: [] }, st: { mesure: null, cible: null } });
    expect(ok(await preparerConclusion("u", 7, NOW, deps))).toMatchObject({ verdict: null, bilan: { valeur: null, cible: null } });
  });
  it("seulement une stratégie en cours, et la sienne", async () => {
    const { deps } = monde({ st: { statut: "conclue" } });
    expect(await preparerConclusion("u", 7, NOW, deps)).toMatchObject({ ok: false, status: 409 });
    expect(await preparerConclusion("v", 7, NOW, deps)).toMatchObject({ ok: false, status: 404 });
  });
});

describe("conclure", () => {
  it("le bilan est figé, le plan et les étapes s'arrêtent, le but est tenu", async () => {
    const { w, deps } = monde();
    expect(ok(await conclure("u", 7, CHOIX, NOW, deps))).toMatchObject({ echecs: [], retirees: 2, campagnes: 1 });
    expect(w.st).toMatchObject({ statut: "conclue", verdict: "partie", lecon: "Il faut 40 marques contactées pour un client.", conclueLe: "2027-04-16", bilan: { faites: 30, total: 34, valeur: 2 }, rattrapage: null });
    expect(w.plans[0].statut).toBe("remplace");
    expect(w.etapes.map((e) => e.status)).toEqual(["completed", "skipped", "skipped"]);
    expect(w.objectifs).toEqual([{ id: 40, status: "completed" }, { id: 43, status: "paused" }]);
    expect(w.propositions).toEqual([]);
  });
  it("retirer : ses tâches à elle restent, détachées ; une tâche faite ne bouge pas", async () => {
    const { w, deps } = monde(); await conclure("u", 7, CHOIX, NOW, deps);
    const t = (id: number) => w.taches.find((x) => x.id === id)!;
    expect(t(101).archivedAt).toEqual(NOW); expect(t(102).archivedAt).toEqual(NOW);
    expect(t(103)).toMatchObject({ archivedAt: null, milestoneId: null }); expect(t(100)).toMatchObject({ archivedAt: null, milestoneId: 21 });
  });
  it("garder : aucune archivée, toutes détachées de l'étape", async () => {
    const { w, deps } = monde(); expect(ok(await conclure("u", 7, { ...CHOIX, taches: "garder" }, NOW, deps)).retirees).toBe(0);
    expect(w.taches.filter((t) => !t.completed).every((t) => !t.archivedAt && t.milestoneId === null)).toBe(true);
  });
  it("échouée ou arrêtée : le but est mis de côté, pas « fait »", async () => {
    for (const verdict of ["echouee", "arretee"] as const) { const { w, deps } = monde(); await conclure("u", 7, { ...CHOIX, verdict }, NOW, deps); expect(w.objectifs[0].status).toBe("paused"); }
    const { w, deps } = monde(); await conclure("u", 7, { ...CHOIX, verdict: "reussie" }, NOW, deps); expect(w.objectifs[0].status).toBe("completed");
  });
  it("campagnes : arrêtées si c'est demandé, sinon intactes ; une qui refuse n'empêche pas de conclure", async () => {
    const laisse = monde(); await conclure("u", 7, { ...CHOIX, campagnes: "laisser" }, NOW, laisse.deps); expect(laisse.w.campagnes[0].statut).toBe("active");
    const refuse = monde({ refuse: 6 }); expect(ok(await conclure("u", 7, CHOIX, NOW, refuse.deps))).toMatchObject({ echecs: ["Hôtels"], campagnes: 0 }); expect(refuse.w.st.statut).toBe("conclue");
  });
  it("double clic : une seule conclusion", async () => {
    const { deps } = monde(); const r = await Promise.all([conclure("u", 7, CHOIX, NOW, deps), conclure("u", 7, CHOIX, NOW, deps)]);
    expect(r.filter((x) => x.ok)).toHaveLength(1); expect(r.find((x) => !x.ok)).toMatchObject({ status: 409 });
  });
  it("une panne au milieu : tout revient, et la stratégie continue", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { deps, etat } = monde({ panne: "etapes", st: { annulation: { geste: "pose", le: "x", jusqua: "2027-04-17T00:00:00Z", avant: {} } } }), avant = etat();
    expect(await conclure("u", 7, CHOIX, NOW, deps)).toMatchObject({ ok: false, status: 500, code: "conclusion_ratee" });
    expect(etat()).toEqual(avant);
  });
});

describe("annuler une conclusion", () => {
  it("tout revient à l'identique, campagnes arrêtées par elle comprises", async () => {
    for (const taches of ["retirer", "garder"] as const) {
      const { w, deps, etat } = monde(), avant = etat();
      await conclure("u", 7, { ...CHOIX, taches }, NOW, deps);
      expect(await annuler("u", 7, "conclusion", plusTard(23), deps)).toEqual({ ok: true, geste: "conclusion" });
      expect(etat()).toEqual(avant); expect(w.st).toMatchObject({ statut: "en_cours", verdict: null, lecon: null, bilan: null, conclueLe: null });
    }
  });
  it("une campagne déjà en pause avant, ou relancée depuis, n'est pas touchée", async () => {
    const { w, deps } = monde(); await conclure("u", 7, { ...CHOIX, campagnes: "laisser" }, NOW, deps); w.campagnes[0].statut = "completed";
    await annuler("u", 7, "conclusion", plusTard(1), deps); expect(w.campagnes.map((c) => c.statut)).toEqual(["completed", "paused"]);
  });
  it("le geste d'avant reste annulable après", async () => {
    const pose = { geste: "modification", le: "2027-04-16T08:00:00Z", jusqua: "2027-04-17T08:00:00Z", avant: { x: 1 } } as any;
    const { w, deps } = monde({ st: { annulation: pose } }); await conclure("u", 7, CHOIX, NOW, deps); await annuler("u", 7, "conclusion", plusTard(1), deps); expect(w.st.annulation).toEqual(pose);
  });
  it("une autre stratégie a pris la suite : refus, rien ne bouge", async () => {
    const { w, deps, etat } = monde(); await conclure("u", 7, CHOIX, NOW, deps); w.autreEnCours = true; const avant = etat();
    expect(await annuler("u", 7, "conclusion", plusTard(1), deps)).toMatchObject({ ok: false, status: 409, code: "deja_en_cours" }); expect(etat()).toEqual(avant);
  });
  it("après 24 heures : trop tard", async () => {
    const { deps } = monde(); await conclure("u", 7, CHOIX, NOW, deps); expect(await annuler("u", 7, "conclusion", plusTard(25), deps)).toMatchObject({ ok: false, code: "expiree" });
  });
});
