// Pour les tests de la pose et de son annulation : un projet en mémoire (objectifs, étapes, tâches, plans).
import type { Strategie } from "@shared/schema";
import type { Brouillon, ItemPhoto } from "@shared/strategie/types";
import { BIBLIOTHEQUE } from "../methodes/bibliotheque";
import type { PlanPrepare } from "../methodes/preparer";
import type { DepsAnnuler } from "./annuler";
import { signaturePlan } from "./facons";
import type { DepsPoser } from "./poser";

export const MAINTENANT = new Date("2027-01-22T09:00:00Z");
export const plus = (heures: number) => new Date(MAINTENANT.getTime() + heures * 3600_000);
const m = BIBLIOTHEQUE.find((x) => x.facons?.length)!, f = m.facons![0];
export const FACON = { titre: f.titre, complement: f.complement, detail: f.detail, source: "methode" as const, noeuds: f.noeuds };
export const PLAN: PlanPrepare = {
  methodeId: m.id, methodeVersion: m.version, provisoire: false, methode: null, pointDeDepart: {}, ajouts: [],
  reglages: m.leviers.filter((l) => !f.noeuds.includes(l.id)).map((l) => ({ id: l.id, actif: false })), echeance: "2027-04-30", echeanceProposee: false, aujourdhui: "2027-01-22", retirees: [],
};
export const PHOTO: ItemPhoto[] = ["liste-cibles", "offre-entree"].map((n, i) => ({ noeud: n, cle: `${n}|etape`, titre: n, etape: 1, jour: `2027-01-2${5 + i}` }));
const sans: Brouillon = {
  etape: 3, goalId: 40, but: "Signer 3 clients", mesure: "clients", unite: "", depart: null, cible: 3, echeance: "2027-04-30", facons: [FACON], choix: 0, idee: "", heures: 5,
  plan: PLAN, retirees: [], arret: { date: "2027-03-12", mesure: "rendez_vous", seuil: 2 }, attente: [43],
};
export const brouillon = (o: Partial<Brouillon> = {}): Brouillon => { const b = { ...sans, ...o }; return { ...b, planPour: o.planPour ?? signaturePlan(b) ?? undefined }; };

