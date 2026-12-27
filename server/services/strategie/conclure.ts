// Conclure une stratégie : ses deux chiffres sont figés, la personne tranche, son plan s'arrête. Rien n'est
// supprimé : ce que Naya avait prévu est rangé, ce que la personne a écrit reste dans le projet.
import type { Strategie } from "@shared/schema";
import { ecart } from "@shared/strategie/jours";
import { departDeBarre } from "@shared/strategie/rythme";
import type { Bilan, Mesure, Verdict } from "@shared/strategie/types";
import { verdictPropose } from "@shared/strategie/verdict";
import type { Conclusion, VueStrategie } from "@shared/strategie/vue";
import { rangeeParLaPause } from "../projets/pause";
import { aujourdhuiParis } from "../repack-from";
import { defaireConclusion, type AvantConclusion, type DepsAnnuler } from "./annuler";
import { depsConclure } from "./conclure-deps";
import type { ChampsStrategie } from "./depot";
import { refus, type RefusGeste } from "./refus";
import { annulable } from "./suivre";

export type ChoixConclusion = { verdict: Verdict; lecon: string; taches: "retirer" | "garder"; campagnes: "pause" | "laisser" };
export interface DepsConclure extends DepsAnnuler {
  /** Une stratégie en cours devient conclue. null : un autre geste l'a déjà fait. */
  conclure: (id: number, userId: string, champs: ChampsStrategie) => Promise<Strategie | null>;
  vue: (userId: string, projectId: number, maintenant: Date) => Promise<VueStrategie | null>;
  objectif: (userId: string, goalId: number) => Promise<{ status: string | null } | null>;
  /** Les tâches de ce but, ni faites ni rangées. */
  tachesOuvertes: (userId: string, goalId: number) => Promise<{ id: number; milestoneId: number | null; source: string | null; actionData?: unknown }[]>;
  /** Les campagnes de prospection reliées à ce plan. */
  campagnesDuPlan: (userId: string, planId: number) => Promise<{ id: number; nom: string; statut: string }[]>;
}

const FINIES = new Set(["completed", "skipped"]), LECON_MAX = 500;

async function lire(userId: string, id: number, maintenant: Date, deps: DepsConclure) {
  const st = await deps.strategie(userId, id);
  if (!st) return refus(404, "introuvable", "Stratégie introuvable.");
  if (st.statut !== "en_cours") return refus(409, "pas_en_cours", "Cette stratégie n'est plus en cours.");
  const vue = await deps.vue(userId, st.projectId, maintenant);
  if (vue?.strategie?.id !== id) return refus(409, "pas_en_cours", "Cette stratégie n'est plus en cours.");
  const [ouvertes, campagnes] = await Promise.all([st.goalId ? deps.tachesOuvertes(userId, st.goalId) : [], st.planId ? deps.campagnesDuPlan(userId, st.planId) : []]);
  const { faites, prevues, total } = vue.miseEnPlace ?? { faites: 0, prevues: 0, total: 0 }, r = vue.resultat, valeur = r?.valeur ?? null;
  const bilan: Bilan = {
    faites, prevues, total, valeur, cible: st.cible, unite: st.unite, mesure: st.mesure as Mesure | null, depart: st.depart, ...(r?.indisponible ? { indisponible: r.le ?? "jamais" } : {}),
  };
  return {
    ok: true as const, st, vue, bilan, ouvertes, actives: campagnes.filter((c) => c.statut === "active"),
    verdict: st.mesure ? verdictPropose({ depart: departDeBarre(st.mesure as Mesure, st.depart), cible: st.cible, valeur, faites, prevues }) : null,
  };
}

