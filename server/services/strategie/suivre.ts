// Les gestes sur une stratégie en cours : replacer ce qui a pris du retard, retirer une tâche, passer à
// l'étape suivante, donner un chiffre, compléter un plan repris, tenir la liste de ce qui attend.
// Aucun ne coche de tâche, n'en supprime, ni n'envoie quoi que ce soit.
import { randomUUID } from "crypto";
import type { InsertRepriseTache, PlanObjectif, Strategie } from "@shared/schema";
import { jourPlus } from "@shared/strategie/jours";
import { estRepetition } from "@shared/strategie/mise-en-place";
import type { Annulation, Arret, JourISO, Mesure } from "@shared/strategie/types";
import { validerArret, validerBut } from "@shared/strategie/valider";
import type { MesureProposee } from "@shared/strategie/vue";
import { etapeEnCours } from "../fil/etape-en-cours";
import type { EtatEtape } from "../fil/plan-evenements-deps";
import type { Reglage } from "../methodes/frise";
import { aujourdhuiParis } from "../repack-from";
import type { ChampsStrategie } from "./depot";
import { tachesEnRetard, titreCourt } from "./plan-lu";
import { refus, type RefusGeste } from "./refus";
import { depsSuivre } from "./suivre-deps";
import { debutDeLecture, type DepsVue } from "./vue";

export type TacheReplacable = {
  id: number; userId: string; title: string; completed: boolean | null; archivedAt: Date | string | null; estimatedDuration: number | null;
  scheduledDate: string | null; scheduledTime: string | null; scheduledEndTime: string | null;
};
export type StatutIdee = "active" | "paused" | "completed";
export type ObjectifEcrit = { id: number; projectId: number; title: string; status: string | null };

export interface DepsSuivre extends Pick<DepsVue, "plan" | "placees" | "vacances"> {
  strategie: (userId: string, id: number) => Promise<Strategie | null>;
  maj: (id: number, userId: string, champs: ChampsStrategie) => Promise<unknown>;
  etapes: (userId: string, goalId: number) => Promise<EtatEtape[]>;
  joursTravailles: (userId: string, depuis: JourISO) => Promise<(iso: JourISO) => boolean>;
  /** Une heure libre ce jour-là, ou null si la journée est pleine. */
  creneau: (userId: string, jour: JourISO, minutes: number) => Promise<string | null>;
  premierLibre: (userId: string, depuis: JourISO, minutes: number) => Promise<{ jour: JourISO; heure: string }>;
  tache: (id: number) => Promise<TacheReplacable | undefined>;
  ecrireTache: (id: number, patch: Record<string, unknown>) => Promise<unknown>;
  /** Écrit une ligne du journal des reprises et rend son numéro. */
  journal: (l: InsertRepriseTache) => Promise<number>;
  lignePlan: (userId: string, planId: number) => Promise<Pick<PlanObjectif, "reglages" | "retirees"> | undefined>;
  /** En une seule écriture : tout, ou rien. */
  ecrireRetrait: (userId: string, r: {
    strategieId: number; planId: number; strategie: ChampsStrategie; plan: { reglages: Reglage[]; retirees: string[] }; archiver: number[];
  }) => Promise<unknown>;
  confirmer: (milestoneId: number) => Promise<unknown>;
  placer: (userId: string, planId: number, maintenant: Date) => Promise<unknown>;
  mesures: (userId: string, projectId: number, maintenant: Date) => Promise<MesureProposee[]>;
  /** null : inconnu, ou d'un autre compte. */
  objectif: (userId: string, projectId: number, goalId: number) => Promise<ObjectifEcrit | null>;
  majObjectif: (goalId: number, champs: { title?: string; status?: string; targetValue?: string }) => Promise<unknown>;
  creerObjectif: (projectId: number, titre: string) => Promise<{ id: number }>;
  projetAMoi: (userId: string, projectId: number) => Promise<boolean>;
  strategiesEnCours: (userId: string, projectId: number) => Promise<Pick<Strategie, "goalId">[]>;
}

/** Combien de jours travaillés pour rattraper un retard. */
const JOURS_RATTRAPAGE = 5;
const DUREE_TACHE = 45;
const ANNULABLE_MS = 24 * 3600_000;

