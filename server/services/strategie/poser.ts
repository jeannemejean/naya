// Poser une stratégie : le brouillon devient la stratégie en cours, son plan crée ses étapes et ses premières
// tâches. Un double clic ne pose qu'une fois ; une création qui échoue rend le brouillon, tel qu'il était.
import { parMessages } from "./vue";
import type { Strategie } from "@shared/schema";
import type { Brouillon } from "@shared/strategie/types";
import { validerArret, validerBut } from "@shared/strategie/valider";
import type { MesureProposee } from "@shared/strategie/vue";
import { friseDuPlan, type PlanPrepare } from "../methodes/preparer";
import { aujourdhuiParis } from "../repack-from";
import { defairePose, type AvantPose, type DepsAnnuler } from "./annuler";
import type { ChampsStrategie } from "./depot";
import { faconChoisie, signaturePlan, type PlanDeFacon } from "./facons";
import { depsPoser } from "./poser-deps";
import { refus, type RefusGeste } from "./refus";
import { annulable, cibleEcrite } from "./suivre";

export type ObjectifPose = { id: number; title: string; status: string; dueDate: Date | null; targetValue: string | null };
export interface DepsPoser extends Omit<DepsAnnuler, "replacerJournees" | "premierLibre"> {
  enCours: (userId: string, projectId: number) => Promise<Strategie | null>;
  /** null : un autre geste l'a déjà posée. */
  passerEnCours: (id: number, userId: string, champs: ChampsStrategie) => Promise<Strategie | null>;
  mesures: (userId: string, projectId: number, maintenant: Date) => Promise<MesureProposee[]>;
  preparer: (userId: string, b: Brouillon, projectId: number, maintenant: Date) => Promise<PlanDeFacon | { erreur: string }>;
  objectifs: (userId: string, projectId: number) => Promise<ObjectifPose[]>;
  creerObjectif: (projectId: number, champs: { title: string; status: string; dueDate: Date; targetValue: string }) => Promise<number>;
  tachesOuvertes: (userId: string, etapeIds: number[]) => Promise<{ id: number; milestoneId: number }[]>;
  /** Crée les étapes et le plan, appelle `avantPlacement`, puis place les premières tâches. Lève si le plan n'a pas été créé. */
  executer: (userId: string, goalId: number, plan: PlanPrepare, maintenant: Date, avantPlacement: (planId: number) => Promise<void>) => Promise<{ creees: number; reporte: boolean }>;
  /** Prépare une campagne de prospection à valider. Ne crée rien. */
  proposerCouche: (userId: string, goalId: number, maintenant: Date) => Promise<unknown>;
}

const FINIES = new Set(["completed", "skipped"]);
const DEJA = () => refus(409, "deja_posee", "Cette stratégie est déjà posée.");

/** Le chiffre au moment de la pose. Rendez-vous et réponses se comptent à partir d'elle. */
function departDe(b: Brouillon, connue: MesureProposee | undefined): { depart: number | null; valeur: number | null } {
  if (b.mesure?.startsWith("abonnes:")) return { depart: connue?.valeur ?? null, valeur: connue?.valeur ?? null };
  if (b.mesure === "clients") return { depart: connue?.valeur ?? 0, valeur: 0 };
  return b.mesure === "main" ? { depart: b.depart ?? 0, valeur: b.depart ?? 0 } : { depart: 0, valeur: 0 };
}

