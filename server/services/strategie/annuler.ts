// Défaire le dernier geste sur une stratégie, pendant 24 h. Chaque geste a noté dans `annulation.avant` les
// états exacts à remettre ; rien n'est supprimé, ce que le geste avait créé est rangé.
import type { Strategie } from "@shared/schema";
import type { Annulation, GesteAnnulable } from "@shared/strategie/types";
import type { TachePlacee } from "../fil/plan-placement-deps";
import { aujourdhuiParis } from "../repack-from";
import type { ChampsStrategie } from "./depot";
import { depsAnnuler } from "./poser-deps";
import { refus, type RefusGeste } from "./refus";

type ChampsObjectif = { title: string; status: string; dueDate: Date | null; targetValue: string | null };
export interface DepsAnnuler {
  strategie: (userId: string, id: number) => Promise<Strategie | null>;
  maj: (id: number, userId: string, champs: ChampsStrategie) => Promise<unknown>;
  majObjectifs: (userId: string, ids: number[], champs: Partial<ChampsObjectif>) => Promise<void>;
  /** Toutes les étapes de l'objectif, finies comprises. */
  etapes: (userId: string, goalId: number) => Promise<{ id: number; status: string }[]>;
  majEtapes: (userId: string, ids: number[], champs: { status: string }) => Promise<void>;
  majTaches: (userId: string, ids: number[], champs: { milestoneId?: number | null; archivedAt?: Date | null }) => Promise<void>;
  plansValides: (userId: string, goalId: number) => Promise<number[]>;
  majPlan: (userId: string, planId: number, champs: { statut?: "valide" | "remplace"; reglages?: unknown; retirees?: string[] }) => Promise<void>;
  placees: (userId: string, planId: number) => Promise<Map<string, TachePlacee>>;
  /** Les campagnes que Naya proposait pour cet objectif : retirées, rien n'avait été créé. */
  retirerPropositions: (userId: string, goalId: number) => Promise<void>;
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
export async function defairePose(userId: string, st: Strategie, avant: AvantPose, deps: Omit<DepsAnnuler, "strategie" | "replacerJournees">): Promise<void> {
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
  if (avant.attente.length) await deps.majObjectifs(userId, avant.attente, { status: "active" });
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

export async function annuler(userId: string, id: number, maintenant: Date, deps: DepsAnnuler = depsAnnuler): Promise<{ ok: true; geste: GesteAnnulable } | RefusGeste> {
  const st = await deps.strategie(userId, id);
  if (!st) return refus(404, "introuvable", "Stratégie introuvable.");
  const a = st.annulation;
  if (!a) return refus(409, "rien", "Il n'y a plus rien à annuler.");
  if (new Date(a.jusqua) <= maintenant) return refus(409, "expiree", "Ce geste date de plus de 24 heures : il ne s'annule plus.");
  if (a.geste === "pose") {
    if (st.planId && [...(await deps.placees(userId, st.planId)).values()].some((t) => t.completed)) return refus(409, "entamee", "Une tâche de cette stratégie est déjà faite.");
    await defairePose(userId, st, a.avant as AvantPose, deps);
  } else if (a.geste === "retrait") await defaireRetrait(userId, st, a.avant as unknown as AvantRetrait, maintenant, deps);
  else return refus(409, "rien", "Il n'y a plus rien à annuler.");
  return { ok: true, geste: a.geste };
}
