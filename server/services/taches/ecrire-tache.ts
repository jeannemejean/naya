// Écrire une tâche : la logique partagée par les routes (POST /api/tasks, PATCH
// /api/tasks/:id) et l'agent. Rien ici ne dépend de `req` : l'agent appelle les mêmes
// fonctions que le web, avec les mêmes garde-fous.
//
// Contrat : un refus attendu revient en `{ ok: false, status, message }` (la route le
// traduit tel quel en réponse HTTP). Une erreur imprévue (corps invalide pour
// `insertTaskSchema`, base indisponible…) est levée : la route la transforme en 500,
// exactement comme avant le déplacement.

import { storage } from "../../storage";
import { parisTodayString, wallClockToInstant } from "../../utils/timezone";
import { insertTaskSchema, type Task } from "@shared/schema";
import { DAY_ABBRS, parseWorkDays } from "../campagne/placement";
import { filtrerEditionTache } from "./edition";
import { resolveScheduledEndTime } from "../task-schedule-fields";
import { dateDeRetassage } from "../repack-from";
import { gardeSonHeurePassee, type GesteRetassage } from "../schedule-repack";
import { parisMaintenant } from "./jour-fait";
import { estTachePerso } from "@shared/vie-perso";
import { estTachePublier } from "../campagne/production";
import { enVacances } from "../vacances/jours";
import { moitieFermee } from "../journee-du-jour";
import type { DemiJournee } from "@shared/journee";

export type Refus = { ok: false; status: number; message: string };

/** Une autre tâche que le geste a fait changer de jour : l'écran le dit, rien ne part en silence. */
export interface TacheReportee { id: number; titre: string; jour: string | null; heure: string | null }

const NOMS_JOURS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

/** Ce que des vacances ne déplacent pas : la vie perso, un créneau régulier, « Publier » (l'heure du post). */
const tenueParSonJour = (t: { source?: string | null; ritualId?: number | null; contentId?: number | null; title?: string | null }) =>
  estTachePerso(t) || t.ritualId != null || (t.contentId != null && estTachePublier(t.title));

/** Jour non travaillé → refus 400 (on ne déplace jamais en silence vers un jour travaillé). */
export async function refusJourNonTravaille(userId: string, date: string): Promise<Refus | null> {
  const prefs = await storage.getUserPreferences(userId).catch(() => null);
  const workDaySet = parseWorkDays(prefs?.workDays);
  const dow = new Date(date + 'T00:00:00').getDay();
  if (!workDaySet.has(DAY_ABBRS[dow])) {
    return { ok: false, status: 400, message: `${NOMS_JOURS[dow]} is not one of your work days.` };
  }
  return null;
}

/**
 * Les refus d'une tâche à créer, sans rien écrire : projet et jalon à elle, jamais un jalon
 * verrouillé, jamais un jour non travaillé. `creerTache` les passe d'abord ; les gestes de
 * Claude (services/gestes) les passent pour tout un lot avant la première écriture.
 */
export async function controlerTache(userId: string, taskData: { projectId?: number | null; milestoneId?: number | null; scheduledDate?: string | null } & Record<string, unknown>): Promise<Refus | null> {
  // Le projet vient du client (ou de l'agent) : il doit appartenir à l'utilisatrice.
  if (taskData.projectId != null) {
    const projet = await storage.getProject(taskData.projectId, userId);
    if (!projet) return { ok: false, status: 404, message: 'project_not_found' };
  }

  // Le jalon vient aussi du client (ou de l'agent) : il doit exister et être à elle
  // (getMilestone n'est pas borné à l'utilisatrice : on vérifie project_milestones.user_id).
  // Puis la règle du projet : jamais de tâche rattachée à un jalon verrouillé.
  if (taskData.milestoneId != null) {
    const jalon = await storage.getMilestone(taskData.milestoneId);
    if (!jalon || jalon.userId !== userId) return { ok: false, status: 404, message: 'milestone_not_found' };
    if (jalon.status === 'locked') return { ok: false, status: 409, message: 'milestone_locked' };
  }

  // Weekend check — still a hard reject (don't silently move to a work day).
  // Sauf la vie perso : soirs et week-ends sont précisément son terrain.
  if (taskData.scheduledDate && !estTachePerso(taskData as any)) {
    const refus = await refusJourNonTravaille(userId, taskData.scheduledDate);
    if (refus) return refus;
  }
  return null;
}

