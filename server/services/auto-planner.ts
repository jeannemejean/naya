/**
 * Naya Auto-Planner
 * ─────────────────────────────────────────────────────────────────
 * Runs silently every morning at 06:00 for every onboarded user.
 * Generates the day's tasks automatically — no button, no friction.
 *
 * Rules (non-negotiable):
 * 1. Never overwrite existing tasks. A day already started (ritual, calendar production
 *    task, prospecting check, rollover) gets generation for its REMAINING capacity only;
 *    a day already prepared is not regenerated (journeeDejaPreparee).
 * 2. Never generate tasks for a locked milestone
 * 3. Never generate on a non-work day (respects userPreferences.workDays)
 * 4. Collision-safe: seeds slot from the end of the last existing task
 * 5. Silently skips users on error — one failure must not block others
 */

import { horsViePerso } from "@shared/vie-perso";
import { passageAtelierMatin, preRedactionMatin } from './atelier/deps';
import { reglerLesSuites } from './fil/suites';
import { storage } from '../storage';
import { ajouterDependance } from './dependances';
import { generateDailyTasks } from './openai';
import { bornesSemaine, titresDejaPlanifies } from './semaine-planifiee';
import { buildNayaContext } from './naya-context';
import { CLAUDE_MODELS, callClaude } from './claude';
import { getCalendarBlockedRanges } from './google-calendar';
import { handleTaskDeferral } from './task-intelligence';
import { computeDurationCalibration, applyCalibration, formatCalibrationForPrompt } from './duration-calibration';
import { orderGeneratedTasks, type DeclaredDependency } from './dependency-sort';
import { summarizeMilestones } from './project-summary';
import { materializeRituals } from './ritual-materialize';
import { materializeRelances } from './envois/relances';
import { maxTasksForDay } from './day-sizing';
import { BUFFER_MIN_CEILING } from './rhythm-buffer';
import { reprendreTaches } from './reprise';
import { depsReprise } from './reprise/deps';
import { debutEffectifDePlanification } from './planning-start';
import { remplacerReferencesNumerotees } from "./references-taches";
import { filtrerTachesGenerees } from "./filtre-taches-generees";
import { entrelacerParProjet, repartirCapaciteDuJour, capaciteRestanteDuJour, journeeDejaPreparee } from "./repartition-projets";
import { minutesAgendaDansJournee, tachesEncorePossibles } from "./orchestre/capacite";
import { synchroniserValidationsProspection } from "./prospection-verification";
import { etapesActives, chargerCarteMemo, type CarteFil } from "./fil/carte";
import { chargerSignaux, energieDuJour } from "./equipe/signaux";
import { plusJours } from "@shared/atelier";
import { horairesDe, journeeDe, minutesTravaillees } from "@shared/journee";
import { journeeDuJour } from "./journee-du-jour";
import { donneesEquipe, etapesDuPlan } from "./equipe/plan";
import { DUREE_MAX_PLACE, choisirObjectif, objectifTravaillable, placeARemplir, quiCedeSaPlace } from "./equipe/place-objectif";
import { cederLaPlace, jourSuivant, tachesGenereesPour, tachesLiees } from "./equipe/place-objectif-deps";
import { parisTodayString, parisWallClockToInstant } from "../utils/timezone";
import { atelierV2ActifPour, budgetProductionActifPour, filActifPour, mailsActifsPour, miseEnRoute, planReboursActifPour, salonsActifsPour } from "./fil/interrupteur";
import { proposerPostsPresence } from "./fil/presence";
import { synchroniserMailsEnAttente } from "./fil/mails-attente";
import { releverUneFois } from "./fil/indicateurs";
import { depsReleve } from "./fil/indicateurs-deps";
import { proposerRattachements } from "./fil/etapes";
import { rattachementTacheGeneree } from "./fil/rattachement";
import { lireEtatsTachesFond, suivrePassage } from "./fil/etat-taches-fond";
import { poserTacheDeCloture } from "./fil/cloture";
import { enVacances } from "./vacances/jours";
import { prepareEnSemaine } from "./weekend/projet";
import { arretDemande, passage as enFond } from "../arret-propre";
import { BAIL_MS, dernierMoment, ouvrirPassage, passageUnique } from "./passage-unique";

// Guard: prevents concurrent auto-planner runs from exhausting the DB pool
let isAutoplannerRunning = false;

// ─── Helpers ─────────────────────────────────────────────────────

function currentParisTimeMin(): number {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Europe/Paris',
    hour: 'numeric', minute: 'numeric', hour12: false,
  }).formatToParts(new Date());
  const h = parseInt(parts.find(p => p.type === 'hour')!.value, 10);
  const m = parseInt(parts.find(p => p.type === 'minute')!.value, 10);
  return h * 60 + m;
}

