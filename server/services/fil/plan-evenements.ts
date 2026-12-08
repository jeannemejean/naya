// Les signaux du plan à rebours (spec 2026-12-02, §2 et décision 6), lus au passage du matin avant
// le placement : une réponse positive à la prospection fait avancer la frise, comme une phase dont
// toutes les étapes sont cochées ; un réel qui marche
// propose un prolongement. Chaque signal traité est noté sur le plan (`evenements`) : une avance
// annulée ne revient pas le lendemain. Tout passe par le journal de la reprise (annulable).
import { randomUUID } from "crypto";
import { friseDuPlan } from "../methodes/preparer";
import type { Frise } from "../methodes/frise";
import { etapeEnCours, jourPlus, planPrepareDe } from "./plan-placement";
import { depsEvenements, type DepsEvenements } from "./plan-evenements-deps";
import type { StatPostMc } from "../metricool/client";
import { articlesActifPour } from "../articles/interrupteur";

const JOUR = 86_400_000;
/** Réels mesurés au minimum pour qu'une médiane ait un sens. */
const MIN_REELS = 5;

/** Leviers dont le module voit les réponses des prospects. */
const MODULES_REPONSE = new Set(["prospection", "envois"]);

/**
 * PURE. La phase qu'une réponse positive fait atteindre : la plus petite phase d'une étape visée,
 * par un `declenche` sans délai, par un levier de prospection ou d'envois.
 */
export function phaseVisee(frise: Frise): number | null {
  const phaseEtape = new Map<string, number>();
  for (const p of frise.phases) for (const e of p.etapes) phaseEtape.set(e.id, p.numero);
  let visee: number | null = null;
  for (const p of frise.phases) for (const l of p.leviers) {
    if (!l.module || !MODULES_REPONSE.has(l.module)) continue;
    for (const d of l.declenche) {
      const ph = phaseEtape.get(d.cible);
      if (ph != null && !d.delaisJours?.length && (visee == null || ph < visee)) visee = ph;
    }
  }
  return visee;
}

/** PURE. Les phases à confirmer, de la phase active jusqu'à la visée (exclue), jamais par-dessus une critique ouverte. */
export function phasesAFranchir(active: number, visee: number, critiquesOuvertes: Set<number>): number[] {
  const res: number[] = [];
  for (let p = active; p < visee; p++) {
    if (critiquesOuvertes.has(p)) break;
    res.push(p);
  }
  return res;
}

/**
 * PURE. Un réel publié dans les 7 derniers jours qui fait au moins 2 fois la médiane des vues des
 * réels sur 90 jours (≥ 5 réels mesurés, médiane non nulle). Le meilleur ratio l'emporte.
 */
export function reelRemarquable(stats: StatPostMc[], maintenant: Date, dejaVus: Set<string>): { cle: string; texte: string; ratio: number } | null {
  const mesures = stats.filter((s) => s.reseau === "instagram_reels" && s.vues != null
    && maintenant.getTime() - Date.parse(s.publieLe) <= 90 * JOUR);
  if (mesures.length < MIN_REELS) return null;
  const vues = mesures.map((s) => s.vues!).sort((a, b) => a - b);
  const m = vues.length;
  const mediane = m % 2 ? vues[(m - 1) / 2] : (vues[m / 2 - 1] + vues[m / 2]) / 2;
  if (!(mediane > 0)) return null;
  let meilleur: { cle: string; texte: string; ratio: number } | null = null;
  for (const s of mesures) {
    const age = maintenant.getTime() - Date.parse(s.publieLe);
    if (age < 0 || age > 7 * JOUR) continue;
    const ratio = Math.round((s.vues! / mediane) * 10) / 10;
    const cle = `reel|${s.url ?? s.publieLe}`;
    if (ratio < 2 || dejaVus.has(cle)) continue;
    if (!meilleur || ratio > meilleur.ratio) meilleur = { cle, texte: s.texte, ratio };
  }
  return meilleur;
}