/** Ce que la page « Conclure » montre. N'écrit rien. */
export async function preparerConclusion(userId: string, id: number, maintenant: Date, deps: DepsConclure = depsConclure): Promise<({ ok: true } & Conclusion) | RefusGeste> {
  const l = await lire(userId, id, maintenant, deps);
  if (!l.ok) return l;
  const aujourdhui = aujourdhuiParis(maintenant), deNaya = l.ouvertes.filter(rangeeParLaPause).length;
  return {
    ok: true, bilan: l.bilan, verdict: l.verdict, avant: l.vue.avant, semaines: Math.max(1, Math.round(ecart(l.st.poseeLe ?? aujourdhui, aujourdhui) / 7)),
    tachesRestantes: deNaya, tachesGardees: l.ouvertes.length - deNaya, campagnes: l.actives.map(({ id, nom }) => ({ id, nom })),
  };
}

export async function conclure(
  userId: string, id: number, o: ChoixConclusion, maintenant: Date, deps: DepsConclure = depsConclure,
): Promise<{ ok: true; echecs: string[]; retirees: number; campagnes: number } | RefusGeste> {
  const l = await lire(userId, id, maintenant, deps);
  if (!l.ok) return l;
  const { st, ouvertes } = l, goalId = st.goalId;
  const [etapes, plans, objectif] = goalId ? await Promise.all([deps.etapes(userId, goalId), deps.plansValides(userId, goalId), deps.objectif(userId, goalId)]) : [[], [], null];
  const archivees = o.taches === "retirer" ? ouvertes.filter(rangeeParLaPause) : [], rangees = new Set(archivees.map((t) => t.id));
  const avant: AvantConclusion = {
    objectif: objectif?.status ?? null, plans, etapes: etapes.filter((e) => !FINIES.has(e.status)).map(({ id, status }) => ({ id, status })),
    archivees: [...rangees], detachees: ouvertes.flatMap((t) => (t.milestoneId !== null && !rangees.has(t.id) ? [{ id: t.id, milestoneId: t.milestoneId }] : [])),
    campagnes: [], propositions: [], rattrapage: st.rattrapage, dessous: st.annulation,
  };
  const conclue = await deps.conclure(id, userId, {
    verdict: o.verdict, lecon: o.lecon.trim().slice(0, LECON_MAX) || null, bilan: l.bilan, conclueLe: aujourdhuiParis(maintenant), rattrapage: null, annulation: annulable("conclusion", maintenant, avant),
  });
  if (!conclue) return refus(409, "pas_en_cours", "Cette stratégie n'est plus en cours.");
  const echecs: string[] = [];
  try {
    for (const p of plans) await deps.majPlan(userId, p, { statut: "remplace" });
    if (avant.etapes.length) await deps.majEtapes(userId, avant.etapes.map((e) => e.id), { status: "skipped" });
    if (goalId && avant.objectif) await deps.majObjectifs(userId, [goalId], { status: o.verdict === "reussie" || o.verdict === "partie" ? "completed" : "paused" });
    if (archivees.length) await deps.majTaches(userId, avant.archivees, { archivedAt: maintenant });
    if (avant.detachees.length) await deps.majTaches(userId, avant.detachees.map((t) => t.id), { milestoneId: null });
    if (goalId) avant.propositions = await deps.retirerPropositions(userId, goalId);
    for (const c of o.campagnes === "pause" ? l.actives : []) {
      try { await deps.changerCampagne(userId, c.id, "paused"); avant.campagnes.push(c.id); }
      catch (e: any) { console.error(`[strategie] campagne ${c.id} :`, e?.message ?? e); echecs.push(c.nom); }
    }
    // Seulement ce qui a vraiment été arrêté se relancera si la conclusion s'annule.
    if (avant.campagnes.length || avant.propositions.length) await deps.maj(id, userId, { annulation: annulable("conclusion", maintenant, avant) });
  } catch (e: any) {
    console.error(`[strategie] conclusion de la stratégie ${id} :`, e?.message ?? e);
    await defaireConclusion(userId, conclue, avant, deps);
    return refus(500, "conclusion_ratee", "Naya n'a pas pu conclure cette stratégie. Rien n'a changé.");
  }
  return { ok: true, echecs, retirees: archivees.length, campagnes: avant.campagnes.length };
}