function todayStringParis(): string {
  // en-CA locale always formats as YYYY-MM-DD
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

// Use 3-letter abbreviations matching DB format ("mon,tue,wed,thu,fri")
function parseWorkDays(csv: string | null | undefined): Set<string> {
  if (!csv) return new Set(['mon', 'tue', 'wed', 'thu', 'fri']);
  return new Set(csv.toLowerCase().split(',').map(s => s.trim()));
}

const DAY_ABBRS_AP = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

function dayOfWeekName(dateStr: string): string {
  // Use UTC to avoid timezone-shift bugs
  const [y, m, d] = dateStr.split('-').map(Number);
  return DAY_ABBRS_AP[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

function hhmmToMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

function minToHHMM(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ─── Rollover: déplace les tâches incomplètes des jours passés ───

/**
 * Prend toutes les tâches incomplètes planifiées AVANT aujourd'hui
 * et les déplace sur aujourd'hui (ou le prochain jour de travail),
 * en réassignant les créneaux horaires séquentiellement.
 *
 * Cap: max 6 tâches ramenées par exécution pour ne pas surcharger.
 */
/**
 * Construit la liste des plages bloquées d'une journée :
 * tâches existantes + pause déjeuner (si activée).
 */
function buildBlockedRanges(
  existingTasks: any[],
  prefs: any
): Array<{ start: number; end: number }> {
  const blocked: Array<{ start: number; end: number }> = [];

  // Tâches déjà planifiées
  for (const t of existingTasks) {
    if (t.scheduledTime && /^\d{2}:\d{2}$/.test(t.scheduledTime)) {
      const start = hhmmToMin(t.scheduledTime);
      blocked.push({ start, end: start + ((t.estimatedDuration as number) || 30) });
    }
  }

  // Pause déjeuner
  if (prefs?.lunchBreakEnabled !== false) {
    const lunchStart = hhmmToMin(prefs?.lunchBreakStart || '12:00');
    const lunchEnd   = hhmmToMin(prefs?.lunchBreakEnd   || '13:00');
    if (lunchEnd > lunchStart) blocked.push({ start: lunchStart, end: lunchEnd });
  }

  return blocked;
}

/**
 * Trouve le prochain créneau libre ≥ fromMin qui ne chevauche aucune plage bloquée
 * et se termine avant dayEndMin. Retourne -1 si impossible.
 */
function findNextFreeSlot(
  fromMin: number,
  duration: number,
  blocked: Array<{ start: number; end: number }>,
  dayEndMin: number
): number {
  let slot = fromMin;
  let safety = 0;
  while (safety < 48) { // max 48 tentatives (24h × 2)
    const overlapping = blocked.find(r => slot < r.end && slot + duration > r.start);
    if (!overlapping) break;
    slot = overlapping.end; // saute après le bloc
    safety++;
  }
  return slot + duration <= dayEndMin ? slot : -1;
}

function nextWorkDay(fromDate: string, workDays: Set<string>, off: Set<string> = new Set()): string {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const d = new Date(Date.UTC(fy, fm - 1, fd));
  for (let i = 1; i <= 7 + off.size; i++) {
    d.setUTCDate(d.getUTCDate() + 1);
    if (workDays.has(DAY_ABBRS_AP[d.getUTCDay()]) && !off.has(d.toISOString().slice(0, 10))) {
      return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
    }
  }
  return fromDate;
}

export interface RolloverOptions {
  /** Sans effet depuis la reprise (26 oct. 2026) : tout est repris, la place décide. */
  limit?: number;
  /**
   * Traitement du compteur de reports (`learnedAdjustmentCount`) :
   *  - 'count' (défaut) : +1 pour une tâche replacée telle quelle ;
   *  - 'reset' : remise à 0. C'est le mode d'un redémarrage — les tâches ne sont pas en
   *    cause, l'utilisateur a décroché sans mettre son planning en pause.
   */
  deferralMode?: 'count' | 'reset';
  /** Le jour du passage (défaut : aujourd'hui à Paris) ; `targetDate` peut être plus tard. */
  aujourdhui?: string;
}

export async function rolloverStaleTasks(
  userId: string,
  targetDate: string,
  options: RolloverOptions = {},
): Promise<{ moved: number }> {
  // Plus de report aveugle : la reprise (services/reprise) décide de chaque tâche au regard
  // des objectifs et la replace là où il y a la place. `limit` n'a plus d'objet — les
  // tâches au-delà de 8 restaient dans le passé.
  const prefs = await storage.getUserPreferences(userId);
  const workDays = parseWorkDays(prefs?.workDays);
  // Après la fin de journée moins une heure, ce qui reste d'aujourd'hui part aussi.
  const aujourdhui = options.aujourdhui ?? todayStringParis();
  const tard = targetDate === aujourdhui && currentParisTimeMin() >= (await journeeDuJour(userId, targetDate, prefs)).fin - 60;
  const off = await storage.joursVacances(userId, targetDate);
  const cible = tard || off.has(targetDate) || !workDays.has(dayOfWeekName(targetDate)) ? nextWorkDay(targetDate, workDays, off) : targetDate;
  const deps = await depsReprise();
  // Une seule reprise à la fois par utilisatrice (matin, soir, « Repartir »), tous serveurs
  // confondus : deux en parallèle prennent deux décisions IA sur les mêmes tâches.
  const r = await passageUnique(`reprise:${userId}`, null, () => reprendreTaches(deps, {
    userId, aujourdhui, cible, inclureAujourdhui: tard, maintenantMin: currentParisTimeMin(),
    reinitialiserReports: options.deferralMode === 'reset',
  }));
  if (r.etat !== "fait") {
    console.log(`[Reprise] déjà en cours ailleurs user=${userId}`);
    return { moved: 0 };
  }
  return { moved: r.valeur.replacees + r.valeur.modifiees };
}

// ─── Core: generate tasks for one user on a given date ───────────

/**
 * `fil` : présent seulement pour une utilisatrice du fil conducteur (FIL_CONDUCTEUR_USERS).
 * `carte` est chargée une fois par passage (runDailyAutoPlanner), null si illisible.
 * Absent : génération et rattachement exactement comme avant le fil.
 */
async function generateForUser(userId: string, dateStr: string, fil?: { carte: CarteFil | null }): Promise<void> {
  // 1. Load brand DNA — skip user if not onboarded
  const brandDna = await storage.getBrandDna(userId);
  if (!brandDna) return;

  // Les rituels d'abord : leur créneau est pris avant que l'IA ne place ses tâches.
  await materializeRituals(userId, dateStr).catch(e =>
    console.error(`[AutoPlanner] materializeRituals ${userId} ${dateStr}:`, e.message)
  );
  await materializeRelances(userId, dateStr).catch(e =>
    console.error(`[AutoPlanner] materializeRelances ${userId} ${dateStr}:`, e.message)
  );

  // 2. Load preferences
  const prefs = await storage.getUserPreferences(userId);
  const workDays = parseWorkDays(prefs?.workDays);

  // 3. Check if today is a work day
  const dayName = dayOfWeekName(dateStr);
  if (!workDays.has(dayName)) return;

  // 4. Check availability overrides
  const avail = await storage.getDayAvailability(userId, dateStr).catch(() => null);
  if (avail?.dayType === 'off') return;
  // Une demi-journée ne laisse que sa moitié : la capacité, l'agenda et les créneaux en partent.
  const horaires = horairesDe(prefs);
  const journee = journeeDe(avail?.dayType, horaires);
  if (journee.fin <= journee.debut) return;

  // 5. Check how many tasks already exist for this date (par scheduledDate, pas dueDate)
  // Vie perso hors capacité de travail (un dîner du soir ne prend pas la place d'une tâche).
  const existingForDate = horsViePerso(await storage.getTasksInRange(userId, dateStr, dateStr));
  const scheduledForToday = (existingForDate as any[]).filter(
    (t: any) => !t.completed && (t as any).type !== 'milestone'
  );
  // Une journée déjà planifiée par l'auto-planner n'est pas regénérée. Une journée seulement
  // ENTAMÉE (rituel, tâche du calendrier éditorial, vérification de prospection, report)
  // n'est plus sautée : elle reçoit le reste de sa capacité, calculé plus bas.
  // Avant (9 octobre 2026) : `if (scheduledForToday.length > 0) return` — une seule tâche
  // posée suffisait à priver toute la journée de génération.
  const generees = await tachesGenereesPour(userId, dateStr);
  const dejaPreparee = journeeDejaPreparee({
    jour: dateStr, genereesPourLeJour: generees.length, tachesDuJour: existingForDate as any[], maintenant: new Date(),
  });
  // Fil conducteur : chaque jour travaillé garde une place pour une tâche qui sert un objectif,
  // même une journée déjà préparée ou pleine (equipe/place-objectif.ts).
  const placeLibre = !!fil && placeARemplir({ tachesDuJour: existingForDate as any[], generees });
  if (dejaPreparee && !placeLibre) return;

  // 6. Load active milestones to enforce conditional blocking
  // Un projet en pause (spec 2026-12-27) ou qui se fait le week-end (spec 2026-12-29) ne reçoit rien : ni génération, ni place d'un objectif, ni repli.
  const projects = (await storage.getProjects(userId)).filter(prepareEnSemaine);
  const activeMilestoneProjectIds = new Set<number>();
  const allMilestones = await Promise.all(
    projects.map(p => storage.getMilestones(p.id, userId).catch(() => [] as any[]))
  );
  // Lookup réutilisé plus bas pour enrichir projectContext sans requête DB supplémentaire
  const milestonesByProjectId = new Map(projects.map((p, i) => [p.id, allMilestones[i]]));
  projects.forEach((project, i) => {
    const milestones = allMilestones[i];
    // Au moins une étape active|unlocked (quelle que soit la chaîne), ou aucune chaîne.
    const hasActiveMilestone = etapesActives(milestones).length > 0;
    if (hasActiveMilestone || milestones.length === 0) {
      activeMilestoneProjectIds.add(project.id);
    }
  });

  // 7. Determine which projects to generate for : TOUS les projets actifs.
  // `activeProjectId` n'est que le filtre de marque de la barre latérale (vue) : s'en servir
  // ici liait la journée entière au projet affiché (9 octobre 2026). La part de chaque
  // projet suit son budget temps/jour (repartirCapaciteDuJour, plus bas).
  const projectsToProcess = projects.filter(p => activeMilestoneProjectIds.has(p.id));

  if (projectsToProcess.length === 0 && projects.length > 0) {
    // All projects have locked milestones — generate general tasks
    projectsToProcess.push(projects[0]);
  }

  // 8. Load context data + calibrage durées
  const [recentContent, recentOutreach, operatingProfile, signaux] = await Promise.all([
    storage.getContent(userId, 10).catch(() => []),
    storage.getOutreachMessages(userId).catch(() => []),
    storage.getUserOperatingProfile(userId).catch(() => null),
    chargerSignaux(userId),
  ]);
  const energie = energieDuJour(prefs, dateStr);

  const durationCalibration = (prefs as any)?.durationCalibration ?? {};

  // Build operating profile summary
  const operatingProfileSummary = operatingProfile ? [
    operatingProfile.planningStyle         && `Planning style: ${operatingProfile.planningStyle}`,
    operatingProfile.activationStyle       && `Activation style: ${operatingProfile.activationStyle}`,
    operatingProfile.energyRhythm          && `Energy rhythm: ${operatingProfile.energyRhythm}`,
    operatingProfile.workBlockPreference   && `Work block preference: ${operatingProfile.workBlockPreference}`,
    (operatingProfile.avoidanceTriggers?.length ?? 0) > 0
      && `Avoidance triggers: ${operatingProfile.avoidanceTriggers!.join(', ')}`,
    operatingProfile.selfDescribedFriction && `Self-described friction: ${operatingProfile.selfDescribedFriction}`,
  ].filter(Boolean).join('\n') : '';

  const workDayStart = minToHHMM(journee.debut);
  const workDayEnd = minToHHMM(journee.fin);

  // Dynamic capacity: actual available work time × energy factor ÷ avg task duration
  const lunchEnabled = (prefs as any)?.lunchBreakEnabled !== false;
  const availableMin = Math.max(60, minutesTravaillees(avail?.dayType, horaires, lunchEnabled));

  const energyFactor =
    energie.niveau === 'depleted' ? 0.4 :
    energie.niveau === 'low'      ? 0.6 :
    energie.niveau === 'medium'   ? 0.8 :
    1.0;

  // Une tâche coûte sa durée MOYENNE plus sa respiration : sans ça, on génère une journée
  // pleine qui déborde dès que le re-tassage insère les tampons. Bornée par le même
  // plafond que fixOverlappingTasks pour qu'une valeur corrompue ne fasse pas déborder
  // toute la journée (BUFFER_MIN_CEILING, voir rhythm-buffer.ts).
  const bufferMin = Math.min(BUFFER_MIN_CEILING, Math.max(0, prefs?.bufferMin ?? 10));
  const dynamicMaxTotal = maxTasksForDay({ availableMin, energyFactor, bufferMin });
  // Capacité RESTANTE du jour (les tâches déjà posées occupent leur place), répartie entre
  // projets au prorata du budget temps, une tâche au moins par projet quand c'est possible.
  // Chef d'orchestre, étape 3 : la capacité se compte aussi en MINUTES, avec 70 % seulement du
  // temps planifiable. Ce que les autres entités ont posé (atelier, campagne, prospection, jalons
  // d'AO) et l'agenda occupent leur place ; les tâches d'objectifs ne prennent que le reste.
  const calBlocked = await getCalendarBlockedRanges(userId, dateStr).catch(() => [] as Array<{ start: number; end: number }>);
  const enMinutes = tachesEncorePossibles({
    disponibles: availableMin, energie: energyFactor, tampon: bufferMin, taches: scheduledForToday,
    agendaMin: minutesAgendaDansJournee(calBlocked, {
      debut: journee.debut, fin: journee.fin,
      pauses: lunchEnabled ? [{ start: horaires.dejeunerDebut, end: horaires.dejeunerFin }] : [],
    }),
  });
  const capaciteDuJour = dejaPreparee ? 0 : Math.min(capaciteRestanteDuJour(existingForDate as any[], dynamicMaxTotal), enMinutes);
  if (capaciteDuJour === 0 && !placeLibre) return;
  const capsParProjet = repartirCapaciteDuJour(projectsToProcess as any[], capaciteDuJour);

  // Titres déjà posés dans la semaine (lundi → dimanche) de ce jour : les journées sont
  // générées l'une après l'autre, celles d'avant y figurent déjà. Le modèle ne les répète pas.
  const [lundi, dimanche] = bornesSemaine(dateStr);
  const dejaPlanifieesSemaine = titresDejaPlanifies(
    await storage.getTasksInRange(userId, lundi, dimanche).catch(() => existingForDate as any[]) as any[],
  );

  // 9. Slot-collision guard: tâches existantes + pause déjeuner + calendrier Google
  const blockedRanges = buildBlockedRanges(scheduledForToday, prefs);
  blockedRanges.push(...calBlocked);
  // Depart au DEBUT de la journee de travail, jamais apres le dernier bloc.
  //
  // Le code faisait `reduce((max, r) => Math.max(max, r.end), workDayStart)` : il partait de
  // la fin la plus TARDIVE de tous les creneaux bloques. Avec une pause dejeuner 12h-14h et
  // une journee qui commence a 10h, le premier creneau utilise etait 14h — deux heures de
  // matinee perdues CHAQUE JOUR, alors qu'elles etaient libres.
  //
  // `findNextFreeSlot` sait deja sauter par-dessus un bloc : partir du debut lui rend son
  // travail. Une tache qui ne rentre pas avant midi est reportee apres 14h par elle-meme.
  let curSlot = hhmmToMin(workDayStart);

  // 10. Génération par projet (collecte), puis placement ENTRELACÉ entre projets.
  // Avant : chaque projet plaçait ses tâches à la suite — le premier remplissait la matinée,
  // le dernier n'avait plus de place.
  type Candidate = {
    project: (typeof projectsToProcess)[number];
    activeGoals: any[];
    etapesParObjectif: Map<number, Array<{ id: number }>>;
    taskData: any;
    titresLot: string[];
    /** Écrite en plus, pour la place réservée à un objectif. */
    enPlus?: true;
  };
  const candidates: Candidate[] = [];
  const declaredDepsByProject = new Map<number, DeclaredDependency[]>();

  // `objectifReserve` : la place du jour, une seule tâche, pour cet objectif et aucun autre.
  const collecter = async (project: (typeof projectsToProcess)[number], maxTasksPerProject: number, objectifReserve?: any): Promise<void> => {
    try {
      // Build full context for this project
      const projectData = project.id ? await storage.getProject(project.id, userId) : null;
      const activeGoals = objectifReserve
        ? [objectifReserve]
        : project.id ? await storage.getActiveGoalsForProject(project.id).catch(() => []) : [];
      const stratProfile = project.id
        ? await storage.getProjectStrategyProfile(project.id).catch(() => null)
        : null;

      // Fil conducteur : l'étape en cours de chaque objectif (jamais une étape locked), et son
      // « pourquoi », dans le prompt. etapeIndex de la sortie IA indexe cette liste.
      const etapesParObjectif = fil ? etapesDuPlan(activeGoals, fil.carte) : new Map();

      const projectContext = projectData ? {
        projectId: projectData.id,
        projectType: projectData.type,
        projectName: projectData.name,
        monetizationIntent: projectData.monetizationIntent,
        activeGoalTitle: activeGoals[0]?.title,
        activeGoalSuccessMode: activeGoals[0]?.successMode,
        currentStage: (stratProfile as any)?.currentStage,
        statusNote: projectData.statusNote ?? null,
        milestonesSummary: summarizeMilestones(milestonesByProjectId.get(projectData.id) ?? []),
      } : undefined;

      const result = await generateDailyTasks({
        userId,
        projectContext: projectContext as any,
        brandDna: {
          businessType: brandDna.businessType,
          businessModel: brandDna.businessModel,
          revenueUrgency: brandDna.revenueUrgency,
          targetAudience: brandDna.targetAudience,
          corePainPoint: brandDna.corePainPoint,
          audienceAspiration: brandDna.audienceAspiration,
          authorityLevel: brandDna.authorityLevel,
          communicationStyle: brandDna.communicationStyle,
          uniquePositioning: brandDna.uniquePositioning,
          platformPriority: brandDna.platformPriority,
          currentPresence: brandDna.currentPresence,
          primaryGoal: brandDna.primaryGoal,
          contentBandwidth: brandDna.contentBandwidth,
          successDefinition: brandDna.successDefinition,
          offers: brandDna.offers || '',
          businessName: brandDna.businessName ?? undefined,
          editorialTerritory: brandDna.editorialTerritory || '',
          brandVoiceKeywords: brandDna.brandVoiceKeywords as string[] || [],
          brandVoiceAntiKeywords: brandDna.brandVoiceAntiKeywords as string[] || [],
          activeBusinessPriority: brandDna.activeBusinessPriority || '',
          revenueTarget: brandDna.revenueTarget || '',
        },
        recentContent: recentContent as any[],
        recentOutreach: recentOutreach as any[],
        activeGoals: activeGoals.map(g => ({
          id: g.id,
          title: g.title,
          successMode: g.successMode,
          goalType: g.goalType,
          dueDate: g.dueDate ?? null,
          ...(fil ? { etapes: (etapesParObjectif.get(g.id) ?? []).map(({ titre, pourquoi }: { titre: string; pourquoi: string | null }) => ({ titre, pourquoi })) } : {}),
        })),
        ...(fil ? { filConducteur: true } : {}),
        ...(objectifReserve ? { placeObjectif: true } : {}),
        date: dateStr,
        // Ce que les autres projets viennent de recevoir ce jour-là compte aussi.
        dejaPlanifieesSemaine: objectifReserve
          ? [...dejaPlanifieesSemaine, ...candidates.map((c) => String(c.taskData.title ?? "")).filter(Boolean)]
          : dejaPlanifieesSemaine,
        weeklyGoals: {},
        completedTasksToday: [],
        // Les mêmes signaux que la génération à la demande : ses refus, ses notes, ce qu'elle mène au bout.
        rejectedTasksContext: signaux.refus || undefined,
        positiveEffectivenessContext: signaux.reussites || undefined,
        recentWorkspaceNotes: signaux.notes.get(String(project.id))?.join('\n') || undefined,
        workDayStart,
        workDayEnd,
        maxTasks: maxTasksPerProject,
        operatingProfileSummary: [
          operatingProfileSummary,
          Object.keys(durationCalibration).length > 0 ? formatCalibrationForPrompt(durationCalibration) : '',
        ].filter(Boolean).join('\n\n') || undefined,
        energyLevel: energie.niveau,
        emotionalContext: energie.emotion,
        operatingMode: stratProfile?.operatingMode || undefined,
      });

      if (!result || !Array.isArray((result as any).tasks)) return;

      // Ordonner sur les dépendances DÉCLARÉES par le modèle, avec le workflowGroup en
      // départage. On n'appelle plus `sortTasksByDependencies` ici : elle lit les dépendances
      // en base et ces tâches n'existent pas encore — son garde `taskIds.length === 0` la
      // faisait sortir sans rien trier, et le `.catch` qui l'entourait protégeait du code mort.
      const rawTasks = (result as any).tasks as any[];
      const declaredDeps = (result as any).dependencies as DeclaredDependency[] | undefined;

      // L'indice d'origine est posé AVANT tout réordonnancement. C'est la seule clé qui relie
      // une dépendance déclarée — exprimée par indice dans `rawTasks` — à la tâche réellement
      // créée. L'ancien code indexait `createdTaskIds`, bâti sur le tableau déjà réordonné et
      // troué par les `continue` des tâches non plaçables : les dépendances enregistrées
      // reliaient des paires arbitraires.
      // Contenu et prospection écartés APRÈS l'indexation (dépendances intactes) : ils
      // viennent du calendrier éditorial et du pipeline de prospection. Pas de remplissage.
      const indexedTasks = filtrerTachesGenerees(
        rawTasks.map((t, __srcIndex) => ({ ...t, __srcIndex })),
        `auto-planner ${dateStr} projet ${project.id}`,
      );
      const orderedTasks = orderGeneratedTasks(indexedTasks, declaredDeps).slice(0, maxTasksPerProject);

      // Titres dans l'ordre d'origine de la sortie IA (avant réordonnancement) pour le filet
      // contre les « Task N » numérotés en prose.
      const titresLot: string[] = rawTasks.map((t: any) => t?.title ?? '');
      if (objectifReserve) {
        // Un seul objectif lui a été donné : la tâche y est reliée, quoi que dise sa réponse.
        for (const t of orderedTasks) candidates.push({ project, activeGoals, etapesParObjectif, taskData: { ...t, goalIndex: 0 }, titresLot, enPlus: true });
        return;
      }
      declaredDepsByProject.set(project.id, declaredDeps ?? []);
      for (const taskData of orderedTasks) {
        candidates.push({ project, activeGoals, etapesParObjectif, taskData, titresLot });
      }
    } catch (projectError: any) {
      console.error(`[AutoPlanner] Error generating for project ${project.id}:`, projectError.message);
      // Continue with next project
    }
  };
  for (const [projectIdx, project] of Array.from(projectsToProcess.entries())) {
    const maxTasksPerProject = capsParProjet[projectIdx] ?? 0;
    if (maxTasksPerProject > 0) await collecter(project, maxTasksPerProject);
  }

  // Fil conducteur : rattachement explicite (plus de repli sur le premier objectif) et
  // « pourquoi » stocké. Hors fil : le repli historique activeGoals[0], inchangé.
  const rattacher = ({ project, activeGoals, etapesParObjectif, taskData }: Candidate) => fil
    ? rattachementTacheGeneree({
        tache: taskData, objectifs: activeGoals, etapesParObjectif,
        projectId: project.id ?? null, carte: fil.carte,
      })
    : {
        goalId: (() => {
          const idx = typeof (taskData as any).goalIndex === 'number' ? (taskData as any).goalIndex : 0;
          return activeGoals[idx]?.id ?? activeGoals[0]?.id ?? undefined;
        })(),
      };

  // Journée pleine : une ou deux tâches souples laissent la place à celle qui sert un objectif et
  // passent au jour travaillé suivant (écrit dans la reprise, annulable). Null si rien ne peut bouger.
  const quiPeutCeder = async (duree: number): Promise<{ cedees: any[]; versJour: string; creneau: number } | null> => {
    const versJour = await jourSuivant(userId, dateStr);
    if (!versJour) return null;
    let creneau = -1;
    const cedees = quiCedeSaPlace({
      taches: scheduledForToday, aujourdhui: todayStringParis(), plancherAujourdhui: currentParisTimeMin(), liees: await tachesLiees(userId),
      suffit: (retirees) => {
        const restantes = scheduledForToday.filter((t: any) => !retirees.includes(t));
        creneau = findNextFreeSlot(hhmmToMin(workDayStart), duree, [...buildBlockedRanges(restantes, prefs), ...calBlocked], hhmmToMin(workDayEnd));
        return creneau !== -1;
      },
    });
    return cedees ? { cedees, versJour, creneau } : null;
  };
  const faireDeLaPlace = async (candidate: Candidate, duree: number): Promise<number> => {
    const p = await quiPeutCeder(duree);
    if (!p) return -1;
    const objectif = candidate.activeGoals.find((g: any) => g.id === rattacher(candidate).goalId)?.title ?? "";
    await cederLaPlace(userId, p.cedees, { jour: dateStr, versJour: p.versJour, titre: candidate.taskData.title, objectif });
    blockedRanges.splice(0, blockedRanges.length, ...buildBlockedRanges(scheduledForToday.filter((t: any) => !p.cedees.includes(t)), prefs), ...calBlocked);
    return p.creneau;
  };

  // La place du jour : une tâche déjà générée qui sert un objectif, sinon une de plus, pour
  // l'objectif le moins servi autour de ce jour. Jamais un objectif dont tout est verrouillé.
  let reservee: Candidate | undefined;
  if (placeLibre) {
    reservee = candidates.find((c) => rattacher(c).goalId != null);
    // L'appel n'est fait que si la tâche pourra être posée : une journée que rien ne peut libérer
    // ne coûte rien, matin après matin.
    const tient = !reservee && (findNextFreeSlot(curSlot, DUREE_MAX_PLACE, blockedRanges, hhmmToMin(workDayEnd)) !== -1
      || (await quiPeutCeder(DUREE_MAX_PLACE)) !== null);
    if (tient) {
      const possibles = (await Promise.all(projectsToProcess.map(async (project) =>
        (project.id ? await storage.getActiveGoalsForProject(project.id).catch(() => [] as any[]) : [] as any[]).map((g: any) => ({ id: g.id as number, dueDate: g.dueDate, objectif: g, project })),
      ))).flat().filter((x) => objectifTravaillable(x.id, fil!.carte));
      const autour = possibles.length > 1
        ? await storage.getTasksInRange(userId, plusJours(dateStr, -6), plusJours(dateStr, 6)).catch(() => [] as any[])
        : [];
      const choisi = choisirObjectif(possibles, autour as any[]);
      if (choisi) {
        const avant = candidates.length;
        await collecter(choisi.project, 1, choisi.objectif);
        reservee = candidates[avant];
      }
    }
  }

  // Placement : projets à tour de rôle, dans la limite de la capacité restante du jour.
  const idParIndexSourceParProjet = new Map<number, Map<number, number>>();
  let places = 0;
  const autres = entrelacerParProjet(candidates.filter((c) => c !== reservee), (c) => String(c.project.id));
  for (const candidate of reservee ? [reservee, ...autres] : autres) {
    const { project, taskData, titresLot } = candidate;
    const estReservee = candidate === reservee;
    // La place réservée à un objectif ne dépend pas de la capacité : la marge du jour l'accueille.
    if (!estReservee && places >= capaciteDuJour) break;
    try {
      const category = taskData.category || 'general';
      const rawDuration = taskData.estimatedDuration || 30;
      // Appliquer le calibrage durée réel de l'utilisateur
      const calibree = applyCalibration(rawDuration, category, durationCalibration);
      const duration = candidate.enPlus ? Math.min(calibree, DUREE_MAX_PLACE) : calibree;
      const workEndMin = hhmmToMin(workDayEnd);

      let slotMin = findNextFreeSlot(curSlot, duration, blockedRanges, workEndMin);
      if (slotMin === -1 && estReservee) slotMin = await faireDeLaPlace(candidate, duration);
      if (slotMin === -1) continue; // plus de place ce jour-là

      // Verify against DB to guard against concurrent runs
      const candidateTime = minToHHMM(slotMin);
      const slotCheck = await storage.checkSlotAvailability(userId, dateStr, candidateTime, duration);
      const finalSlotMin = (!slotCheck.available && slotCheck.nextAvailableTime)
        ? (() => { const [h,m] = slotCheck.nextAvailableTime!.split(':').map(Number); return h*60+m; })()
        : slotMin;
      if (finalSlotMin + duration > workEndMin) continue; // overflow après correction DB

      const scheduledTime = minToHHMM(finalSlotMin);
      blockedRanges.push({ start: finalSlotMin, end: finalSlotMin + duration });
      curSlot = finalSlotMin + duration + 5; // 5-min buffer

      const rattachement = rattacher(candidate);

      const created = await storage.createTask({
        userId,
        projectId: project.id ?? undefined,
        ...rattachement,
        title: taskData.title,
        description: remplacerReferencesNumerotees(taskData.description || '', titresLot),
        type: taskData.type || 'planning',
        category,
        priority: taskData.priority || 3,
        estimatedDuration: duration,
        scheduledDate: dateStr,
        scheduledTime,
        scheduledEndTime: minToHHMM(finalSlotMin + duration),
        taskEnergyType: taskData.taskEnergyType || 'execution',
        setupCost: taskData.setupCost || 'low',
        canBeFragmented: taskData.canBeFragmented ?? false,
        recommendedTimeOfDay: taskData.recommendedTimeOfDay || 'morning',
        activationPrompt: taskData.activationPrompt
          ? remplacerReferencesNumerotees(taskData.activationPrompt, titresLot)
          : null,
        workflowGroup: taskData.workflowGroup || null,
        // Le jour pour lequel elle est écrite : lui seul est « déjà préparé », où qu'elle aille ensuite.
        actionData: {
          ...(fil ? donneesEquipe(taskData).actionData : {}),
          genereePour: dateStr, ...(estReservee ? { placeObjectif: dateStr } : {}),
        },
        source: 'auto',
        completed: false,
      } as any);
      places++;
      if (!idParIndexSourceParProjet.has(project.id)) idParIndexSourceParProjet.set(project.id, new Map());
      idParIndexSourceParProjet.get(project.id)!.set((taskData as any).__srcIndex, (created as any).id);
    } catch (placementError: any) {
      console.error(`[AutoPlanner] Error placing task for project ${project.id}:`, placementError.message);
    }
  }

  // Créer les dépendances entre tâches nouvellement créées, projet par projet (les indices
  // déclarés sont propres à la sortie IA de chaque projet).
  // Une tâche non plaçable n'a pas d'entrée : la dépendance qui la cite est simplement
  // omise, au lieu de glisser sur sa voisine.
  for (const [projectId, declaredDeps] of Array.from(declaredDepsByProject.entries())) {
    const idParIndexSource = idParIndexSourceParProjet.get(projectId) ?? new Map<number, number>();
    try {
      for (const dep of declaredDeps ?? []) {
        const taskId = idParIndexSource.get(dep.taskIndex);
        const dependsOnTaskId = idParIndexSource.get(dep.dependsOnIndex);
        if (!taskId || !dependsOnTaskId || taskId === dependsOnTaskId) continue;
        try {
          const ok = await ajouterDependance(userId, taskId, dependsOnTaskId, dep.relationType as any);
          if (!ok) console.error(`[AutoPlanner] dépendance ${dependsOnTaskId} → ${taskId} refusée (invalide)`);
        } catch (e: any) {
          // Non bloquant pour la génération, mais plus jamais muet : une dépendance perdue
          // est la raison pour laquelle le planning réordonnait mal sans que rien ne le dise.
          console.error(
            `[AutoPlanner] dépendance ${dependsOnTaskId} → ${taskId} non enregistrée:`,
            e?.message ?? e,
          );
        }
      }
    } catch (depError: any) {
      console.error(`[AutoPlanner] Error linking dependencies for project ${projectId}:`, depError.message);
    }
  }

  // Filet anti-chevauchement : re-tasse la journée quoi qu'il arrive (multi-projets, races).
  await storage.fixOverlappingTasks(userId, dateStr).catch((e: any) =>
    console.error(`[AutoPlanner] fixOverlappingTasks ${userId}:`, e.message),
  );
}

// ─── Public API ───────────────────────────────────────────────────

/**
 * Run auto-planning for all onboarded users.
 * Called by the cron job and optionally via admin endpoint.
 */
/** Génère la liste des N prochains jours de travail à partir de startDate (vacances sautées). */
export function nextWorkingDates(startDate: string, count: number, workDays: Set<string>, off: Set<string> = new Set()): string[] {
  const dates: string[] = [];
  const [sy, sm, sd] = startDate.split('-').map(Number);
  const d = new Date(Date.UTC(sy, sm - 1, sd));
  while (dates.length < count) {
    if (workDays.has(DAY_ABBRS_AP[d.getUTCDay()]) && !off.has(d.toISOString().slice(0, 10))) {
      dates.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth()+1).padStart(2,'0')}-${String(d.getUTCDate()).padStart(2,'0')}`);
    }
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return dates;
}

/**
 * `moment` : l'instant prévu de ce passage (6 h UTC). Donné par le planificateur, il garantit un seul
 * passage par utilisatrice et par matin, tous serveurs confondus ; absent (lancement à la main), le
 * passage a toujours lieu. `enCours` : utilisatrices dont le passage tourne sur un autre serveur.
 */
export async function runDailyAutoPlanner(dateStr?: string, moment?: Date): Promise<{ processed: number; skipped: number; errors: number; enCours?: number }> {
  if (isAutoplannerRunning) {
    console.log('[AutoPlanner] Already running, skipping concurrent invocation');
    return { processed: 0, skipped: 0, errors: 0, enCours: 1 };
  }
  isAutoplannerRunning = true;

  const startDate = dateStr || todayStringParis();
  let processed = 0;
  let skipped = 0;
  let errors = 0;
  let enCours = 0;

  try {
    const userIds = await storage.getActiveUserIds();
    console.log(`[AutoPlanner] Starting run from ${startDate} — ${userIds.length} users`);

    for (const userId of userIds) {
      // Serveur remplacé (mise en ligne) : le suivant prend les utilisatrices restantes à son démarrage.
      if (moment && arretDemande()) { enCours++; break; }
      const passage = moment ? await ouvrirPassage(`matin:${userId}`, moment, { bailMs: 2 * BAIL_MS }).catch((e: any) => {
        console.error(`[AutoPlanner] passage non réservé pour ${userId}:`, e?.message);
        errors++;
        return undefined;
      }) : null;
      if (passage === undefined) continue;
      if (passage?.refus) {
        console.log(`[AutoPlanner] ${userId} — passage du matin ${passage.refus === "deja_fait" ? "déjà fait" : "en cours sur un autre serveur"}`);
        if (passage.refus === "en_cours") enCours++;
        skipped++;
        continue;
      }
      try {
        // Salons annoncés dans la prospection : même un jour sans planification (le lendemain d'un
        // salon est souvent un jour fermé). Détaché : il ne retarde ni n'arrête le passage.
        if (salonsActifsPour(userId)) {
          void Promise.all([import('./salons/passage'), import('./salons/deps')])
            .then(([{ passageSalons }, { depsPassage }]) => passageSalons(depsPassage, userId))
            .catch((e: any) => console.error(`[AutoPlanner] Salons failed for ${userId}:`, e?.message));
        }
        // En vacances : Naya ne prépare rien. Le matin du retour, elle reprend tout d'un coup.
        if (await enVacances(userId, startDate)) {
          console.log(`[AutoPlanner] ${userId} — en vacances, rien à préparer`);
          await passage?.reussir();
          skipped++;
          continue;
        }
        const prefs = await storage.getUserPreferences(userId);

        // Fil conducteur : la mise en route pose sa date une seule fois. Ce passage-là, Naya
        // propose de rattacher les chaînes de jalons existantes à leurs objectifs (tâche détachée).
        let filDepuis: Date | null = (prefs as any)?.filConducteurDepuis ?? null;
        if (filActifPour(userId)) {
          const route = await miseEnRoute(userId, new Date()).catch((e: any) => {
            console.error(`[AutoPlanner] Mise en route du fil impossible pour ${userId}:`, e?.message);
            return null;
          });
          if (route) {
            filDepuis = route.depuis;
            if (route.nouveau) {
              void proposerRattachements(userId, new Date()).catch((e: any) =>
                console.error(`[AutoPlanner] Rattachement des chaînes failed for ${userId}:`, e?.message));
            }
          }
        }

        // Une date de depart FUTURE deplace le point de depart — elle ne fait plus sauter
        // la planification.
        //
        // Avant : `if (planningStartDate > startDate) continue`. « La planification demarre
        // vendredi » voulait donc dire « ne rien faire jusqu'a vendredi », et Jeanne ouvrait
        // son planning du vendredi sans rien y voir. Elle ne pouvait le decouvrir que le
        // vendredi matin, apres le cron de 6 h — impossible de preparer sa semaine.
        //
        // Ca veut dire « planifier A PARTIR de vendredi ». Les sept jours ouvres generes
        // depuis ce point donnent la vision de la semaine, sans autre changement.
        const debutUtilisateur = debutEffectifDePlanification(startDate, prefs?.planningStartDate);
        if (debutUtilisateur !== startDate) {
          console.log(`[AutoPlanner] ${userId} — planification demarree au ${debutUtilisateur}`);
        }

        // 1. Rollover des tâches incomplètes des jours passés.
        //    Vers `debutUtilisateur` : une tache en retard doit atterrir le jour ou la
        //    planification reprend, pas sur une journee que l'utilisatrice a mise de cote.
        await rolloverStaleTasks(userId, debutUtilisateur, { aujourdhui: startDate }).catch(e =>
          console.error(`[AutoPlanner] Rollover failed for ${userId}:`, e.message)
        );

        // 1 bis. Atelier de contenu : bascule des campagnes en cours, rappel des posts de
        //        demain non validés (spec 2026-10-14-atelier-contenu-design.md).
        await passageAtelierMatin(userId).catch((e: any) =>
          console.error(`[AutoPlanner] Atelier (matin) failed for ${userId}:`, e?.message),
        );

        // 1 ter. Fil conducteur, présence (spec §5) : rien de publié ni de prévu depuis N jours →
        //        1 à 3 posts proposés à l'atelier, et l'atelier du jour. Jamais publiés sans
        //        validation ; un échec est consigné et n'arrête jamais le planificateur.
        if (filActifPour(userId)) {
          await proposerPostsPresence(userId, new Date())
            .then((r) => { if (r.crees) console.log(`[fil] présence : ${r.crees} post(s) proposé(s) à l'atelier user=${userId}`); })
            .catch((e: any) => console.error(`[AutoPlanner] Présence (fil) failed for ${userId}:`, e?.message));
        }

        // 1 quater. Fil conducteur, mails qui attendent une réponse (spec §8.1) : un fil Gmail
        //           dont le dernier message vient d'un humain devient « Répondre à … », une seule
        //           fois. Avant la génération, pour qu'elle tienne compte de ces tâches. Un échec
        //           (boîte illisible, Unipile en panne) est consigné et n'arrête jamais le planificateur.
        //           Coupé par défaut depuis le 19 nov. 2026 (FIL_MAILS_USERS pour rallumer).
        if (mailsActifsPour(userId)) {
          await synchroniserMailsEnAttente(userId, new Date())
            .then((r) => { if (r.creees) console.log(`[fil] mails en attente : ${r.creees} tâche(s) « Répondre à » user=${userId}`); })
            .catch((e: any) => console.error(`[AutoPlanner] Mails en attente (fil) failed for ${userId}:`, e?.message));
        }

        // 1 quater bis. Ce qui attend une suite (21 déc. 2026) : Naya le règle elle-même au lieu
        //               de le lister — réponse déjà faite ou abandonnée marquée traitée, réponse
        //               restée sans tâche → « Répondre à … » aujourd'hui, posts à valider sans
        //               atelier → l'atelier de leur semaine. Rien n'est envoyé à personne ; un
        //               échec est consigné et n'arrête jamais le planificateur.
        if (filActifPour(userId)) {
          await reglerLesSuites(userId, new Date())
            .catch((e: any) => console.error(`[AutoPlanner] Suites (fil) failed for ${userId}:`, e?.message));
        }

        // 1 quinquies. Fil conducteur, indicateurs (spec §8.3) : le relevé du jour, lu ensuite par
        //             le mot du matin avec la valeur précédente. Une source en panne est relevée
        //             « indisponible » ; un échec complet est consigné et n'arrête rien.
        if (filActifPour(userId)) {
          const maintenant = new Date();
          const jour = parisTodayString(maintenant);
          await releverUneFois(userId, jour, depsReleve, maintenant)
            .then((r) => console.log(`[fil] indicateurs : ${r.length} relevé(s), ${r.filter((i) => i.indisponible).length} indisponible(s) user=${userId}`))
            .catch((e: any) => console.error(`[AutoPlanner] Indicateurs (fil) failed for ${userId}:`, e?.message));
        }

        // 1 sexies. Fil conducteur, clôture du vendredi (spec §7, point 7) : le vendredi (Paris), une
        //          tâche de 15 min « Trancher les {n} tâches ouvertes », une fois par semaine (clé en
        //          base). Un autre jour, rien. Un échec est consigné et n'arrête rien.
        if (filActifPour(userId)) {
          await poserTacheDeCloture(userId, new Date())
            .then((r) => { if (r.creee) console.log(`[fil] clôture du vendredi : ${r.n} tâche(s) à trancher user=${userId}`); })
            .catch((e: any) => console.error(`[AutoPlanner] Clôture du vendredi (fil) failed for ${userId}:`, e?.message));
        }

        // 1 sexies bis. « Quand X, alors Y » (spec 2026-12-16) : les règles écrites par l'utilisatrice,
        //              face à ce qui s'est passé depuis deux jours. Avant la génération, qui tient
        //              compte des tâches posées. Une règle déclenchée ne l'est qu'une fois.
        if (filActifPour(userId)) {
          await import("./quand-alors/declencher-deps")
            .then(({ verifierRegles }) => verifierRegles(userId, "48h", debutUtilisateur))
            .then((r) => { if (r.regles) console.log(`[quand-alors] ${r.regles} règle(s) déclenchée(s), ${r.taches} tâche(s) user=${userId}`); })
            .catch((e: any) => console.error(`[AutoPlanner] Règles quand-alors failed for ${userId}:`, e?.message));
        }

        // 1 septies. Chef d'orchestre, étape 2 : les appels d'offres en rédaction posent leurs
        //           jalons (rétro-planifiés depuis la date limite), un « premier jet prêt » pose sa
        //           décision. Avant la génération : elle tient compte de ce temps. Un échec est
        //           consigné et n'arrête rien.
        if (filActifPour(userId)) {
          await import("./orchestre/jalons-ao-deps")
            .then(async ({ depsJalonsAO }) => (await import("./orchestre/jalons-ao")).synchroniserJalonsAO(userId, new Date(), depsJalonsAO))
            .catch((e: any) => console.error(`[AutoPlanner] Jalons AO failed for ${userId}:`, e?.message));
        }

        // 1 octies. Plan à rebours (lot b) : la fenêtre des 2 prochaines semaines avance d'un jour.
        //           Avant la génération, qui tient compte de ces tâches. Un échec n'arrête rien.
        if (planReboursActifPour(userId)) {
          await import("./fil/plan-placement")
            .then(({ placerFenetresActives }) => placerFenetresActives(userId, new Date()))
            .catch((e: any) => console.error(`[AutoPlanner] Plan à rebours failed for ${userId}:`, e?.message));
        }

        // 1 nonies. Relais (chantier B) : les posts de l'entreprise à relayer, la question posée,
        //           la tâche placée ; les relais périmés archivés. Un échec n'arrête rien.
        if ((await import("./relais/interrupteur")).relaisActifPour(userId)) {
          await import("./relais/matin")
            .then(({ relaisDuMatin }) => relaisDuMatin(userId, new Date()))
            .catch((e: any) => console.error(`[AutoPlanner] Relais failed for ${userId}:`, e?.message));
        }

        // 1 decies. Engagement (chantier C) : qui a réagi, dans la cible, prospects préparés et
        //           revue de la semaine. Lectures LinkedIn espacées (jusqu'à plusieurs minutes) :
        //           lancé sans attendre, pour ne pas retarder le plan des autres journées.
        if ((await import("./engagement/interrupteur")).engagementActifPour(userId)) {
          void Promise.all([import("./engagement/jour"), import("./engagement/jour-deps")])
            .then(([{ engagementDuJour }, { depsEngagement }]) => engagementDuJour(userId, new Date(), depsEngagement))
            .then((b) => console.log(`[AutoPlanner] Engagement ${userId}:`, JSON.stringify(b)))
            .catch((e: any) => console.error(`[AutoPlanner] Engagement failed for ${userId}:`, e?.message));
        }

        // 1 undecies. Article de la semaine (chantier D) : tiré du Reel qui a marché, posé en
        //             brouillon dans l'atelier. Un ou deux appels IA. Un échec n'arrête rien.
        if ((await import("./articles/interrupteur")).articlesActifPour(userId)) {
          await Promise.all([import("./articles/semaine"), import("./articles/semaine-deps")])
            .then(([{ articleDeLaSemaine }, { depsArticles }]) => articleDeLaSemaine(userId, new Date(), depsArticles))
            .then((r) => console.log(`[AutoPlanner] Article ${userId}: ${r.statut}`))
            .catch((e: any) => console.error(`[AutoPlanner] Article failed for ${userId}:`, e?.message));
        }

        // 2. Générer les 7 prochains jours de travail
        const workDays = parseWorkDays(prefs?.workDays);
        const dates = nextWorkingDates(debutUtilisateur, 7, workDays, await storage.joursVacances(userId, debutUtilisateur));

        // Fil conducteur : la carte objectifs → étapes, chargée UNE fois pour les 7 jours. Toujours
        // relue (frais) — le planificateur ne place jamais sur une carte vieille de quelques
        // secondes — et gardée pour les écrans qui la liront juste après.
        const fil = filActifPour(userId)
          ? {
              carte: await chargerCarteMemo(userId, filDepuis, { frais: true }).catch((e: any) => {
                console.error(`[AutoPlanner] Carte du fil illisible pour ${userId}:`, e?.message);
                return null;
              }),
            }
          : undefined;

        for (const date of dates) {
          await generateForUser(userId, date, fil).catch(e =>
            console.error(`[AutoPlanner] Generate failed for ${userId} on ${date}:`, e.message)
          );
        }
        await synchroniserValidationsProspection(userId, dates[0] ?? debutUtilisateur).catch(e => console.error(`[AutoPlanner] Validation prospection failed for ${userId}:`, e.message));
        // 2 bis. Placement intelligent (lot d) : équilibre des leviers du plan, puis chaque journée
        //        rangée selon le profil de journée (critique d'abord, en blocs). Tracé dans la reprise,
        //        annulable. Le filet final ci-dessous re-tasse. Un échec n'arrête rien.
        if (planReboursActifPour(userId)) {
          await import("./orchestre/rangement")
            .then(async ({ rangerLeMatin }) => rangerLeMatin(userId, new Date(), (await import("./orchestre/rangement-deps")).depsRangement))
            .then((r) => { if (r.deplacees) console.log(`[placement] ${r.deplacees} tâche(s) rangée(s) user=${userId}`); })
            .catch((e: any) => console.error(`[AutoPlanner] Rangement du matin failed for ${userId}:`, e?.message));
          // 2 ter. Apprentissage (lot e) : les heures réelles s'écartent du profil → proposition à valider.
          await import("./apprentissage/proposer")
            .then(async ({ proposerCorrectionsProfil }) => proposerCorrectionsProfil(userId, new Date(), (await import("./apprentissage/proposer-deps")).depsProposer))
            .then((r) => { if (r.proposees) console.log(`[apprentissage] ${r.proposees} correction(s) de profil proposée(s) user=${userId}`); })
            .catch((e: any) => console.error(`[AutoPlanner] Apprentissage du profil failed for ${userId}:`, e?.message));
        }
        // 2 quater. Campagnes dans le budget (spec 2026-12-04) : à partir du jeudi, la semaine
        //          suivante est écrite (sources choisies par priorité + déclinaisons) ; avant, une
        //          semaine en cours sans aucun contenu est rattrapée. Idempotent.
        if (budgetProductionActifPour(userId)) {
          await import("./campagne/budget/ecrire-semaine-deps")
            .then(({ ecrireSemaineDuMoment }) => ecrireSemaineDuMoment(userId, { siVide: true }))
            .then((r) => { if (r && r.sources + r.declinaisons) console.log(`[campagnes] semaine écrite : ${r.sources} source(s), ${r.declinaisons} déclinaison(s) user=${userId}`); })
            .catch((e: any) => console.error(`[AutoPlanner] Écriture de la semaine failed for ${userId}:`, e?.message));
          // Une seule fois : proposer de retirer les posts déjà prévus au-delà du budget (annulable).
          await import("./campagne/budget/basculer")
            .then(async ({ proposerBascule }) => proposerBascule(userId, new Date(), (await import("./campagne/budget/basculer-deps")).depsBascule))
            .catch((e: any) => console.error(`[AutoPlanner] Bascule des campagnes failed for ${userId}:`, e?.message));
        }
        // 2 quinquies. Atelier v2, « Tes envies » (spec 2026-12-06-atelier-board) : un essai terminé
        //           passe en bilan ; la décision reste à l'utilisatrice (atelier, ligne de l'accueil).
        if (budgetProductionActifPour(userId) && atelierV2ActifPour(userId)) {
          await import("./essais/bilans")
            .then(async ({ passerBilansEssais }) => passerBilansEssais(userId, parisTodayString(new Date()), (await import("./essais/bilans-deps")).depsBilans))
            .then((n) => { if (n) console.log(`[essais] ${n} bilan(s) prêt(s) user=${userId}`); })
            .catch((e: any) => console.error(`[AutoPlanner] Bilans d'essai failed for ${userId}:`, e?.message));
        }

        // 2 sexies. Ce qui traîne depuis plus de deux semaines (spec 2026-12-17) : Naya prépare le tri,
        //           elle le valide en une fois. Au plus un appel IA par semaine sans réponse de sa part.
        if (filActifPour(userId)) {
          await import("./tri/tri")
            .then(async ({ proposerTri }) => proposerTri(userId, new Date(), (await import("./tri/tri-deps")).depsTri))
            .then((r) => { if (r.proposee) console.log(`[tri] tri des tâches qui traînent proposé user=${userId}`); })
            .catch((e: any) => console.error(`[AutoPlanner] Tri des tâches failed for ${userId}:`, e?.message));
        }

        // 3. Filet final, TOUJOURS : la remise en retard et la génération ne re-tassent que
        //    si elles ont écrit quelque chose. Or un rendez-vous ajouté à l'agenda la veille
        //    (« Imetik », 13 oct.) arrive sur des tâches déjà placées sans que rien ne bouge :
        //    chaque matin, toute la suite du planning est re-tassée contre l'agenda.
        await storage.fixOverlappingTasks(userId, debutUtilisateur).catch((e: any) =>
          console.error(`[AutoPlanner] fixOverlappingTasks final ${userId}:`, e.message),
        );
        // 4. Les posts des ateliers d'aujourd'hui et de demain sont rédigés d'avance, sans
        //    retenir le passage (appels IA, un post à la fois).
        void preRedactionMatin(userId)
          .then((n) => { if (n) console.log(`[atelier] ${n} post(s) pré-rédigé(s) user=${userId}`); })
          .catch((e: any) => console.error(`[AutoPlanner] Pré-rédaction failed for ${userId}:`, e?.message));

        processed++;
        await passage?.reussir();
      } catch (err: any) {
        console.error(`[AutoPlanner] Failed for user ${userId}:`, err.message);
        errors++;
        await passage?.echouer(err);
      }
    }

    console.log(`[AutoPlanner] Done — processed: ${processed}, skipped: ${skipped}, errors: ${errors}`);
  } finally {
    // Always release the guard, even if an unexpected error occurs
    isAutoplannerRunning = false;
  }

  return { processed, skipped, errors, enCours };
}