/** Le dernier geste, annulable 24 h. */
export const annulable = (geste: Annulation["geste"], maintenant: Date, avant: Record<string, unknown>): Annulation =>
  ({ geste, le: maintenant.toISOString(), jusqua: new Date(maintenant.getTime() + ANNULABLE_MS).toISOString(), avant });

/** La pose reste annulable sous un retrait : « tout retirer d'un seul geste » tient 24 h. */
export const poseDessous = (a: Annulation | null): Annulation | null => (a?.geste === "pose" ? a : ((a?.avant.dessous as Annulation | undefined) ?? null));

const estRefus = (x: object): x is RefusGeste => "ok" in x && (x as { ok: unknown }).ok === false;
async function enCours(userId: string, id: number, deps: Pick<DepsSuivre, "strategie">): Promise<Strategie | RefusGeste> {
  const st = await deps.strategie(userId, id);
  if (!st) return refus(404, "introuvable", "Stratégie introuvable.");
  return st.statut === "en_cours" ? st : refus(409, "pas_en_cours", "Cette stratégie n'est plus en cours.");
}
export const finDe = (heure: string, minutes: number) => {
  const [h, m] = heure.split(":").map(Number), fin = Math.min(23 * 60 + 59, h * 60 + m + minutes);
  return `${String(Math.floor(fin / 60)).padStart(2, "0")}:${String(fin % 60).padStart(2, "0")}`;
};

/**
 * Remet dans le planning les tâches en retard, les abandonnées comprises : réparties sur les cinq prochains
 * jours travaillés, la plus ancienne d'abord ; ce qui n'y tient pas va au premier jour libre d'après.
 * S'annule comme une reprise (`reprise` : le numéro de la ligne du journal).
 */
export async function replacer(
  userId: string, id: number, maintenant: Date, deps: DepsSuivre = depsSuivre,
): Promise<{ ok: true; replacees: number; debordent: number; jusquau: JourISO; lot: string; reprise: number } | RefusGeste> {
  const st = await enCours(userId, id, deps);
  if (estRefus(st)) return st;
  const aujourdhui = aujourdhuiParis(maintenant);
  const plan = st.planId ? await deps.plan(userId, st.planId) : null;
  if (!plan || !st.goalId) return refus(409, "sans_plan", "Naya n'arrive pas à relire le plan de cette stratégie.");
  const [etapes, placees, vacances] = await Promise.all([
    deps.etapes(userId, st.goalId), deps.placees(userId, st.planId!), deps.vacances(userId, debutDeLecture(st.poseeLe ?? aujourdhui, aujourdhui)),
  ]);
  if (vacances.has(aujourdhui)) return refus(409, "en_vacances", "Tu es en vacances : rien ne se replace avant ton retour.");
  const retard = tachesEnRetard({ phases: plan.frise.phases, jalons: plan.jalons, etapes, photo: st.reference, placees, vacances, aujourdhui })
    .filter((t) => t.aReplacer).sort((a, b) => a.prevue.localeCompare(b.prevue));
  if (!retard.length) return refus(409, "rien_a_replacer", "Ces tâches ont déjà une date.");

  const travaille = await deps.joursTravailles(userId, aujourdhui);
  const fenetre: JourISO[] = [];
  for (let j = jourPlus(aujourdhui, 1), i = 0; fenetre.length < JOURS_RATTRAPAGE && i < 60; j = jourPlus(j, 1), i++) if (travaille(j)) fenetre.push(j);
  const apres = jourPlus(fenetre.at(-1) ?? aujourdhui, 1);

  let dernier = 0;
  const avant: Record<string, unknown>[] = [], posees: { id: number; scheduledDate: JourISO }[] = [], cles: string[] = [];
  let debordent = 0;
  const lot = `rattrapage-${randomUUID()}`;
  try {
    for (const [i, r] of retard.entries()) {
      const t = await deps.tache(r.id);
      if (!t || t.userId !== userId || t.completed) continue;
      const minutes = t.estimatedDuration || DUREE_TACHE;
      let place: { jour: JourISO; heure: string } | null = null;
      // Réparties sur la semaine sans qu'une tâche passe devant une plus ancienne.
      const vise = Math.max(dernier, Math.floor((i * fenetre.length) / retard.length));
      for (const n of [...fenetre.keys()].slice(vise).concat([...fenetre.keys()].slice(dernier, vise))) {
        const heure = await deps.creneau(userId, fenetre[n], minutes);
        if (heure) { place = { jour: fenetre[n], heure }; dernier = n; break; }
      }
      if (!place) { place = await deps.premierLibre(userId, apres, minutes); debordent++; }
      avant.push({ id: t.id, scheduledDate: t.scheduledDate, scheduledTime: t.scheduledTime, scheduledEndTime: t.scheduledEndTime, archivedAt: t.archivedAt });
      await deps.ecrireTache(t.id, { archivedAt: null, scheduledDate: place.jour, scheduledTime: place.heure, scheduledEndTime: finDe(place.heure, minutes) });
      posees.push({ id: t.id, scheduledDate: place.jour });
      cles.push(r.cle);
    }
  } catch (e) {
    if (!posees.length) throw e;
    console.error(`[strategie] replacement de la stratégie ${id} interrompu :`, (e as Error)?.message ?? e); // ce qui est fait reste noté, et annulable
  }
  if (!posees.length) return refus(409, "rien_a_replacer", "Ces tâches ont déjà une date.");
  const jusquau = posees.map((p) => p.scheduledDate).sort().at(-1)!;
  const reprise = await deps.journal({
    userId, lot, taskId: null, action: "rattrapage_strategie", raison: "Tu as remis dans ton planning ce qui avait pris du retard.", vueAt: maintenant,
    avant: { strategieId: id, rattrapage: st.rattrapage ?? null, taches: avant }, apres: { title: st.but, scheduledDate: jusquau, taches: posees },
  });
  await deps.maj(id, userId, { rattrapage: { le: aujourdhui, jusquau, cles } });
  return { ok: true, replacees: posees.length - debordent, debordent, jusquau, lot, reprise };
}