export async function creerTache(
  userId: string,
  donnees: Record<string, unknown>,
): Promise<{ ok: true; tache: Task } | Refus> {
  const taskData = insertTaskSchema.parse({ ...donnees, userId });

  const refus = await controlerTache(userId, taskData);
  if (refus) return refus;

  // Vacances : la tâche passe au premier créneau du retour, quelle que soit l'heure demandée.
  if (taskData.scheduledDate && taskData.scheduledTime && !tenueParSonJour(taskData) && await enVacances(userId, taskData.scheduledDate)) {
    taskData.scheduledTime = null;
  }

  // Auto-assign time: date définie mais pas d'heure → trouver le premier créneau libre
  if (taskData.scheduledDate && !taskData.scheduledTime) {
    const slot = await storage.findFirstFreeSlot(userId, taskData.scheduledDate, taskData.estimatedDuration || 30);
    taskData.scheduledDate = slot.date;
    taskData.scheduledTime = slot.time;
    const [h, m] = slot.time.split(':').map(Number);
    const endMin = h * 60 + m + (taskData.estimatedDuration || 30);
    taskData.scheduledEndTime = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
  }

  // Slot conflict — auto-shift to next available time, never reject
  if (taskData.scheduledDate && taskData.scheduledTime && taskData.estimatedDuration) {
    const check = await storage.checkSlotAvailability(
      userId, taskData.scheduledDate, taskData.scheduledTime, taskData.estimatedDuration
    );
    if (!check.available && check.nextAvailableTime) {
      taskData.scheduledTime = check.nextAvailableTime;
      const [h, m] = check.nextAvailableTime.split(':').map(Number);
      const endMin = h * 60 + m + taskData.estimatedDuration;
      taskData.scheduledEndTime = `${String(Math.floor(endMin / 60)).padStart(2,'0')}:${String(endMin % 60).padStart(2,'0')}`;
    }
  }

  const tache = await storage.createTask(taskData);
  return { ok: true, tache };
}