async function reelQuiMarche(
  userId: string, planId: number, ligne: { goalId: number; jalons: unknown }, projectId: number,
  vus: Set<string>, maintenant: Date, aujourdhui: string, deps: DepsEvenements,
): Promise<void> {
  // Chantier D : l'article de la semaine prolonge déjà le Reel qui a marché (pas de doublon).
  if (articlesActifPour(userId)) return;
  if (deps.estPremierPlan && !(await deps.estPremierPlan(userId, planId, projectId))) return;
  const stats = await deps.reels(userId, projectId, maintenant).catch(() => null);
  if (!stats) return;
  const r = reelRemarquable(stats, maintenant, vus);
  if (!r) return;
  const jalons = (ligne.jalons as { phase: number; milestoneId: number }[]) ?? [];
  const enCours = etapeEnCours(await deps.etapes(userId, ligne.goalId));
  if (!enCours || !jalons.some((j) => j.milestoneId === enCours.id)) return;
  const poser = (jour: string) => deps.creer(userId, {
    title: `Prolonger le réel « ${r.texte.slice(0, 60)} » : article Substack ou réel dérivé`,
    type: "planning", category: "planning", priority: 2,
    projectId, goalId: ligne.goalId, milestoneId: enCours.id, scheduledDate: jour, estimatedDuration: 45,
    source: "plan_rebours", critique: false, pourquoi: `Il fait ${r.ratio.toFixed(1).replace(".", ",")} fois ta médiane de vues.`,
    actionData: { planId, cle: r.cle, noeud: "reel" },
  });
  // Un jour non travaillé : le jour suivant (une semaine au plus).
  let jour = aujourdhui;
  let res = await poser(jour);
  for (let i = 0; i < 7 && !res.ok && /work days|jour (non )?travaill/i.test(res.message ?? ""); i++) {
    jour = jourPlus(jour, 1);
    res = await poser(jour);
  }
  if (!res.ok) { console.warn(`[fil/plan] prolongement du réel refusé : ${res.message ?? res.status}`); return; }
  const t = res.tache as any;
  await deps.journal([{
    userId, lot: randomUUID(), taskId: t.id, action: "declenche", raison: `Un réel marche : il fait ${r.ratio.toFixed(1).replace(".", ",")} fois ta médiane de vues.`,
    avant: {}, apres: { title: t.title ?? null, scheduledDate: jour },
  }]);
  await deps.noterEvenements(planId, [r.cle]);
}

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

async function reponsePositive(
  userId: string, planId: number, ligne: { goalId: number; jalons: unknown; createdAt: Date | null }, frise: Frise,
  projectId: number, vus: Set<string>, aujourdhui: string, deps: DepsEvenements,
): Promise<void> {
  const reponses = (await deps.reponsesPositives(userId, projectId, ligne.createdAt ?? new Date(0)))
    .filter((r) => !vus.has(`rep|${r.id}`));
  if (!reponses.length) return;
  const visee = phaseVisee(frise);
  const jalons = (ligne.jalons as { phase: number; milestoneId: number }[]) ?? [];
  const etapes = await deps.etapes(userId, ligne.goalId);
  const active = jalons.find((j) => j.milestoneId === etapeEnCours(etapes)?.id)?.phase;
  if (visee != null && active != null && active < visee) {
    const entre = jalons.filter((j) => j.phase >= active && j.phase < visee);
    const ouvertes = await deps.critiquesOuvertes(userId, entre.map((j) => j.milestoneId));
    const phasesCritiques = new Set(entre.filter((j) => ouvertes.has(j.milestoneId)).map((j) => j.phase));
    const aFranchir = phasesAFranchir(active, visee, phasesCritiques);
    // Avance bloquée par une fondation ouverte : la réponse reste à traiter (elle fera avancer la
    // frise quand la fondation sera faite).
    if (!aFranchir.length) return;
    {
      const titre = (phase: number) => etapes.find((e) => e.id === jalons.find((j) => j.phase === phase)?.milestoneId)?.title ?? "";
      const avant = etapes.map((e) => ({ id: e.id, status: e.status, completedAt: iso(e.completedAt), activatedAt: iso(e.activatedAt) }));
      for (const p of aFranchir) await deps.confirmer(jalons.find((j) => j.phase === p)!.milestoneId);
      await deps.journal([{
        userId, lot: randomUUID(), taskId: null, contentId: null, action: "phase_avancee",
        raison: "Un prospect a répondu positivement : la frise avance.",
        avant: { title: titre(active), etapes: avant },
        apres: { title: titre(aFranchir.at(-1)! + 1), scheduledDate: aujourdhui },
      }]);
    }
  }
  await deps.noterEvenements(planId, reponses.map((r) => `rep|${r.id}`));
}

