// Défaire le dernier geste sur une stratégie, pendant 24 h. Chaque geste a noté dans `annulation.avant` les
// états exacts à remettre ; rien n'est supprimé, ce que le geste avait créé est rangé.
import type { Strategie } from "@shared/schema";
import type { Annulation, GesteAnnulable } from "@shared/strategie/types";
import type { TachePlacee } from "../fil/plan-placement-deps";
import { aujourdhuiParis } from "../repack-from";
import type { ChampsStrategie } from "./depot";
import { depsAnnuler } from "./poser-deps";
import { refus, type RefusGeste } from "./refus";
import { finDe } from "./suivre";

type ChampsObjectif = { title: string; status: string; dueDate: Date | null; targetValue: string | null };
export interface DepsAnnuler {
  strategie: (userId: string, id: number) => Promise<Strategie | null>;
  maj: (id: number, userId: string, champs: ChampsStrategie) => Promise<unknown>;
  /** `si` : seulement ceux qui ont encore ce statut. */
  majObjectifs: (userId: string, ids: number[], champs: Partial<ChampsObjectif>, si?: string) => Promise<void>;
  /** Toutes les étapes de l'objectif, finies comprises. */
  etapes: (userId: string, goalId: number) => Promise<{ id: number; status: string }[]>;
  majEtapes: (userId: string, ids: number[], champs: { status?: string; targetDate?: string | null; critique?: boolean }) => Promise<void>;
  majTaches: (userId: string, ids: number[], champs: { milestoneId?: number | null; archivedAt?: Date | null; scheduledDate?: string | null; scheduledTime?: string | null; scheduledEndTime?: string | null }) => Promise<void>;
  plansValides: (userId: string, goalId: number) => Promise<number[]>;
  majPlan: (userId: string, planId: number, champs: { statut?: "valide" | "remplace"; reglages?: unknown; retirees?: string[]; echeance?: string; echeanceSuggeree?: string | null }) => Promise<void>;
  placees: (userId: string, planId: number) => Promise<Map<string, TachePlacee>>;
  /** Les campagnes que Naya proposait pour cet objectif : retirées, rien n'avait été créé. */
  retirerPropositions: (userId: string, goalId: number) => Promise<number[]>;
  remettrePropositions: (userId: string, ids: number[]) => Promise<void>;
  brouillon: (userId: string, projectId: number) => Promise<Strategie | null>;
  enCours: (userId: string, projectId: number) => Promise<Strategie | null>;
  campagnes: (userId: string, ids: number[]) => Promise<{ id: number; nom: string; statut: string }[]>;
  changerCampagne: (userId: string, id: number, statut: "paused" | "active") => Promise<unknown>;
  /** La première heure libre à partir de ce jour. */
  premierLibre: (userId: string, depuis: string, minutes: number) => Promise<{ jour: string; heure: string }>;
  /** Une tâche qui revient peut tomber sur l'heure d'une autre. */
  replacerJournees: (userId: string, depuis: string) => Promise<unknown>;
}

/** Ce que la pose a trouvé en arrivant. */
export type AvantPose = {
  goalId: number | null;
  objectif: { cree: boolean; champs: (Omit<ChampsObjectif, "dueDate"> & { dueDate: string | null }) | null };
  /** Objectifs actifs passés en attente par la pose. */
  attente: number[];
  etapes: { id: number; status: string }[];
  /** La plus récente avant la pose : les suivantes sont les siennes. */
  derniereEtape: number;
  taches: { id: number; milestoneId: number }[];
  plans: number[];
};

const grouper = <T, K>(l: T[], cle: (x: T) => K): [K, T[]][] => {
  const m = new Map<K, T[]>();
  for (const x of l) m.set(cle(x), [...(m.get(cle(x)) ?? []), x]);
  return [...m];
};