/**
 * Schedule the auto-planner to run every day at 06:00 server time.
 * Call once on server startup.
 */
export function scheduleAutoPlanner(): void {
  const HEURE_MATIN_UTC = 6;

  const passageDuMatin = async (moment: Date, essai = 0): Promise<void> => {
    let aReprendre = true;
    await enFond("AutoPlanner", async () => {
      const r = await suivrePassage("planificateur", () => runDailyAutoPlanner(undefined, moment));
      aReprendre = r.errors > 0 || !!r.enCours;
    })();
    if (aReprendre) revenirPlusTard(essai, (n) => passageDuMatin(moment, n));
  };

  const scheduleNextRun = () => {
    const now = new Date();
    const next6am = new Date(now);
    next6am.setUTCHours(HEURE_MATIN_UTC, 0, 0, 0);

    // If 6am UTC already passed today, schedule for tomorrow
    if (next6am <= now) {
      next6am.setDate(next6am.getDate() + 1);
    }

    const msUntil6am = next6am.getTime() - now.getTime();
    console.log(`[AutoPlanner] Next morning run at ${next6am.toISOString()} (in ${Math.round(msUntil6am / 60000)}min)`);

    setTimeout(async () => {
      await passageDuMatin(next6am);
      scheduleNextRun();
    }, msUntil6am);
  };

  // Rattrapage : serveur redémarré à 6 h, ou tué pendant le passage (plusieurs minutes). Seulement
  // dans la matinée : plus tard, on ne remanie pas une journée commencée.
  const moment = dernierMoment(HEURE_MATIN_UTC, new Date());
  if (Date.now() - moment.getTime() < RATTRAPAGE_MATIN_MS) {
    matinDejaPasse(moment)
      .then((passe) => { if (!passe) return passageDuMatin(moment); })
      .catch((err) => console.error('[AutoPlanner] Catch-up error:', err));
  }

  scheduleNextRun();
}