export async function modifierTache(
  userId: string,
  taskId: number,
  patch: Record<string, unknown>,
): Promise<{ ok: true; tache: Task; avant: Task; reportees?: TacheReportee[]; vacances?: true; demiJournee?: DemiJournee } | Refus> {
  // Propriété AVANT toute écriture : un identifiant fictif (événement d'agenda, jalon
  // virtuel) ou la tâche d'un autre compte → 404, rien n'est modifié.
  if (!Number.isInteger(taskId) || taskId <= 0) return { ok: false, status: 404, message: 'task_not_found' };
  const currentTask = await storage.getTask(taskId);
  if (!currentTask || (currentTask as any).userId !== userId) {
    return { ok: false, status: 404, message: 'task_not_found' };
  }

  // Liste blanche : on n'écrit jamais `userId`, `id`, `projectId`… venus du corps.
  const filtre = filtrerEditionTache(patch);
  if (!filtre.ok) return { ok: false, status: 400, message: filtre.erreur };
  const updates: any = filtre.updates;
  // Ce que l'utilisatrice choisit (écran ou agent) est épinglé pour le rangement du matin (spec
  // 2026-12-02 §4) : une heure → `heureChoisie`, un jour → `jourChoisi`, chacun valant le jour où
  // la tâche a été posée (l'épingle tombe si Naya la déplace ailleurs). Posé plus bas, une fois le
  // jour final connu.
  let heureDonnee = typeof updates.scheduledTime === 'string' && /^\d{2}:\d{2}$/.test(updates.scheduledTime);
  const jourDonne = typeof updates.scheduledDate === 'string';

  // If updating schedule-related fields, apply slot-safe logic
  const touchesSchedule = !!(updates.scheduledDate || updates.scheduledTime || updates.estimatedDuration);
  let ancienneDate: string | null = null;
  let geste: GesteRetassage | undefined;
  let vacances = false;
  let demiJournee: DemiJournee | null = null;
  if (touchesSchedule) {
    ancienneDate = currentTask.scheduledDate ?? null;

    const merged: any = { ...currentTask, ...updates, userId };

    // Weekend check — hard reject (sauf vie perso)
    if (merged.scheduledDate && !estTachePerso(merged)) {
      const refus = await refusJourNonTravaille(userId, merged.scheduledDate);
      if (refus) return refus;
    }

    // Posée pendant des vacances : elle passe au retour, et l'écran le dit.
    const jourDemande: string | null = merged.scheduledDate ?? null;
    vacances = jourDonne && !tenueParSonJour(merged) && await enVacances(userId, merged.scheduledDate);
    if (vacances) { merged.scheduledTime = null; heureDonnee = false; }
    // Déposée dans la moitié fermée d'une demi-journée : le re-tassage la mettra ailleurs, et l'écran dit pourquoi.
    if (heureDonnee && merged.scheduledDate && !tenueParSonJour(merged) && merged.schedulingMode !== 'fixed') {
      demiJournee = await moitieFermee(userId, merged.scheduledDate, merged.scheduledTime, merged.estimatedDuration || 30);
    }

    // Ramenée à aujourd'hui sans heure choisie : son ancienne heure, déjà passée, ne vaut plus rien.
    const { jour: aujourdhui, minutes: maintenantMin } = parisMaintenant(new Date());
    if (jourDonne && !heureDonnee && merged.scheduledDate !== ancienneDate && merged.schedulingMode !== 'fixed' && !estTachePerso(merged)
      && gardeSonHeurePassee({ scheduledDate: merged.scheduledDate, scheduledTime: merged.scheduledTime }, { aujourdhui, maintenantMin })) {
      merged.scheduledTime = null;
    }

    // Auto-assign time: date définie mais pas d'heure → trouver le premier créneau libre
    if (merged.scheduledDate && !merged.scheduledTime) {
      const slot = await storage.findFirstFreeSlot(userId, merged.scheduledDate, merged.estimatedDuration || 30);
      updates.scheduledDate = slot.date;
      updates.scheduledTime = slot.time;
      merged.scheduledDate = slot.date;
      merged.scheduledTime = slot.time;
      // `scheduledEndTime` est dérivée plus bas, une seule fois pour tous les chemins.
    }

    // Créneau régulier : un seul par jour (tasks_ritual_date_uq). Un refus clair plutôt qu'une erreur 500.
    if (currentTask.ritualId != null && merged.scheduledDate && merged.scheduledDate !== ancienneDate) {
      const deja = await storage.getRitualTaskForDate(currentTask.ritualId, merged.scheduledDate);
      if (deja && deja.id !== taskId) return { ok: false, status: 409, message: 'ritual_already_that_day' };
    }

    // Posée à une heure, ou étirée : c'est elle qui garde sa place, le re-tassage écarte les autres.
    // Seul ce qui ne bouge pas (rendez-vous, tâche faite, créneau fixe) la décale encore.
    const dureeChangee = typeof updates.estimatedDuration === 'number' && updates.estimatedDuration !== currentTask.estimatedDuration;
    const aLaMain = (heureDonnee || dureeChangee) && !!merged.scheduledDate && merged.scheduledDate >= aujourdhui;
    geste = { posee: aLaMain ? taskId : null, changes: new Map() };

    // Slot conflict — auto-shift
    if (merged.scheduledDate && merged.scheduledTime && merged.estimatedDuration) {
      const check = await storage.checkSlotAvailability(
        userId, merged.scheduledDate, merged.scheduledTime, merged.estimatedDuration, taskId, aLaMain
      );
      if (!check.available && check.nextAvailableTime) {
        updates.scheduledTime = check.nextAvailableTime;
        merged.scheduledTime = check.nextAvailableTime;
      }
    }

    // Chef d'orchestre : reporter une tâche après son échéance, c'est repousser l'échéance au
    // nouveau jour (sinon le re-tassage la ramènerait aussitôt avant).
    if (updates.scheduledDate && !('dueDate' in updates) && (currentTask as any).dueDate) {
      const echeance = parisTodayString(new Date((currentTask as any).dueDate));
      // Ce sont les vacances qui l'ont menée plus loin, pas elle : son échéance ne bouge pas.
      if ((vacances ? jourDemande! : updates.scheduledDate) > echeance) updates.dueDate = wallClockToInstant('Europe/Paris', updates.scheduledDate, '23:59');
    }

    // `scheduledEndTime` est DÉRIVÉE : on la recalcule dès que l'heure ou la durée
    // bouge, quel que soit le chemin. Sans ça, redimensionner une carte (qui n'envoie
    // que `estimatedDuration`) laissait une heure de fin périmée en base.
    updates.scheduledEndTime = resolveScheduledEndTime(
      merged.scheduledTime,
      merged.estimatedDuration,
    );
  }

  if (heureDonnee || jourDonne) {
    const ad = currentTask.actionData && typeof currentTask.actionData === 'object' && !Array.isArray(currentTask.actionData)
      ? currentTask.actionData as Record<string, unknown> : {};
    const jour = updates.scheduledDate ?? currentTask.scheduledDate;
    updates.actionData = { ...ad, ...(heureDonnee ? { heureChoisie: jour } : {}), ...(jourDonne ? { jourChoisi: jour } : {}) };
  }

  // Une tâche du plan que la nuit avait rangée faute de temps : lui donner un jour, c'est la reprendre.
  if (jourDonne && currentTask.archivedAt && !currentTask.completed && (currentTask.actionData as { planId?: unknown } | null)?.planId) updates.archivedAt = null;

  // Normalise completedAt : si completed=true, on force un vrai Date (pas une string ISO)
  const safeUpdates: any = { ...updates };
  if (safeUpdates.completed === true) {
    safeUpdates.completedAt = new Date();
  }
  // Retire completedAt si c'est une string (envoyée par vieux clients)
  if (typeof safeUpdates.completedAt === 'string') {
    safeUpdates.completedAt = new Date(safeUpdates.completedAt);
  }

  let tache = await storage.updateTask(taskId, safeUpdates);

  // Règle du projet : tout chemin de (re)planification se termine par le filet
  // idempotent. On repart du MIN(ancienne, nouvelle date) : un prérequis déplacé de
  // mardi à jeudi doit recharger le mercredi, sinon son dépendant reste devant lui.
  const depuis = touchesSchedule ? dateDeRetassage(ancienneDate, tache?.scheduledDate) : null;
  if (depuis) {
    await storage.fixOverlappingTasks(userId, depuis, geste).catch((e: any) =>
      console.error('[tasks:patch] fixOverlappingTasks:', e?.message),
    );
  }

  // Ce que le re-tassage en a fait : la vraie place de la tâche, et celles qui ont changé de jour.
  const sienne = geste?.changes.get(taskId);
  if (sienne) tache = { ...tache, scheduledDate: sienne.jour, scheduledTime: sienne.heure, scheduledEndTime: sienne.fin };
  const reportees = Array.from(geste?.changes.values() ?? [])
    .filter((c) => c.id !== taskId && c.jour !== c.jourAvant)
    .map((c) => ({ id: c.id, titre: c.titre, jour: c.jour, heure: c.heure }));
  return { ok: true, tache, avant: currentTask, ...(reportees.length > 0 ? { reportees } : {}), ...(vacances ? { vacances: true as const } : {}), ...(demiJournee ? { demiJournee } : {}) };
}