/** Tout ce que la pose a changé reprend son état ; la stratégie redevient un brouillon. */
export async function defairePose(userId: string, st: Strategie, avant: AvantPose, deps: Omit<DepsAnnuler, "strategie" | "replacerJournees" | "premierLibre">): Promise<void> {
  const { goalId } = avant;
  if (goalId) {
    const siens = (await deps.plansValides(userId, goalId)).filter((p) => !avant.plans.includes(p));
    for (const planId of new Set([...siens, ...(st.planId ? [st.planId] : [])])) {
      const ouvertes = [...(await deps.placees(userId, planId)).values()].filter((t) => !t.completed && !t.archivee).flatMap((t) => t.parties ?? (t.porteur ? [] : [t.id]));
      if (ouvertes.length) await deps.majTaches(userId, ouvertes, { archivedAt: new Date() });
      await deps.majPlan(userId, planId, { statut: "remplace" });
    }
    const creees = (await deps.etapes(userId, goalId)).filter((e) => e.id > avant.derniereEtape).map((e) => e.id);
    if (creees.length) await deps.majEtapes(userId, creees, { status: "skipped" });
    await deps.retirerPropositions(userId, goalId);
  }
  for (const [status, l] of grouper(avant.etapes, (e) => e.status)) await deps.majEtapes(userId, l.map((e) => e.id), { status });
  for (const [milestoneId, l] of grouper(avant.taches, (t) => t.milestoneId)) await deps.majTaches(userId, l.map((t) => t.id), { milestoneId });
  for (const p of avant.plans) await deps.majPlan(userId, p, { statut: "valide" });
  if (goalId && avant.objectif.cree) await deps.majObjectifs(userId, [goalId], { status: "paused" });
  else if (goalId && avant.objectif.champs) {
    const { dueDate, ...champs } = avant.objectif.champs;
    await deps.majObjectifs(userId, [goalId], { ...champs, dueDate: dueDate ? new Date(dueDate) : null });
  }
  // Un objectif que la personne a terminé depuis reste terminé.
  if (avant.attente.length) await deps.majObjectifs(userId, avant.attente, { status: "active" }, "paused");
  await deps.maj(st.id, userId, {
    statut: "brouillon", goalId: null, planId: null, poseeLe: null, reference: [], changements: [], releves: [], attente: [], rattrapage: null, annulation: null,
    brouillon: st.brouillon ? { ...st.brouillon, goalId: goalId ?? st.brouillon.goalId } : null,
  });
}

type AvantRetrait = Pick<Strategie, "reference" | "changements"> & { reglages: unknown; retirees: string[]; taches: number[]; dessous?: Annulation | null };
async function defaireRetrait(userId: string, st: Strategie, avant: AvantRetrait, maintenant: Date, deps: DepsAnnuler): Promise<void> {
  if (st.planId) await deps.majPlan(userId, st.planId, { reglages: avant.reglages, retirees: avant.retirees });
  if (avant.taches.length) await deps.majTaches(userId, avant.taches, { archivedAt: null });
  await deps.maj(st.id, userId, { reference: avant.reference, changements: avant.changements, annulation: avant.dessous ?? null });
  if (avant.taches.length) await deps.replacerJournees(userId, aujourdhuiParis(maintenant));
}

/** Les dates d'avant une modification. `plan` null : seul le point d'arrêt avait changé. */
export type AvantModification = {
  strategie: Pick<Strategie, "echeance" | "heuresSemaine" | "arretDate" | "arretSeuil" | "reference" | "changements">;
  plan: { echeance: string; reglages: unknown; echeanceSuggeree: string | null; objectifDate: string | null; /** Les tâches qui existaient. */ cles: string[] } | null;
  etapes: { id: number; targetDate: string | null; critique: boolean }[];
  /** `pose` : le jour que la modification leur a donné. */
  taches: { id: number; scheduledDate: string | null; scheduledTime: string | null; scheduledEndTime: string | null; pose?: string }[];
  dessous: Annulation | null;
};
const DUREE_TACHE = 45;

export async function defaireModification(userId: string, st: Strategie, avant: AvantModification, maintenant: Date, deps: Pick<DepsAnnuler, "maj" | "majPlan" | "majObjectifs" | "majEtapes" | "majTaches" | "placees" | "premierLibre" | "replacerJournees">): Promise<void> {
  if (avant.plan && st.planId) {
    const { objectifDate, cles, ...plan } = avant.plan;
    await deps.majPlan(userId, st.planId, plan);
    if (st.goalId) await deps.majObjectifs(userId, [st.goalId], { dueDate: objectifDate ? new Date(objectifDate) : null });
    for (const { id, ...champs } of avant.etapes) await deps.majEtapes(userId, [id], champs);
    const placees = [...(await deps.placees(userId, st.planId))], parId = new Map(placees.map(([, t]) => [t.id, t]));
    for (const { id, pose, ...champs } of avant.taches) {
      // Faite, placée à la main ou replacée depuis : elle reste où elle est.
      const t = parId.get(id);
      if (!t || (!t.completed && !t.jourChoisi && (!pose || t.jour === pose))) await deps.majTaches(userId, [id], champs);
    }
    // Une tâche entrée dans le planning depuis reprend le jour que le plan lui donnait.
    const connues = new Set(cles), aujourdhui = aujourdhuiParis(maintenant), jours = new Map(avant.strategie.reference.map((i) => [i.cle, i.jour]));
    for (const [cle, t] of placees) {
      const jour = jours.get(cle);
      if (connues.has(cle) || t.completed || t.archivee || t.jourChoisi || !jour || jour <= aujourdhui || jour === t.jour) continue;
      const libre = await deps.premierLibre(userId, jour, DUREE_TACHE);
      await deps.majTaches(userId, [t.id], { scheduledDate: libre.jour, scheduledTime: libre.heure, scheduledEndTime: finDe(libre.heure, DUREE_TACHE) });
    }
    if (avant.taches.length) await deps.replacerJournees(userId, aujourdhui);
  }
  await deps.maj(st.id, userId, { ...avant.strategie, annulation: avant.dessous });
}

