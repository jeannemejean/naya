// Modifier une stratégie en cours : sa date de fin, le temps par semaine, son point d'arrêt. L'effet se montre
// avant d'être appliqué, avec le même calcul. Seul l'avenir est réécrit ; la date de départ reste lisible.
import type { PlanObjectif, Strategie } from "@shared/schema";
import { ecart, jourPlus } from "@shared/strategie/jours";
import { arretPropose } from "@shared/strategie/rythme";
import type { Arret, Changement, ItemPhoto, JourISO, Mesure } from "@shared/strategie/types";
import { validerArret } from "@shared/strategie/valider";
import type { ApercuModification } from "@shared/strategie/vue";
import { planPrepareDe } from "../fil/plan-placement";
import type { Frise, Reglage } from "../methodes/frise";
import { friseDuPlan, methodeDuPlan, type PlanPrepare } from "../methodes/preparer";
import { aujourdhuiParis } from "../repack-from";
import { defaireModification, type AvantModification, type DepsAnnuler } from "./annuler";
import { depsModifier } from "./modifier-deps";
import { refairePhoto } from "./photo";
import type { Jalon } from "./plan-lu";
import { refus, type RefusGeste } from "./refus";
import { annulable, finDe, poseDessous } from "./suivre";
import { reglagesPourTemps } from "./temps";

export type Modification = { echeance?: JourISO; heures?: number; arret?: { date: JourISO; seuil: number }; raison?: string };
type EtapeDatee = { id: number; status: string; targetDate: string | null; critique: boolean };
type TacheDatee = { id: number; scheduledDate: string | null; scheduledTime: string | null; scheduledEndTime: string | null; estimatedDuration: number | null };

export interface DepsModifier extends Omit<DepsAnnuler, "etapes"> {
  etapes: (userId: string, goalId: number) => Promise<EtapeDatee[]>;
  lirePlan: (userId: string, planId: number) => Promise<PlanObjectif | undefined>;
  objectif: (userId: string, goalId: number) => Promise<{ dueDate: Date | null } | null>;
  taches: (userId: string, ids: number[]) => Promise<TacheDatee[]>;
  ouvre: (userId: string) => Promise<(iso: JourISO) => boolean>;
  vacances: (userId: string, depuis: JourISO) => Promise<ReadonlySet<JourISO>>;
  placer: (userId: string, planId: number, maintenant: Date) => Promise<unknown>;
}

const FINIES = new Set(["completed", "skipped"]), DUREE_TACHE = 45, RAISON_MAX = 300;

/** PURE : les rythmes que d'anciennes heures avaient baissés reviennent ; un rythme choisi plus haut reste. */
function sansRalentir(plan: PlanPrepare): Reglage[] {
  const minimum = new Map([...(methodeDuPlan(plan)?.leviers ?? []), ...plan.ajouts].map((l) => [l.id, l.cadence?.min ?? 0]));
  return plan.reglages.flatMap(({ cadenceMin, ...r }) =>
    cadenceMin === undefined || cadenceMin >= (minimum.get(r.id) ?? 0) ? [{ ...r, ...(cadenceMin === undefined ? {} : { cadenceMin }) }] : r.actif ? [] : [r]);
}

/** PURE : le point d'arrêt suit la fin, sans jamais tomber dans le passé ni après elle. */
function arretDecale(date: JourISO, jours: number, echeance: JourISO, aujourdhui: JourISO): JourISO {
  const suivi = jourPlus(date, jours);
  if (suivi > aujourdhui && suivi <= echeance) return suivi;
  return date <= aujourdhui ? date : arretPropose(aujourdhui, echeance);
}

type Calcul = {
  st: Strategie; aujourdhui: JourISO; apercu: ApercuModification; changements: Changement[]; arret: Arret | null; echeance: JourISO; heures: number | null; photo: ItemPhoto[];
  /** null : seul le point d'arrêt change. */
  plan: { ligne: PlanObjectif; frise: Frise; reglages: Reglage[]; cles: string[]; deplacer: { id: number; jour: JourISO }[] } | null;
};
const estRefus = (x: object): x is RefusGeste => "ok" in x && (x as { ok: unknown }).ok === false;