/** Retire une tâche du plan. Un geste régulier s'arrête en entier ; ce qui en est fait reste compté. */
export async function retirer(
  userId: string, id: number, cle: string, maintenant: Date, deps: DepsSuivre = depsSuivre,
): Promise<{ ok: true; taches: number } | RefusGeste> {
  const st = await enCours(userId, id, deps);
  if (estRefus(st)) return st;
  if (!st.planId) return refus(409, "sans_plan", "Cette stratégie n'a plus de plan.");
  const aujourdhui = aujourdhuiParis(maintenant), noeud = cle.split("|")[0], geste = estRepetition(cle), campagne = cle.startsWith("couche|");
  const delaPhoto = (c: string) => (geste ? c.split("|")[0] === noeud && estRepetition(c) : c === cle);
  const concernes = st.reference.filter((i) => !i.retiree && delaPhoto(i.cle));
  if (!concernes.length) return refus(404, "introuvable", "Cette tâche n'est plus dans ta stratégie.");
  const [placees, ligne, plan, vacances] = await Promise.all([
    deps.placees(userId, st.planId), deps.lignePlan(userId, st.planId), deps.plan(userId, st.planId), deps.vacances(userId, debutDeLecture(st.poseeLe ?? aujourdhui, aujourdhui)),
  ]);
  const existantes = [...placees].filter(([c]) => delaPhoto(c)).map(([, t]) => t);
  if (!geste && existantes.some((t) => t.completed)) return refus(409, "deja_faite", "Cette tâche est déjà faite.");
  if (campagne && !existantes.length) return refus(409, "campagne", "Cette tâche vient de ta campagne de prospection : c'est là qu'elle se change.");

  // Autant de fois comptées que de fois faites ; les suivantes sortent du compte.
  const faites = existantes.filter((t) => t.completed).length;
  const gardees = new Set(geste ? [...concernes].sort((a, b) => Number(vacances.has(a.jour)) - Number(vacances.has(b.jour)) || a.jour.localeCompare(b.jour)).slice(0, faites).map((i) => i.cle) : []);
  const sorties = new Set(concernes.filter((i) => !gardees.has(i.cle)).map((i) => i.cle));
  if (!sorties.size) return refus(409, "deja_faite", "Cette tâche est déjà faite.");
  // Découpée : ses parties encore ouvertes. Fusionnée : celle qui l'a absorbée est un autre travail, elle reste.
  const archiver = existantes.filter((t) => !t.completed && !t.archivee).flatMap((t) => t.parties ?? (t.porteur ? [] : [t.id]));
  const reglages = (ligne?.reglages as Reglage[] | undefined) ?? [], retirees = ligne?.retirees ?? [];
  const nom = plan?.frise.phases.flatMap((p) => p.leviers).find((l) => l.id === noeud)?.nom ?? concernes[0].titre;
  await deps.ecrireRetrait(userId, {
    strategieId: id, planId: st.planId, archiver,
    plan: {
      reglages: geste ? [...reglages.filter((r) => r.id !== noeud), { id: noeud, actif: false }] : reglages,
      retirees: geste || campagne ? retirees : [...new Set([...retirees, noeud])],
    },
    strategie: {
      reference: st.reference.map((i) => (sorties.has(i.cle) ? { ...i, retiree: true as const } : i)),
      changements: [...st.changements, { le: aujourdhui, genre: "retiree", avant: nom, apres: null }],
      annulation: annulable("retrait", maintenant, { reference: st.reference, reglages, retirees, taches: archiver, changements: st.changements, dessous: poseDessous(st.annulation) }),
    },
  });
  return { ok: true, taches: archiver.length };
}