/**
 * Toutes les étapes de la phase en cours sont cochées : Naya termine la phase et ouvre la suivante
 * (3 déc. 2026 : rien d'autre ne fermait la phase 1). Une seule fois par phase (`fin|<jalon>`) :
 * annulée, elle ne se refait pas le lendemain.
 */
async function phaseTerminee(
  userId: string, planId: number, ligne: { goalId: number; jalons: unknown }, frise: Frise,
  vus: Set<string>, aujourdhui: string, deps: DepsEvenements,
): Promise<void> {
  if (!deps.etapesPlacees) return;
  const jalons = (ligne.jalons as { phase: number; milestoneId: number }[]) ?? [];
  const etapes = await deps.etapes(userId, ligne.goalId);
  const active = jalons.find((j) => j.milestoneId === etapeEnCours(etapes)?.id);
  if (!active || vus.has(`fin|${active.milestoneId}`)) return;
  const cles = (frise.phases.find((p) => p.numero === active.phase)?.etapes ?? []).map((e) => `${e.id}|etape`);
  if (!cles.length) return;
  const placees = await deps.etapesPlacees(userId, planId);
  if (!cles.every((c) => placees.get(c)?.completed)) return;
  const titre = (phase: number) => etapes.find((e) => e.id === jalons.find((j) => j.phase === phase)?.milestoneId)?.title ?? "";
  const avant = etapes.map((e) => ({ id: e.id, status: e.status, completedAt: iso(e.completedAt), activatedAt: iso(e.activatedAt) }));
  await deps.confirmer(active.milestoneId);
  await deps.journal([{
    userId, lot: randomUUID(), taskId: null, contentId: null, action: "phase_avancee",
    raison: "Toutes les étapes de cette phase sont faites : la frise passe à la suivante.",
    avant: { title: titre(active.phase), etapes: avant },
    apres: { title: titre(active.phase + 1), scheduledDate: aujourdhui },
  }]);
  await deps.noterEvenements(planId, [`fin|${active.milestoneId}`]);
}

/** Lit les signaux d'un plan et agit. Ne lève jamais. */
export async function traiterEvenements(userId: string, planId: number, maintenant: Date, deps: DepsEvenements = depsEvenements): Promise<void> {
  try {
    const ligne = await deps.lirePlan(userId, planId);
    if (!ligne || ligne.statut !== "valide") return;
    const projectId = await deps.projetDe(userId, ligne.goalId);
    if (projectId == null) return;
    const frise = friseDuPlan(planPrepareDe(ligne));
    const vus = new Set((ligne.evenements as string[] | null) ?? []);
    const aujourdhui = deps.aujourdhui(maintenant);
    await reponsePositive(userId, planId, ligne, frise, projectId, vus, aujourdhui, deps);
    await phaseTerminee(userId, planId, ligne, frise, vus, aujourdhui, deps);
    await reelQuiMarche(userId, planId, ligne, projectId, vus, maintenant, aujourdhui, deps);
  } catch (e: any) {
    console.error(`[fil/plan] signaux du plan ${planId} :`, e?.message ?? e);
  }
}