async function calculer(userId: string, id: number, m: Modification, maintenant: Date, deps: DepsModifier): Promise<Calcul | RefusGeste> {
  const st = await deps.strategie(userId, id);
  if (!st) return refus(404, "introuvable", "Stratégie introuvable.");
  if (st.statut !== "en_cours") return refus(409, "pas_en_cours", "Cette stratégie n'est plus en cours.");
  const aujourdhui = aujourdhuiParis(maintenant), ligne = st.planId ? await deps.lirePlan(userId, st.planId) : undefined;
  const avant = st.echeance ?? (ligne ? String(ligne.echeance) : aujourdhui), echeance = m.echeance ?? avant, heures = m.heures ?? st.heuresSemaine;
  const nouvelleDate = echeance !== avant, nouvellesHeures = heures !== st.heuresSemaine;
  if (nouvelleDate && echeance <= aujourdhui) return refus(400, "date_passee", "Cette date est passée.");

  const mesure = (st.arretMesure ?? st.mesure) as Mesure | null, changements: Changement[] = [];
  let arret: Arret | null = null;
  if (m.arret && mesure) {
    arret = { ...m.arret, mesure };
    const code = validerArret(arret, { aujourdhui, echeance, mesure: st.mesure as Mesure | null, cible: st.cible });
    if (code) return refus(400, code, "Ce point d'arrêt ne va pas avec cette stratégie.");
  } else if (nouvelleDate && st.arretDate && st.arretSeuil !== null && mesure) {
    arret = { date: arretDecale(st.arretDate, ecart(avant, echeance), echeance, aujourdhui), mesure, seuil: st.arretSeuil };
  }
  const autreArret = !!arret && (arret.date !== st.arretDate || arret.seuil !== st.arretSeuil);
  if (!nouvelleDate && !nouvellesHeures && !autreArret) return refus(400, "rien_a_changer", "Rien n'a changé.");
  if (nouvelleDate) changements.push({ le: aujourdhui, genre: "date", avant, apres: echeance });
  if (nouvellesHeures) changements.push({ le: aujourdhui, genre: "heures", avant: st.heuresSemaine === null ? null : String(st.heuresSemaine), apres: String(heures) });
  if (arret && arret.date !== st.arretDate) changements.push({ le: aujourdhui, genre: "arret", avant: st.arretDate, apres: arret.date });
  const raison = m.raison?.trim().slice(0, RAISON_MAX);
  if (raison && changements[0]) changements[0].raison = raison;

  const apercu: ApercuModification = {
    decalees: 0, ajoutees: 0, retirees: 0, arret: arret && arret.date !== st.arretDate ? { avant: st.arretDate ?? arret.date, apres: arret.date } : null, tropCourte: null, minutes: null, depasse: false,
  };
  const calcul: Calcul = { st, aujourdhui, apercu, changements, arret: autreArret ? arret : null, echeance, heures, photo: st.reference, plan: null };
  if (!nouvelleDate && !nouvellesHeures) return calcul;
  if (!ligne || !st.goalId) return refus(409, "sans_plan", "Naya n'arrive pas à relire le plan de cette stratégie.");

  let plan: PlanPrepare, frise: Frise;
  try {
    plan = { ...planPrepareDe(ligne), echeance };
    if (heures) {
      const reglages = sansRalentir(plan), temps = reglagesPourTemps(friseDuPlan({ ...plan, reglages }), heures, reglages);
      plan.reglages = temps.reglages;
      Object.assign(apercu, { minutes: temps.minutes, depasse: temps.depasse });
    }
    frise = friseDuPlan(plan);
  } catch (e: any) {
    console.error(`[strategie] plan ${ligne.id} illisible :`, e?.message ?? e);
    return refus(409, "sans_plan", "Naya n'arrive pas à relire le plan de cette stratégie.");
  }
  if (nouvelleDate && frise.tropCourte) { apercu.tropCourte = frise.echeanceMinimale; return calcul; }

  const [placees, etapes, ouvre, vacances] = await Promise.all([
    deps.placees(userId, ligne.id), deps.etapes(userId, st.goalId), deps.ouvre(userId), deps.vacances(userId, st.poseeLe ?? aujourdhui),
  ]);
  const statut = new Map(etapes.map((e) => [e.id, e.status])), jalons = (ligne.jalons as Jalon[] | null) ?? [];
  const closes = new Set(jalons.filter((j) => FINIES.has(statut.get(j.milestoneId) ?? "")).map((j) => j.phase));
  const figees = new Set([
    ...st.reference.filter((i) => closes.has(i.etape)).map((i) => i.cle),
    ...[...placees].filter(([, t]) => t.completed || t.jourChoisi || t.porteur).map(([cle]) => cle),
  ]);
  const r = refairePhoto({ ancienne: st.reference, frise, figees, creees: new Set(placees.keys()), aujourdhui, ouvre, vacances });
  Object.assign(apercu, { decalees: r.decalees, ajoutees: r.ajoutees, retirees: r.retirees });
  const avantJour = new Map(st.reference.map((i) => [i.cle, i.jour]));
  const deplacer = r.photo.flatMap((i) => {
    const t = placees.get(i.cle);
    return t && !t.completed && !t.archivee && !figees.has(i.cle) && avantJour.get(i.cle) !== i.jour ? [{ id: t.id, jour: i.jour }] : [];
  });
  return { ...calcul, photo: r.photo, plan: { ligne, frise, reglages: plan.reglages, cles: [...placees.keys()], deplacer } };
}