const iso = (d: Date | null) => (d ? new Date(d).toISOString() : null);

/** Ferme l'étape en cours (`etape` : celle que la page montrait) et ouvre la suivante. Ses tâches encore ouvertes restent ; rien n'est coché. */
export async function passerALaSuite(
  userId: string, id: number, etape: number, maintenant: Date, deps: DepsSuivre = depsSuivre,
): Promise<{ ok: true; suivante: string | null; reprise: number } | RefusGeste> {
  const st = await enCours(userId, id, deps);
  if (estRefus(st)) return st;
  if (!st.goalId) return refus(409, "sans_plan", "Cette stratégie n'a plus d'objectif.");
  const etapes = await deps.etapes(userId, st.goalId), active = etapeEnCours(etapes);
  if (!active) return refus(409, "tout_est_fait", "Toutes les étapes sont faites.");
  if (active.id !== etape) return refus(409, "autre_etape", "Cette étape est déjà terminée.");
  const avant = etapes.map((e) => ({ id: e.id, status: e.status, completedAt: iso(e.completedAt), activatedAt: iso(e.activatedAt) }));
  const titre = etapes.find((e) => e.id === active.id)!.title;
  await deps.confirmer(active.id);
  const apres = await deps.etapes(userId, st.goalId);
  const ouverte = apres.find((e) => e.id === etapeEnCours(apres)?.id)?.title, suivante = ouverte ? titreCourt(ouverte) : null;
  const reprise = await deps.journal({
    userId, lot: randomUUID(), taskId: null, action: "phase_avancee", raison: "Tu as fermé cette étape.", vueAt: maintenant,
    avant: { title: titre, etapes: avant }, apres: { title: suivante, scheduledDate: aujourdhuiParis(maintenant) },
  });
  if (suivante && st.planId) await deps.placer(userId, st.planId, maintenant).catch((e: any) => console.error(`[strategie] placement du plan ${st.planId} :`, e?.message ?? e));
  return { ok: true, suivante, reprise };
}

/** Le chiffre que Naya ne sait pas relever seule. Un par jour : le dernier donné compte. */
export async function donnerChiffre(userId: string, id: number, valeur: number, maintenant: Date, deps: DepsSuivre = depsSuivre): Promise<{ ok: true } | RefusGeste> {
  if (!Number.isFinite(valeur) || valeur < 0) return refus(400, "chiffre", "Il faut un nombre.");
  const st = await enCours(userId, id, deps);
  if (estRefus(st)) return st;
  if (st.mesure !== "main") return refus(409, "relevee_par_naya", "Naya relève déjà ce chiffre.");
  const jour = aujourdhuiParis(maintenant);
  await deps.maj(id, userId, { releves: [...st.releves.filter((r) => r.jour !== jour), { jour, valeur }].sort((a, b) => a.jour.localeCompare(b.jour)) });
  return { ok: true };
}

/** Le but en clair, pour ce qui lit l'objectif ailleurs (« 3 clients »). */
export function cibleEcrite(mesure: Mesure, unite: string, cible: number): string {
  const nom = mesure === "clients" ? "clients" : mesure === "rendez_vous" ? "rendez-vous" : mesure === "reponses" ? "réponses" : mesure === "main" ? unite : `abonnés ${unite}`;
  return `${cible} ${nom}`.trim();
}