const RATTRAPAGE_MATIN_MS = 4 * 3600_000;
const REPRISES_MAX = 2;

/** Un passage en échec, ou tenu par un autre serveur (peut-être tué depuis) : on y revient, bail écoulé. */
function revenirPlusTard(essai: number, passage: (essai: number) => Promise<unknown>): void {
  if (essai >= REPRISES_MAX) return;
  setTimeout(() => { void passage(essai + 1); }, BAIL_MS + 60_000);
}

/** Avant les réservations par utilisatrice (premier démarrage de cette version), seule la ligne
 *  globale dit que le passage du jour a eu lieu. */
async function matinDejaPasse(moment: Date): Promise<boolean> {
  const etats = await lireEtatsTachesFond();
  if (etats.some((e) => e.nom.startsWith("matin:"))) return false; // la réservation tranche, par utilisatrice
  const succes = etats.find((e) => e.nom === "planificateur")?.dernierSucces;
  return !!succes && new Date(succes) >= moment;
}

/**
 * Asks Haiku whether a multiply-deferred task is still worth scheduling.
 * Returns 'reschedule' (keep scheduling it) or 'dismiss' (flag for user review).
 * Defaults to 'reschedule' on any error so we never silently drop tasks.
 */
async function evaluateTaskRelevance(task: any): Promise<'reschedule' | 'dismiss'> {
  const result = await evaluateTaskRelevanceFull(task);
  return result.stillRelevant ? 'reschedule' : 'dismiss';
}