/**
 * Archiver une tâche (« abandonner », « ignorer ») : `archivedAt` posé, jamais supprimée. Même
 * chemin que POST /api/tasks/:id/archive. `archivedAt` n'est pas dans la liste blanche de
 * `modifierTache` (le PATCH du client ne doit pas pouvoir l'écrire) : d'où cette fonction à part.
 */
export async function archiverTache(
  userId: string,
  taskId: number,
): Promise<{ ok: true; tache: Task } | Refus> {
  if (!Number.isInteger(taskId) || taskId <= 0) return { ok: false, status: 404, message: 'task_not_found' };
  const currentTask = await storage.getTask(taskId);
  if (!currentTask || (currentTask as any).userId !== userId) {
    return { ok: false, status: 404, message: 'task_not_found' };
  }
  const tache = await storage.updateTask(taskId, { archivedAt: new Date() } as any);
  return { ok: true, tache };
}

/**
 * Fusionne `valeur` dans `actionData[cle]` d'une tâche de l'utilisatrice (le reste d'actionData
 * intact). `actionData` n'est pas dans la liste blanche de `modifierTache` (le PATCH du client ne
 * l'écrit pas) : chemin à part, propriété vérifiée comme partout.
 */
export async function fusionnerActionData(
  userId: string,
  taskId: number,
  cle: string,
  valeur: Record<string, unknown>,
): Promise<{ ok: true; tache: Task } | Refus> {
  if (!Number.isInteger(taskId) || taskId <= 0) return { ok: false, status: 404, message: 'task_not_found' };
  const currentTask = await storage.getTask(taskId);
  if (!currentTask || (currentTask as any).userId !== userId) {
    return { ok: false, status: 404, message: 'task_not_found' };
  }
  const ad: Record<string, any> = currentTask.actionData && typeof currentTask.actionData === 'object' && !Array.isArray(currentTask.actionData)
    ? { ...(currentTask.actionData as Record<string, any>) } : {};
  const avant = ad[cle] && typeof ad[cle] === 'object' && !Array.isArray(ad[cle]) ? ad[cle] : {};
  ad[cle] = { ...avant, ...valeur };
  const tache = await storage.updateTask(taskId, { actionData: ad } as any);
  return { ok: true, tache };
}