type Tache = { id: number; milestoneId: number | null; planId: number | null; cle: string; completed: boolean; archivedAt: Date | null };
export function monde(o: { b?: Partial<Brouillon>; objectifs?: any[]; panne?: "etapes" | "placement"; valeur?: number | null } = {}) {
  const w = {
    st: { id: 7, userId: "u", projectId: 1, goalId: null, planId: null, statut: "brouillon", but: "Signer 3 clients", brouillon: brouillon(o.b), reference: [], changements: [], releves: [], attente: [], annulation: null, rattrapage: null, poseeLe: null } as any as Strategie,
    objectifs: o.objectifs ?? [
      { id: 40, title: "Premier client", status: "active", dueDate: null, targetValue: null }, { id: 43, title: "Refaire le site", status: "active", dueDate: null, targetValue: null },
      { id: 44, title: "Podcast", status: "active", dueDate: null, targetValue: null }],
    etapes: [{ id: 11, goalId: 40, status: "completed" }, { id: 12, goalId: 40, status: "active" }, { id: 13, goalId: 40, status: "locked" }, { id: 14, goalId: 40, status: "locked" }] as { id: number; goalId: number; status: string }[],
    taches: [{ id: 100, milestoneId: 12, planId: 3, cle: "vieille|etape", completed: false, archivedAt: null }, { id: 101, milestoneId: 12, planId: null, cle: "", completed: true, archivedAt: null }] as Tache[],
    plans: [{ id: 3, goalId: 40, statut: "valide" }] as { id: number; goalId: number; statut: string; reglages?: unknown; retirees?: unknown }[],
    campagnes: 0, couches: [] as number[], retires: [] as number[], replaces: 0, planAuPlacement: undefined as number | null | undefined,
  };
  const ids = <T extends { id: number }>(l: T[], v: number[]) => l.filter((x) => v.includes(x.id));
  const communs = {
    strategie: async (u: string, id: number) => (u === "u" && id === 7 ? w.st : null),
    maj: async (_i: number, _u: string, c: any) => { Object.assign(w.st, c); return w.st; },
    majObjectifs: async (_u: string, v: number[], c: any, si?: string) => { ids(w.objectifs, v).filter((x) => !si || x.status === si).forEach((x) => Object.assign(x, c)); },
    etapes: async (_u: string, goalId: number) => w.etapes.filter((e) => e.goalId === goalId),
    majEtapes: async (_u: string, v: number[], c: any) => { ids(w.etapes, v).forEach((x) => Object.assign(x, c)); },
    majTaches: async (_u: string, v: number[], c: any) => { ids(w.taches, v).forEach((x) => Object.assign(x, c)); },
    plansValides: async (_u: string, goalId: number) => w.plans.filter((p) => p.goalId === goalId && p.statut === "valide").map((p) => p.id),
    majPlan: async (_u: string, id: number, c: any) => { ids(w.plans, [id]).forEach((x) => Object.assign(x, c)); },
    placees: async (_u: string, planId: number) => new Map(w.taches.filter((t) => t.planId === planId).map((t) => [t.cle, { id: t.id, completed: t.completed, completedAt: null, titre: t.cle, noeud: t.cle, archivee: !!t.archivedAt }])),
    retirerPropositions: async (_u: string, goalId: number) => { w.retires.push(goalId); return []; }, remettrePropositions: async () => {},
    brouillon: async () => null as Strategie | null, enCours: async () => (w.st.statut === "en_cours" ? w.st : null), campagnes: async () => [], changerCampagne: async () => {},
  };
  const poser: DepsPoser = {
    ...communs,
    passerEnCours: async (_i, _u, c) => (w.st.statut === "brouillon" ? Object.assign(w.st, c, { statut: "en_cours" }) : null),
    mesures: async () => [{ mesure: "clients", unite: "", valeur: o.valeur ?? 1, parSemaine: null, conseillee: true }, { mesure: "abonnes:12", unite: "Instagram", valeur: o.valeur ?? 1240, parSemaine: 5, conseillee: false }, { mesure: "main", unite: "", valeur: null, parSemaine: null, conseillee: false }],
    preparer: async (_u, b) => ({ plan: b.plan as PlanPrepare, photo: PHOTO, minutes: 200, depasse: false, tropCourte: null, remplace: 3, pour: "p", retirees: [], horsPlan: [], etapes: [], outils: [] }),
    objectifs: async () => w.objectifs.map((x) => ({ ...x })),
    creerObjectif: async (_p, c) => { const id = 90; w.objectifs.push({ id, ...c }); return id; },
    tachesOuvertes: async (_u, v) => w.taches.filter((t) => t.milestoneId !== null && v.includes(t.milestoneId) && !t.completed).map((t) => ({ id: t.id, milestoneId: t.milestoneId! })),
    executer: async (_u, goalId, _plan, _m, avantPlacement) => {
      w.etapes.push({ id: 21, goalId, status: "active" });
      if (o.panne === "etapes") throw new Error("base coupée");
      w.etapes.push({ id: 22, goalId, status: "locked" });
      w.plans.forEach((p) => { if (p.goalId === goalId) p.statut = "remplace"; });
      w.plans.push({ id: 9, goalId, statut: "valide" });
      await avantPlacement(9);
      w.planAuPlacement = w.st.planId;
      if (o.panne === "placement") return { creees: 0, reporte: true };
      PHOTO.forEach((p, i) => w.taches.push({ id: 200 + i, milestoneId: 21, planId: 9, cle: p.cle, completed: false, archivedAt: null }));
      return { creees: PHOTO.length, reporte: false };
    },
    proposerCouche: async (_u, goalId) => { w.couches.push(goalId); },
  };
  const annuler: DepsAnnuler = { ...communs, replacerJournees: async () => { w.replaces++; }, premierLibre: async (_u, jour) => ({ jour, heure: "10:00" }) };
  return { w, poser, annuler };
}