async function evaluateTaskRelevanceFull(task: any): Promise<{
  stillRelevant: boolean;
  reasoning: string;
  suggestedReformulation?: string;
}> {
  const timesDeferred = task.learnedAdjustmentCount || 0;

  const prompt = `Tu gères le planning d'un entrepreneur. Cette tâche a été automatiquement reportée ${timesDeferred} fois sans être accomplie.

Tâche : "${task.title}"
${task.description ? `Description : ${task.description}` : ''}
Priorité : ${task.priority || 1}/5 (1 = haute)
Durée estimée : ${task.estimatedDuration || 30} min

Évalue si cette tâche est encore pertinente ou si elle semble abandonnée/dépassée.

Réponds UNIQUEMENT avec ce JSON valide, sans texte autour :
{"stillRelevant": true|false, "reasoning": "une phrase max expliquant pourquoi", "suggestedReformulation": "version reformulée si pertinente mais mal formulée, sinon null"}`;

  try {
    const raw = await callClaude({
      model: CLAUDE_MODELS.fast,
      messages: [{ role: 'user', content: prompt }],
      max_tokens: 150,
    });
    const parsed = JSON.parse(raw.trim());
    return {
      stillRelevant: parsed.stillRelevant !== false,
      reasoning: parsed.reasoning || '',
      suggestedReformulation: parsed.suggestedReformulation || undefined,
    };
  } catch {
    return { stillRelevant: true, reasoning: '' }; // Safe fallback: jamais supprimer sur erreur IA
  }
}