/** Un plan d'avant les stratégies reçoit ce qui lui manquait. Rien n'est supposé : tout vient de la personne. */
export async function completer(
  userId: string, id: number, o: { mesure: Mesure; unite: string; depart: number | null; cible: number; arret: Arret | null }, maintenant: Date, deps: DepsSuivre = depsSuivre,
): Promise<{ ok: true } | RefusGeste> {
  const st = await enCours(userId, id, deps);
  if (estRefus(st)) return st;
  if (st.mesure !== null && st.cible !== null) return refus(409, "deja_complete", "Cette stratégie a déjà son chiffre à atteindre.");
  const aujourdhui = aujourdhuiParis(maintenant);
  const connue = (await deps.mesures(userId, st.projectId, maintenant)).find((m) => m.mesure === o.mesure);
  // Rendez-vous et réponses se comptent depuis la pose ; les abonnés, Naya les connaît ; le reste, la personne le dit.
  const abonnes = o.mesure.startsWith("abonnes:"), donne = Number.isFinite(o.depart) ? o.depart! : 0;
  const depart = abonnes ? connue?.valeur ?? null : o.mesure === "clients" || o.mesure === "main" ? donne : 0;
  const valeur = !connue ? null : abonnes ? connue.valeur : o.mesure === "clients" ? Math.max(0, (connue.valeur ?? 0) - donne) : o.mesure === "main" ? donne : null;
  const unite = o.mesure === "main" ? o.unite.trim() : connue?.unite ?? "", echeance = st.echeance ?? jourPlus(aujourdhui, 1);
  // La date du plan repris se change par « Modifier » : passée, elle ne bloque pas ici.
  const code = validerBut({ but: st.but, mesure: connue ? o.mesure : null, unite, cible: o.cible, valeur, echeance: jourPlus(aujourdhui, 1), aujourdhui })
    ?? validerArret(o.arret, { aujourdhui, echeance, mesure: o.mesure, cible: o.cible });
  if (code) return refus(400, code, "Il manque quelque chose pour suivre cette stratégie.");
  await deps.maj(id, userId, {
    mesure: o.mesure, unite, depart, cible: o.cible,
    ...(o.arret ? { arretDate: o.arret.date, arretInitial: o.arret.date, arretMesure: o.arret.mesure, arretSeuil: o.arret.seuil } : {}),
  });
  if (st.goalId) await deps.majObjectif(st.goalId, { targetValue: cibleEcrite(o.mesure, unite, o.cible) });
  return { ok: true };
}

const TITRE_MAX = 200;
/** Une idée pour plus tard : un objectif qui attend. Naya n'y place rien. */
export async function ajouterIdee(userId: string, projectId: number, titre: string, deps: DepsSuivre = depsSuivre): Promise<{ ok: true; id: number } | RefusGeste> {
  const t = titre.trim().slice(0, TITRE_MAX);
  if (!t) return refus(400, "titre", "Écris ton idée.");
  if (!(await deps.projetAMoi(userId, projectId))) return refus(404, "introuvable", "Projet introuvable.");
  return { ok: true, id: (await deps.creerObjectif(projectId, t)).id };
}

const STATUTS: readonly StatutIdee[] = ["active", "paused", "completed"];
/** Renommer, mettre en attente, terminer un objectif du projet. Rend l'état d'avant, pour l'annuler. */
export async function changerIdee(
  userId: string, projectId: number, goalId: number, o: { titre?: string; statut?: StatutIdee }, deps: DepsSuivre = depsSuivre,
): Promise<{ ok: true; avant: { titre: string; statut: StatutIdee } } | RefusGeste> {
  const titre = o.titre?.trim().slice(0, TITRE_MAX);
  if (titre === "" || (o.statut !== undefined && !STATUTS.includes(o.statut)) || (titre === undefined && o.statut === undefined)) return refus(400, "titre", "Rien à changer.");
  const g = await deps.objectif(userId, projectId, goalId);
  if (!g) return refus(404, "introuvable", "Objectif introuvable.");
  if (o.statut !== undefined && (await deps.strategiesEnCours(userId, projectId)).some((s) => s.goalId === goalId)) {
    return refus(409, "strategie_en_cours", "Cet objectif porte la stratégie en cours : il se termine en la concluant.");
  }
  const avant = { titre: g.title, statut: (g.status ?? "active") as StatutIdee };
  await deps.majObjectif(goalId, { ...(titre !== undefined ? { title: titre } : {}), ...(o.statut !== undefined ? { status: o.statut } : {}) });
  return { ok: true, avant };
}