/** Ce que la modification changerait. N'écrit rien. */
export async function apercuModification(
  userId: string, id: number, m: Modification, maintenant: Date, deps: DepsModifier = depsModifier,
): Promise<({ ok: true } & ApercuModification) | RefusGeste> {
  const c = await calculer(userId, id, m, maintenant, deps);
  return estRefus(c) ? c : { ok: true, ...c.apercu };
}

export async function modifier(
  userId: string, id: number, m: Modification, maintenant: Date, deps: DepsModifier = depsModifier,
): Promise<({ ok: true } & ApercuModification) | RefusGeste> {
  const c = await calculer(userId, id, m, maintenant, deps);
  if (estRefus(c)) return c;
  if (c.apercu.tropCourte) return refus(400, "date_courte", "Ce plan ne tient pas avant cette date.");
  const { st, plan } = c, jalons = (plan?.ligne.jalons as Jalon[] | null) ?? [];
  const [etapes, objectif, taches] = plan
    ? await Promise.all([deps.etapes(userId, st.goalId!), deps.objectif(userId, st.goalId!), plan.deplacer.length ? deps.taches(userId, plan.deplacer.map((d) => d.id)) : []])
    : [[], null, []];
  // Une étape finie garde sa date.
  const dates = jalons.flatMap((j) => {
    const e = etapes.find((x) => x.id === j.milestoneId), p = plan!.frise.phases.find((x) => x.numero === j.phase);
    return e && p && !FINIES.has(e.status) && (e.targetDate !== p.fin || e.critique !== p.critique) ? [{ e, champs: { targetDate: p.fin, critique: p.critique } }] : [];
  });
  const avant: AvantModification = {
    strategie: { echeance: st.echeance, heuresSemaine: st.heuresSemaine, arretDate: st.arretDate, arretSeuil: st.arretSeuil, reference: st.reference, changements: st.changements },
    plan: plan ? {
      echeance: String(plan.ligne.echeance), reglages: plan.ligne.reglages, echeanceSuggeree: plan.ligne.echeanceSuggeree ? String(plan.ligne.echeanceSuggeree) : null,
      objectifDate: objectif?.dueDate?.toISOString() ?? null, cles: plan.cles,
    } : null,
    etapes: dates.map(({ e }) => ({ id: e.id, targetDate: e.targetDate, critique: e.critique })),
    taches: taches.map((t) => ({ id: t.id, scheduledDate: t.scheduledDate, scheduledTime: t.scheduledTime, scheduledEndTime: t.scheduledEndTime })),
    dessous: poseDessous(st.annulation),
  };
  await deps.maj(id, userId, {
    echeance: c.echeance, heuresSemaine: c.heures, reference: c.photo, changements: [...st.changements, ...c.changements],
    ...(c.arret ? { arretDate: c.arret.date, arretSeuil: c.arret.seuil } : {}), annulation: annulable("modification", maintenant, avant),
  });
  try {
    if (plan) {
      await deps.majPlan(userId, plan.ligne.id, { echeance: c.echeance, reglages: plan.reglages, echeanceSuggeree: null });
      // Midi UTC : le jour reste le même à Paris.
      await deps.majObjectifs(userId, [st.goalId!], { dueDate: new Date(`${c.echeance}T12:00:00Z`) });
      for (const { e, champs } of dates) await deps.majEtapes(userId, [e.id], champs);
      for (const { id: tache, jour } of plan.deplacer) {
        const t = taches.find((x) => x.id === tache);
        if (!t) continue;
        const minutes = t.estimatedDuration || DUREE_TACHE, libre = await deps.premierLibre(userId, jour, minutes);
        await deps.majTaches(userId, [tache], { scheduledDate: libre.jour, scheduledTime: libre.heure, scheduledEndTime: finDe(libre.heure, minutes) });
        avant.taches.find((x) => x.id === tache)!.pose = libre.jour;
      }
      if (plan.deplacer.length) await deps.maj(id, userId, { annulation: annulable("modification", maintenant, avant) });
    }
  } catch (e: any) {
    console.error(`[strategie] modification de la stratégie ${id} :`, e?.message ?? e);
    await defaireModification(userId, (await deps.strategie(userId, id)) ?? st, avant, maintenant, deps);
    await deps.maj(id, userId, { annulation: st.annulation });
    return refus(500, "modif_ratee", "Naya n'a pas pu modifier cette stratégie. Rien n'a changé.");
  }
  // Ce qui entre maintenant dans les deux prochaines semaines prend son heure ; sinon, le passage du matin s'en charge.
  if (plan) await deps.placer(userId, plan.ligne.id, maintenant).catch((e: any) => console.error(`[strategie] placement du plan ${plan.ligne.id} :`, e?.message ?? e));
  return { ok: true, ...c.apercu };
}