/**
 * Reprise de minuit (Paris) : ce qui n'a pas été fait de la journée qui se termine est repris par
 * Naya (services/reprise) et replacé à partir du jour qui commence (ou du prochain jour ouvré).
 * Jamais avant minuit : la soirée reste à elle, une séance du soir peut encore faire et cocher les
 * tâches du jour (arbitrage de Jeanne, 21 déc. 2026 ; avant : 17 h UTC, 18 h ou 19 h à Paris).
 */

/** Le dernier minuit à Paris, au plus tard `maintenant` (23 h UTC l'hiver, 22 h l'été). */
export function dernierMinuitParis(maintenant: Date): Date {
  return parisWallClockToInstant(parisTodayString(maintenant), "00:00");
}

/** Le prochain minuit à Paris, strictement après `maintenant`. */
export function prochainMinuitParis(maintenant: Date): Date {
  return parisWallClockToInstant(plusJours(parisTodayString(maintenant), 1), "00:00");
}

/**
 * `moment` : le minuit du passage. Le jour du passage est celui qui commence à ce minuit : tout ce
 * qui précède, la journée finie comprise, est en retard ; rien de ce jour-là ne l'est. Rattrapé plus
 * tard (serveur arrêté à minuit), rien n'est replacé avant l'heure qu'il est. Rend le nombre
 * d'utilisatrices à revoir (échec, ou passage tenu par un autre serveur).
 */