/** Ce que la conclusion a trouvé, et ce qu'elle a vraiment arrêté. */
export type AvantConclusion = {
  objectif: string | null; plans: number[]; etapes: { id: number; status: string }[]; archivees: number[]; detachees: { id: number; milestoneId: number }[];
  campagnes: number[]; propositions: number[]; rattrapage: Strategie["rattrapage"]; dessous: Annulation | null;
};
export async function defaireConclusion(userId: string, st: Strategie, avant: AvantConclusion, deps: Omit<DepsAnnuler, "strategie">): Promise<void> {
  for (const p of avant.plans) await deps.majPlan(userId, p, { statut: "valide" });
  for (const [status, l] of grouper(avant.etapes, (e) => e.status)) await deps.majEtapes(userId, l.map((e) => e.id), { status });
  if (st.goalId && avant.objectif) await deps.majObjectifs(userId, [st.goalId], { status: avant.objectif });
  if (avant.archivees.length) await deps.majTaches(userId, avant.archivees, { archivedAt: null });
  for (const [milestoneId, l] of grouper(avant.detachees, (t) => t.milestoneId)) await deps.majTaches(userId, l.map((t) => t.id), { milestoneId });
  if (avant.propositions.length) await deps.remettrePropositions(userId, avant.propositions);
  // Une campagne que la personne a changée entre-temps garde son nouvel état.
  const arretees = avant.campagnes.length ? (await deps.campagnes(userId, avant.campagnes)).filter((c) => c.statut === "paused") : [];
  for (const c of arretees) await deps.changerCampagne(userId, c.id, "active");
  await deps.maj(st.id, userId, { statut: "en_cours", verdict: null, lecon: null, bilan: null, conclueLe: null, rattrapage: avant.rattrapage, annulation: avant.dessous });
}

/** `geste` : celui que la page montrait. Un autre onglet a pu l'annuler déjà : on ne défait pas ce qui était dessous. */
export async function annuler(userId: string, id: number, geste: string, maintenant: Date, deps: DepsAnnuler = depsAnnuler): Promise<{ ok: true; geste: GesteAnnulable } | RefusGeste> {
  const st = await deps.strategie(userId, id);
  if (!st) return refus(404, "introuvable", "Stratégie introuvable.");
  const a = st.annulation;
  if (!a) return refus(409, "rien", "Il n'y a plus rien à annuler.");
  if (a.geste !== geste) return refus(409, "autre_geste", "Ce geste a déjà été annulé.");
  if (new Date(a.jusqua) <= maintenant) return refus(409, "expiree", "Ce geste date de plus de 24 heures : il ne s'annule plus.");
  if (a.geste === "pose") {
    if (st.planId && [...(await deps.placees(userId, st.planId)).values()].some((t) => t.completed)) return refus(409, "entamee", "Une tâche de cette stratégie est déjà faite.");
    if (await deps.brouillon(userId, st.projectId)) return refus(409, "autre_brouillon", "Une autre stratégie se prépare déjà dans ce projet.");
    await defairePose(userId, st, a.avant as AvantPose, deps);
  } else if (a.geste === "retrait") await defaireRetrait(userId, st, a.avant as unknown as AvantRetrait, maintenant, deps);
  else if (a.geste === "modification") await defaireModification(userId, st, a.avant as unknown as AvantModification, maintenant, deps);
  else if (a.geste === "conclusion") {
    if (await deps.enCours(userId, st.projectId)) return refus(409, "deja_en_cours", "Ce projet a déjà une stratégie en cours.");
    await defaireConclusion(userId, st, a.avant as unknown as AvantConclusion, deps);
  } else return refus(409, "rien", "Il n'y a plus rien à annuler.");
  return { ok: true, geste: a.geste };
}