export async function poser(
  userId: string, id: number, maintenant: Date, deps: DepsPoser = depsPoser,
): Promise<{ ok: true; taches: number; placementReporte: boolean; campagne: boolean } | RefusGeste> {
  const st = await deps.strategie(userId, id);
  if (!st) return refus(404, "introuvable", "Stratégie introuvable.");
  const b = st.brouillon;
  if (st.statut !== "brouillon" || !b || (await deps.enCours(userId, st.projectId))) return DEJA();

  const aujourdhui = aujourdhuiParis(maintenant), connue = (await deps.mesures(userId, st.projectId, maintenant)).find((m) => m.mesure === b.mesure);
  // Un nombre laissé vide : pas de point d'arrêt.
  const arret = b.arret?.seuil ? b.arret : null;
  const unite = b.mesure === "main" ? b.unite.trim() : connue?.unite ?? "", { depart, valeur } = departDe(b, connue), facon = faconChoisie(b);
  const code = validerBut({ ...b, mesure: connue ? b.mesure : null, unite, valeur, aujourdhui })
    ?? (!facon ? "facon_manque" : !b.plan || b.planPour !== signaturePlan(b) ? "plan_a_revoir" : validerArret(arret, { aujourdhui, echeance: b.echeance!, mesure: b.mesure, cible: b.cible }));
  if (code) return refus(400, code, "Il manque quelque chose avant de poser cette stratégie.");
  // Recalculé pour aujourd'hui : le brouillon peut dater d'hier. Même façon, donc aucun appel à l'IA.
  const p = await deps.preparer(userId, b, st.projectId, maintenant);
  if ("erreur" in p) return refus(502, "indisponible", "Naya n'a pas pu préparer ce plan.");
  if (!p.photo.length) return refus(400, "plan_vide", "Ce plan n'a plus aucune tâche.");
  if (p.tropCourte) return refus(400, "date_courte", "Ce plan ne tient pas avant cette date.");

  const objectifs = await deps.objectifs(userId, st.projectId), objectif = objectifs.find((o) => o.id === b.goalId) ?? null;
  const etapes = objectif ? await deps.etapes(userId, objectif.id) : [], ouvertes = etapes.filter((e) => !FINIES.has(e.status));
  const [taches, plans] = objectif ? await Promise.all([ouvertes.length ? deps.tachesOuvertes(userId, ouvertes.map((e) => e.id)) : [], deps.plansValides(userId, objectif.id)]) : [[], []];
  const avant: AvantPose = {
    goalId: objectif?.id ?? null,
    objectif: { cree: !objectif, champs: objectif ? { title: objectif.title, status: objectif.status, targetValue: objectif.targetValue, dueDate: objectif.dueDate?.toISOString() ?? null } : null },
    attente: objectifs.filter((o) => o.status === "active" && o.id !== objectif?.id && b.attente.includes(o.id)).map((o) => o.id),
    etapes: ouvertes.map(({ id, status }) => ({ id, status })), derniereEtape: Math.max(0, ...etapes.map((e) => e.id)), taches: taches.map((t) => ({ id: t.id, milestoneId: t.milestoneId })), plans,
  };

  const posee = await deps.passerEnCours(id, userId, {
    goalId: avant.goalId, but: b.but.trim(), mesure: b.mesure, unite, depart, cible: b.cible, echeance: b.echeance, echeanceInitiale: b.echeance, facon, heuresSemaine: b.heures ?? null,
    arretDate: arret?.date ?? null, arretInitial: arret?.date ?? null, arretMesure: arret?.mesure ?? null, arretSeuil: arret?.seuil ?? null,
    attente: avant.attente, reference: p.photo, poseeLe: aujourdhui, annulation: annulable("pose", maintenant, avant),
  });
  if (!posee) return DEJA();
  try {
    const champs = { title: b.but.trim(), status: "active", dueDate: new Date(`${b.echeance}T12:00:00Z`), targetValue: cibleEcrite(b.mesure!, unite, b.cible!) };
    if (avant.goalId === null) {
      avant.goalId = await deps.creerObjectif(st.projectId, champs);
      await deps.maj(id, userId, { goalId: avant.goalId, annulation: annulable("pose", maintenant, avant) });
    } else await deps.majObjectifs(userId, [avant.goalId], champs);
    if (avant.attente.length) await deps.majObjectifs(userId, avant.attente, { status: "paused" });
    // Les tâches de ces étapes restent dans le projet, sans étape.
    if (avant.taches.length) await deps.majTaches(userId, avant.taches.map((t) => t.id), { milestoneId: null });
    if (avant.etapes.length) await deps.majEtapes(userId, avant.etapes.map((e) => e.id), { status: "skipped" });
    // La stratégie connaît son plan avant le placement : chaque tâche prend son jour de la photo.
    const { creees, reporte } = await deps.executer(userId, avant.goalId, p.plan, maintenant, async (planId) => { await deps.maj(id, userId, { planId }); });
    const campagne = parMessages(friseDuPlan(p.plan));
    if (campagne) {
      void Promise.resolve().then(() => deps.proposerCouche(userId, avant.goalId!, maintenant)).catch((e: any) => console.error("[strategie] campagne à proposer :", e?.message ?? e));
    }
    return { ok: true, taches: creees, placementReporte: reporte, campagne };
  } catch (e: any) {
    console.error(`[strategie] pose de la stratégie ${id} :`, e?.message ?? e);
    await defairePose(userId, (await deps.strategie(userId, id)) ?? posee, avant, deps);
    return refus(500, "pose_ratee", "Naya n'a pas pu poser cette stratégie. Tes réponses sont gardées.");
  }
}