export async function runEndOfDayRollover(moment: Date = dernierMinuitParis(new Date())): Promise<number> {
  const today = parisTodayString(moment);
  const userIds = await storage.getActiveUserIds(); // base coupée : l'erreur remonte, on y revient
  console.log(`[Reprise] Reprise de minuit pour ${userIds.length} utilisatrice(s)`);
  const deps = await depsReprise();
  let aReprendre = 0;

  for (const userId of userIds) {
    if (arretDemande()) return aReprendre + 1; // le serveur suivant continue à son démarrage
    try {
      const prefs = await storage.getUserPreferences(userId);
      if (prefs?.planningStatus === 'paused') continue;
      if (prefs?.planningStartDate && prefs.planningStartDate > today) continue;
      const workDays = parseWorkDays(prefs?.workDays);
      const off = await storage.joursVacances(userId, today);
      const cible = workDays.has(dayOfWeekName(today)) && !off.has(today) ? today : nextWorkDay(today, workDays, off);
      // Même nom de réservation qu'à 17 h UTC : la reprise du soir faite avant ce changement compte.
      const r = await passageUnique(`reprise_soir:${userId}`, moment, async () => {
        const reprise = await passageUnique(`reprise:${userId}`, null, () =>
          reprendreTaches(deps, { userId, aujourdhui: today, cible, inclureAujourdhui: false, maintenantMin: currentParisTimeMin() }));
        if (reprise.etat !== "fait") throw new Error("une autre reprise est en cours");
      });
      if (r.etat !== "fait") console.log(`[Reprise] Reprise de minuit ${r.etat === "deja_fait" ? "déjà faite" : "en cours sur un autre serveur"} user=${userId}`);
      if (r.etat === "en_cours") aReprendre++;
    } catch (err: any) {
      console.error(`[Reprise] Reprise de minuit user=${userId} :`, err?.message ?? err);
      aReprendre++;
    }
  }
  return aReprendre;
}

export function scheduleEndOfDayRollover(): void {
  const passageDeMinuit = async (moment: Date, essai = 0): Promise<void> => {
    let aReprendre = 1;
    await enFond("Rollover", async () => { aReprendre = await runEndOfDayRollover(moment); })();
    if (aReprendre > 0) revenirPlusTard(essai, (n) => passageDeMinuit(moment, n));
  };

  const scheduleNextRun = () => {
    const minuit = prochainMinuitParis(new Date());
    const msUntil = minuit.getTime() - Date.now();
    console.log(`[Rollover] Prochaine reprise à minuit (Paris) : ${minuit.toISOString()} (dans ${Math.round(msUntil / 60000)} min)`);

    setTimeout(async () => {
      await passageDeMinuit(minuit);
      scheduleNextRun();
    }, msUntil);
  };

  // Rattrapage au démarrage (déploiement, serveur arrêté à minuit) : la reprise du dernier minuit,
  // si elle n'est pas faite. Déjà faite : la réservation le dit, rien n'est refait.
  void passageDeMinuit(dernierMinuitParis(new Date()));

  scheduleNextRun();
}

// Guard: prevents concurrent intra-day runs
let isIntraDayRunning = false;

/**
 * Intra-day continuous rescheduler.
 * Runs every 15 minutes during work hours.
 * Moves overdue incomplete tasks to the next available slot today,
 * falling back to the next work day if today is full.
 * Tasks deferred 3+ times are evaluated by AI before being moved again.
 */
async function runIntraDayReschedule(): Promise<void> {
  if (isIntraDayRunning) return;
  isIntraDayRunning = true;

  try {
    const today = todayStringParis();
    const nowMin = currentParisTimeMin();

    // Only run during broad work hours (07:00–22:00 Paris) to avoid noise
    if (nowMin < 7 * 60 || nowMin > 22 * 60) return;

    const userIds = await storage.getActiveUserIds().catch(() => [] as string[]);

    for (const userId of userIds) {
      try {
        const prefs = await storage.getUserPreferences(userId);

        // Skip si la planification n'a pas encore démarré
        if (prefs?.planningStartDate && prefs.planningStartDate > today) continue;

        const workDays = parseWorkDays(prefs?.workDays);
        const workDayStart = (prefs as any)?.workDayStart || '09:00';
        const workDayEnd   = (prefs as any)?.workDayEnd   || '18:00';
        const dayEndMin    = hhmmToMin(workDayEnd);

        // All tasks scheduled for today
        const todayTasks = await storage.getTasksInRange(userId, today, today).catch(() => []);

        // Overdue = scheduled today, time has passed by 10+ min, not completed
        const overdue = (todayTasks as any[]).filter(t =>
          !t.completed &&
          t.scheduledTime &&
          hhmmToMin(t.scheduledTime) + (t.estimatedDuration || 30) <= nowMin - 10
        );

        if (overdue.length === 0) continue;

        // Build blocked ranges for today
        const blockedToday = buildBlockedRanges(todayTasks as any[], prefs);
        const calToday = await getCalendarBlockedRanges(userId, today).catch(() => []);
        blockedToday.push(...calToday);

        // Build blocked ranges for next work day (overflow target)
        const tomorrowDate = nextWorkDay(today, workDays, await storage.joursVacances(userId, today));
        const tomorrowTasks = await storage.getTasksInRange(userId, tomorrowDate, tomorrowDate).catch(() => []);
        const blockedTomorrow = buildBlockedRanges(tomorrowTasks as any[], prefs);
        const calTomorrow = await getCalendarBlockedRanges(userId, tomorrowDate).catch(() => []);
        blockedTomorrow.push(...calTomorrow);

        // Start from "now + 5 min" so we don't schedule in the past
        let curSlot = Math.max(
          nowMin + 5,
          blockedToday.reduce((max, r) => Math.max(max, r.end), hhmmToMin(workDayStart))
        );
        let tomorrowSlot = blockedTomorrow.reduce((max, r) => Math.max(max, r.end), hhmmToMin(workDayStart));

        // Process highest-priority tasks first (lower priority number = higher priority)
        for (const task of overdue.sort((a: any, b: any) => (a.priority || 5) - (b.priority || 5))) {
          const dur           = task.estimatedDuration || 30;
          const timesDeferred = task.learnedAdjustmentCount || 0;

          // AI gate for tasks deferred 2+ times (Priorité 5 — rollover intelligent)
          if (timesDeferred >= 2) {
            const evaluation = await evaluateTaskRelevanceFull(task);
            if (!evaluation.stillRelevant) {
              console.log(`[IntraDay] Task ${task.id} "${task.title}" flagged for review (deferred ${timesDeferred}x)`);
              // Créer un message Companion pour proposer reformulation ou suppression
              storage.saveCompanionMessage({
                userId,
                role: 'assistant',
                content: `La tâche "${task.title}" a été repoussée ${timesDeferred} fois. ${evaluation.reasoning}\n\nJe te propose deux options : je la reformule pour la rendre plus actionnable, ou on la supprime. Qu'est-ce que tu préfères ?`,
                platform: 'web',
              }).catch(() => {});
              continue; // Ne pas rollover — laisser le Companion gérer
            }
          }

          // Find next available slot today, skipping blocked ranges
          let attempts = 0;
          while (attempts++ < 20) {
            const overlap = blockedToday.find(r => curSlot < r.end && curSlot + dur > r.start);
            if (!overlap) break;
            curSlot = overlap.end;
          }

          let targetDate: string;
          let targetSlot: number;

          if (curSlot + dur <= dayEndMin) {
            // Slot available today
            targetDate = today;
            targetSlot = curSlot;
          } else {
            // Today is full — try next work day
            let ovAttempts = 0;
            while (ovAttempts++ < 20) {
              const overlap = blockedTomorrow.find(r => tomorrowSlot < r.end && tomorrowSlot + dur > r.start);
              if (!overlap) break;
              tomorrowSlot = overlap.end;
            }
            if (tomorrowSlot + dur > dayEndMin) continue; // No room anywhere — skip
            targetDate = tomorrowDate;
            targetSlot = tomorrowSlot;
          }

          await storage.updateTask(task.id, {
            scheduledDate: targetDate,
            scheduledTime: minToHHMM(targetSlot),
            scheduledEndTime: minToHHMM(targetSlot + dur),
            learnedAdjustmentCount: timesDeferred + 1,
          }).catch(e => console.error(`[IntraDay] updateTask ${task.id}:`, e.message));

          // Intelligence layer — non-blocking
          handleTaskDeferral(userId, task, timesDeferred + 1).catch(e =>
            console.error(`[IntraDay] handleTaskDeferral ${task.id}:`, e.message)
          );

          // Update local blocked ranges to prevent double-booking
          if (targetDate === today) {
            blockedToday.push({ start: targetSlot, end: targetSlot + dur });
            curSlot = targetSlot + dur;
          } else {
            blockedTomorrow.push({ start: targetSlot, end: targetSlot + dur });
            tomorrowSlot = targetSlot + dur;
          }
        }

        // Filet anti-chevauchement après repositionnement (aujourd'hui + débordements).
        await storage.fixOverlappingTasks(userId, today).catch((e: any) =>
          console.error(`[IntraDay] fixOverlappingTasks ${userId}:`, e.message),
        );
      } catch (err: any) {
        console.error(`[IntraDay] Error for user ${userId}:`, err.message);
      }
    }
  } finally {
    isIntraDayRunning = false;
  }
}

/**
 * ARRETE le 17 septembre 2026 (arbitrage de Jeanne). N'est plus appele par server/index.ts.
 *
 * Ce worker deplacait toutes les 15 minutes chaque tache dont l'heure etait depassee de
 * 10 min sans etre cochee, et pouvait la pousser au lendemain en pleine journee. Il detruisait
 * le signal « prevue a 10h, faite a 11h30 » en re-horodatant la tache avant que
 * l'utilisatrice ait pu la cocher.
 *
 * ETAT REEL : `runIntraDayReschedule` n'est desormais appelee de NULLE PART. C'est du code
 * mort, ~140 lignes qui savent deplacer des taches. Je ne le supprime pas dans ce commit —
 * une suppression de cette taille merite d'etre relue separement — mais il ne doit pas
 * rester longtemps : du code mort capable de deplacer des taches est une reactivation
 * accidentelle qui attend.
 */
export function scheduleIntraDayReschedule(): void {
  console.log('[IntraDay] Re-tassage automatique DESACTIVE — reprise unique a minuit (Paris).');
}
