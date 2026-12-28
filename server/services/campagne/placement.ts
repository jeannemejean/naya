// Placement d'une campagne dans l'agenda : posts (répartis par semaine) et leurs tâches de
// production (dérivées de chaque post, à rebours de sa publication), puis les autres tâches
// générées (phases, jours travaillés, indisponibilités, 3 tâches par jour, créneaux).
//
// Partagé par `/launch`, `/regenerate-content`, `/resume`, `/redeploy` et « repenser » ; ce
// qui diffère entre eux est passé en paramètre (fenêtre [debut, fin], contrôle de créneaux).
import { localWallClock, parisWallClockToInstant } from '../../utils/timezone';
import { heuresDuJour, matriceGenerique, meilleuresHeures, type Matrice, type MesurePost } from "@shared/meilleures-heures";
import { formatDate as campaignDateToStr, addDays as campaignAddDays } from "../../utils/dateUtils";
import {
  etapesProductionPourPost, jourDeProduction, jourDuPost, postAProduire,
  estTacheContenuGeneree, estTacheProspection, mapFormatToPostFormat,
} from "./production";
import { demiJourneesDe, horairesDe, journeeDe, type DemiJournee, type Journee } from "@shared/journee";
import { placerAteliers } from "../atelier/placement";
import { rattacheurDuPassage } from "../fil/rattachement";
import { computePhaseRanges } from "./phases";
import { raisonDuPost } from "./budget/pieces";

export const DAY_ABBRS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
export const DEFAULT_WORK_DAYS = new Set(['mon', 'tue', 'wed', 'thu', 'fri']);

export function parseWorkDays(csv: string | null | undefined): Set<string> {
  if (csv === null || csv === undefined) return DEFAULT_WORK_DAYS;
  if (csv.trim() === '') return new Set<string>();
  const days = csv.split(',').map(d => d.trim().toLowerCase()).filter(d => DAY_ABBRS.includes(d));
  return new Set(days);
}

export function hhmmToMin(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + (m || 0);
}

export function minToHHMM(mins: number): string {
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}

// Déplacé dans ./phases (pur) ; réexporté ici pour les appelants existants.
export { computePhaseRanges };

export function assignPublicationDates(
  phaseTasks: Array<any>,
  phaseStart: Date,
  phaseEnd: Date,
  isWorkDayFn: (d: string) => boolean
): Date[] {
  const n = phaseTasks.length;
  const phaseDays = Math.max(1, Math.round((phaseEnd.getTime() - phaseStart.getTime()) / 86400000));
  return phaseTasks.map((_, idx) => {
    const targetDayOffset = Math.round((idx + 1) * phaseDays / (n + 1));
    let pubDate = campaignAddDays(phaseStart, targetDayOffset);
    if (pubDate > phaseEnd) pubDate = new Date(phaseEnd);
    if (pubDate < phaseStart) pubDate = new Date(phaseStart);
    for (let tries = 0; tries < 14; tries++) {
      if (isWorkDayFn(campaignDateToStr(pubDate))) break;
      pubDate = campaignAddDays(pubDate, 1);
    }
    return pubDate;
  });
}

export function mapFormatToContentType(format: string): string {
  const f = format.toLowerCase();
  if (f.includes('email') || f.includes('newsletter')) return 'email';
  if (f.includes('article') || f.includes('blog')) return 'article';
  if (f.includes('story') || f.includes('reel') || f.includes('video')) return 'story';
  if (f.includes('carousel') || f.includes('carrousel')) return 'carousel';
  return 'post';
}

// ─── Placement ───────────────────────────────────────────────────────────────

/** Les fonctions de `storage` utilisées par le placement (injectables pour les tests). */
export interface PlacementDeps {
  getUserPreferences(userId: string): Promise<any>;
  getDayAvailabilityRange(userId: string, startDate: string, endDate: string): Promise<any[]>;
  getTasksInRange?(userId: string, startDate: string, endDate: string): Promise<any[]>;
  checkSlotAvailability?(userId: string, date: string, startTime: string, durationMinutes: number): Promise<{ available: boolean; nextAvailableTime?: string }>;
  createTask?(task: any): Promise<any>;
  createContent?(content: any): Promise<any>;
  /** Posts d'une campagne (`storage.getContent(userId, limit, projectId, campaignId)`). */
  getContent?(userId: string, limit?: number, projectId?: number, campaignId?: number): Promise<any[]>;
  /**
   * Meilleures heures (lot 7) : posts publiés et mesurés de la marque sur un réseau. Absent ou
   * en échec : la grille générique du réseau.
   */
  getMesuresPublication?(userId: string, projectId: number | null, reseau: string, depuis: Date): Promise<MesurePost[]>;
  /** Tâches reliées à ces posts (`tasks.content_id`), faites ou non. */
  getTasksForContents?(userId: string, contentIds: number[]): Promise<any[]>;
  /** Posts de l'utilisatrice dont la publication tombe dans [debut, fin[ (atelier de la semaine). */
  getPostsEntre?(userId: string, debut: Date, fin: Date): Promise<any[]>;
  /** Tâches d'atelier (non archivées) de la semaine qui commence ce lundi. */
  getTachesAtelier?(userId: string, semaine: string): Promise<any[]>;
  updateTask?(id: number, patch: any): Promise<any>;
}

export interface CampagnePlacable {
  id: number;
  projectId?: number | null;
  phases?: unknown;
  generatedTasks?: unknown;
  contentPlan?: unknown;
}

/**
 * Rend la méthode `nom` de `deps` LIÉE à `deps`. En production, `deps` est l'objet
 * `storage` (une instance de classe) : une méthode extraite sans `bind` perd son `this`
 * et plante au premier appel interne (`this.…`) — c'est ce qui a vidé deux campagnes
 * repensées le 7 oct. 2026 (« Cannot read properties of undefined (reading
 * 'checkSlotAvailability') »).
 */
export function requis<K extends keyof PlacementDeps>(deps: PlacementDeps, nom: K): NonNullable<PlacementDeps[K]> {
  const f = deps[nom];
  if (typeof f !== "function") throw new Error(`PlacementDeps.${String(nom)} manquant`);
  return (f as Function).bind(deps) as NonNullable<PlacementDeps[K]>;
}

export async function joursTravailles(deps: PlacementDeps, userId: string, debutStr: string, finStr: string) {
  const prefs = await deps.getUserPreferences(userId);
  const workDaySet = parseWorkDays(prefs?.workDays);
  const availability = await deps.getDayAvailabilityRange(userId, debutStr, finStr);
  const offDates = new Set<string>(
    availability.filter((a: any) => a.dayType === 'off').map((a: any) => a.date as string)
  );
  const isWorkDay = (dateStr: string): boolean => {
    if (offDates.has(dateStr)) return false;
    const dow = new Date(dateStr + 'T00:00:00').getDay();
    return workDaySet.has(DAY_ABBRS[dow]);
  };
  return { prefs, isWorkDay, demi: demiJourneesDe(availability) };
}

/**
 * Grille des créneaux en mémoire : les PLAGES OCCUPÉES de chaque jour (tâches existantes,
 * pause déjeuner, créneaux attribués), dans les heures de travail de l'utilisatrice.
 *
 * Jusqu'au 15 oct. 2026, la grille ne retenait qu'un « prochain créneau libre » par jour — la
 * fin de la DERNIÈRE tâche. Une journée libre le matin mais avec une tâche à 17 h passait pour
 * pleine : l'atelier de la semaine du 26 octobre est parti au 16 octobre, un autre à 18 h 11.
 * Elle cherche désormais le premier trou assez grand.
 *
 * `demi` : les demi-journées (joursTravailles) ; l'autre moitié de ces jours-là n'a jamais de place.
 */
export function grilleCreneaux(prefs: any, existingTasks: any[], demi: Map<string, DemiJournee> = new Map()) {
  const horaires = horairesDe(prefs);
  const fenetre = (dateStr: string): Journee => journeeDe(demi.get(dateStr), horaires);
  const LUNCH_START = hhmmToMin(prefs?.lunchBreakStart || '12:00');
  const LUNCH_END = hhmmToMin(prefs?.lunchBreakEnd || '13:00');
  const BUFFER = 15;

  // Plages occupées [début, fin) par jour, tampon compris après chaque tâche.
  const occupees = new Map<string, Array<[number, number]>>();
  const ajouter = (dateStr: string, debut: number, fin: number) => {
    const l = occupees.get(dateStr) ?? [];
    l.push([debut, fin]);
    l.sort((x, y) => x[0] - y[0]);
    occupees.set(dateStr, l);
  };
  for (const t of existingTasks) {
    if (!t.scheduledDate || !t.scheduledTime || !/^\d{2}:\d{2}$/.test(t.scheduledTime)) continue;
    const debut = hhmmToMin(t.scheduledTime);
    ajouter(t.scheduledDate, debut, debut + (t.estimatedDuration || 30) + BUFFER);
  }

  /** Premier début possible pour `duree` minutes ce jour-là, ou null si aucun trou. */
  const premierTrou = (dateStr: string, duree: number): number | null => {
    const plages = [...(occupees.get(dateStr) ?? []), [LUNCH_START, LUNCH_END] as [number, number]]
      .sort((x, y) => x[0] - y[0]);
    const journee = fenetre(dateStr);
    let curseur = journee.debut;
    for (const [debut, fin] of plages) {
      if (debut - curseur >= duree && curseur + duree <= journee.fin) return curseur;
      if (fin > curseur) curseur = fin;
    }
    return curseur + duree <= journee.fin ? curseur : null;
  };
  /** Sans trou : après la dernière plage (débordement, comme avant — l'appelant a vérifié aDeLaPlace). */
  const apresTout = (dateStr: string) =>
    Math.max(fenetre(dateStr).debut, ...(occupees.get(dateStr) ?? []).map(([, fin]) => fin));

  return {
    /** Les heures de travail de ce jour-là, en minutes. */
    fenetre,
    aDeLaPlace(dateStr: string, durationMin: number): boolean {
      return premierTrou(dateStr, durationMin) !== null;
    },
    attribuer(dateStr: string, durationMin: number): string {
      const debut = premierTrou(dateStr, durationMin) ?? apresTout(dateStr);
      ajouter(dateStr, debut, debut + durationMin + BUFFER);
      return minToHHMM(debut);
    },
    /** L'heure réellement écrite diffère de l'heure attribuée : la grille la suit. */
    caler(dateStr: string, hhmm: string, durationMin: number) {
      const debut = hhmmToMin(hhmm);
      ajouter(dateStr, debut, debut + durationMin + BUFFER);
    },

    /** Un créneau fixe (la publication) occupe sa plage. */
    occuper(dateStr: string, hhmm: string, durationMin: number) {
      const debut = hhmmToMin(hhmm);
      ajouter(dateStr, debut, debut + durationMin + BUFFER);
    },
  };
}
export type Grille = ReturnType<typeof grilleCreneaux>;

/** Heure attribuée en mémoire, revérifiée en base si demandé (lancements concurrents). */
export async function heureDeCreneau(
  deps: PlacementDeps, grille: Grille, userId: string, dateStr: string, duree: number, controleCreneaux: boolean,
): Promise<string> {
  const inMemoryTime = grille.attribuer(dateStr, duree);
  if (!controleCreneaux) return inMemoryTime;
  const slotCheck = await requis(deps, 'checkSlotAvailability')(userId, dateStr, inMemoryTime, duree);
  const scheduledTime = (!slotCheck.available && slotCheck.nextAvailableTime) ? slotCheck.nextAvailableTime : inMemoryTime;
  // La plage attribuée en mémoire reste réservée : la base l'a dite prise (par quelque chose
  // que la grille ne connaît pas). On y ajoute la plage réellement écrite.
  if (scheduledTime !== inMemoryTime) grille.caler(dateStr, scheduledTime, duree);
  return scheduledTime;
}

/**
 * Heure DANS la journée de travail, ou null : la tâche garde son jour, sans heure (elle se
 * range dans « à caser »). Jamais de débordement le soir : le 1er déc. 2026, des journées
 * pleines ont posé un atelier contenu à 21 h 15 (après un créneau du soir) et un autre à 18 h 50.
 */
export async function heureDansLaJournee(
  deps: PlacementDeps, grille: Grille, userId: string, dateStr: string, duree: number, controleCreneaux: boolean,
): Promise<string | null> {
  if (!grille.aDeLaPlace(dateStr, duree)) return null;
  const heure = await heureDeCreneau(deps, grille, userId, dateStr, duree, controleCreneaux);
  return hhmmToMin(heure) + duree <= grille.fenetre(dateStr).fin ? heure : null;
}

/**
 * Crée les tâches générées de la campagne entre `debut` et `fin` (phases réparties sur la
 * fenêtre, jours travaillés, indisponibilités, 3 tâches par jour).
 *
 * Seules les tâches HORS CONTENU et HORS PROSPECTION du texte généré sont placées, une
 * tâche par entrée :
 * - la production des posts dérive des posts eux-mêmes (`placerTachesProductionPosts`),
 *   reliée par `content_id` et planifiée à rebours de chaque publication ;
 * - la prospection est automatisée par le pipeline de prospection : le planning ne doit
 *   pas demander d'écrire des messages à la main.
 *
 * `controleCreneaux` (défaut : oui) vérifie chaque créneau en base avant d'écrire
 * (`checkSlotAvailability`) ; `/redeploy` ne le faisait pas et continue de s'en passer.
 *
 * `bornerA` (défaut : aucune borne, comportement historique de launch/redeploy) : aucune
 * tâche n'est créée après ce jour. Sans elle, la recherche de créneau (jusqu'à 30 jours)
 * peut déborder après `fin`.
 */
export async function placerTachesCampagne(
  deps: PlacementDeps,
  { userId, campaign, debut, fin, controleCreneaux = true, bornerA }: {
    userId: string; campaign: CampagnePlacable; debut: Date; fin: Date; controleCreneaux?: boolean; bornerA?: Date;
  },
): Promise<{ creees: number }> {
  const borneStr = bornerA ? campaignDateToStr(bornerA) : null;
  const apresBorne = (ds: string): boolean => borneStr !== null && ds > borneStr;
  const startDate = debut;
  const campaignDays = Math.round((fin.getTime() - debut.getTime()) / 86400000);
  const startStr = campaignDateToStr(startDate);
  const endDateStr = campaignDateToStr(fin);

  const existingTasks = await requis(deps, 'getTasksInRange')(userId, startStr, endDateStr);
  const { prefs, isWorkDay, demi } = await joursTravailles(deps, userId, startStr, endDateStr);
  const grille = grilleCreneaux(prefs, existingTasks, demi);

  const phases = (campaign.phases || []) as Array<{ number: number; name: string; duration: string }>;
  const phaseRanges = computePhaseRanges(phases, startDate, campaignDays);

  const generatedTasks = ((campaign.generatedTasks || []) as Array<{
    title: string; description: string; type: string; category: string;
    priority: number; estimatedDuration: number; taskEnergyType: string; phase?: number;
  }>).filter((t) => t && !estTacheContenuGeneree(t) && !estTacheProspection(t));

  const tasksByPhase: Record<number, typeof generatedTasks> = {};
  for (const t of generatedTasks) {
    const p = parseInt(String(t.phase), 10) || 1;
    if (!tasksByPhase[p]) tasksByPhase[p] = [];
    tasksByPhase[p].push(t);
  }

  let tasksCreated = 0;
  const CAMPAIGN_DAY_CAP = 3;
  const campaignDayCounts = new Map<string, number>();
  for (const t of existingTasks) {
    if (!t.scheduledDate) continue;
    campaignDayCounts.set(t.scheduledDate, (campaignDayCounts.get(t.scheduledDate) || 0) + 1);
  }
  const campaignDayAvailable = (dateStr: string, durationMin: number): boolean =>
    (campaignDayCounts.get(dateStr) || 0) < CAMPAIGN_DAY_CAP && grille.aDeLaPlace(dateStr, durationMin);

  const sortedPhaseNums = Object.keys(tasksByPhase).map(Number).sort((a, b) => a - b);

  // Fil conducteur : objectif et étape de chaque tâche, `{}` hors interrupteur (carte chargée une fois).
  const rattacher = rattacheurDuPassage(userId);

  for (const phaseNum of sortedPhaseNums) {
    const phaseTasks = tasksByPhase[phaseNum];
    const phaseRange = phaseRanges[phaseNum] || { start: startDate, end: campaignAddDays(startDate, 7) };
    const dates = assignPublicationDates(phaseTasks, phaseRange.start, phaseRange.end, isWorkDay);

    for (let taskIdx = 0; taskIdx < phaseTasks.length; taskIdx++) {
      const task = phaseTasks[taskIdx];
      const duree = task.estimatedDuration || 30;
      let scheduledDate = new Date(dates[taskIdx]);
      if (scheduledDate < phaseRange.start) scheduledDate = new Date(phaseRange.start);
      if (scheduledDate < startDate) scheduledDate = new Date(startDate);

      let safety = 0;
      let foundSlot = false;
      while (safety < 30) {
        const ds = campaignDateToStr(scheduledDate);
        if (apresBorne(ds)) break;
        if (isWorkDay(ds) && campaignDayAvailable(ds, duree)) { foundSlot = true; break; }
        scheduledDate = campaignAddDays(scheduledDate, 1);
        safety++;
      }
      if (!foundSlot) {
        console.warn(`Campaign ${campaign.id}: could not find a slot for "${task.title}" within 30-day search`);
        continue;
      }

      const scheduledDateStr = campaignDateToStr(scheduledDate);
      campaignDayCounts.set(scheduledDateStr, (campaignDayCounts.get(scheduledDateStr) || 0) + 1);
      const scheduledTime = await heureDansLaJournee(deps, grille, userId, scheduledDateStr, duree, controleCreneaux);
      const rattachement = await rattacher({
        projectId: campaign.projectId ?? null, campaignId: campaign.id, type: task.type || 'planning',
      });

      await requis(deps, 'createTask')({
        userId,
        projectId: campaign.projectId ?? undefined,
        campaignId: campaign.id,
        title: task.title,
        description: task.description,
        type: task.type || 'planning',
        category: task.category || 'planning',
        priority: task.priority || 2,
        estimatedDuration: duree,
        taskEnergyType: task.taskEnergyType,
        source: 'campaign',
        scheduledDate: scheduledDateStr,
        scheduledTime,
        scheduledEndTime: scheduledTime ? minToHHMM(hhmmToMin(scheduledTime) + duree) : null,
        completed: false,
        ...rattachement,
      });
      tasksCreated++;
    }
  }

  return { creees: tasksCreated };
}

// ─── Production des posts ────────────────────────────────────────────────────

export interface PostPlacable {
  id: number;
  title?: string | null;
  postFormat?: string | null;
  contentType?: string | null;
  autoPost?: boolean | null;
  scheduledFor?: Date | string | null;
  projectId?: number | null;
  campaignId?: number | null;
  salonId?: number | null;
  publishedAt?: unknown;
  postStatus?: string | null;
  contentStatus?: string | null;
  /** `presence` : post proposé par Naya pour la cadence de présence (ouvre un atelier). */
  origine?: string | null;
}

const aujourdhuiLocal = () => campaignDateToStr(new Date());
const plusJours = (ds: string, n: number) => campaignDateToStr(campaignAddDays(new Date(ds + 'T00:00:00'), n));
// Heure de Paris : le serveur tourne en UTC, `getHours()` décalait « Publier » de 2 h.
const heureDuPost = (d: Date | string) => minToHHMM(localWallClock('Europe/Paris', new Date(d)).minuteOfDay);

/**
 * Production des posts : depuis l'atelier de contenu (spec 2026-10-14), UNE session par
 * semaine (« Atelier contenu » + « Valider la semaine ») au lieu de 3 à 5 tâches par post ;
 * seules les étapes vidéo hors écran (tourner, monter) restent des tâches du post. Voir
 * services/atelier/placement.ts. Idempotent. `existantes` n'est plus utilisé (les tâches liées
 * sont relues), il reste pour la compatibilité des appelants.
 */
export async function placerTachesProductionPosts(
  deps: PlacementDeps,
  { userId, posts, aujourdhui = aujourdhuiLocal(), controleCreneaux = true }: {
    userId: string; posts: PostPlacable[]; aujourdhui?: string; controleCreneaux?: boolean;
    existantes?: Array<{ contentId?: number | null; title?: string | null }>;
  },
): Promise<{ creees: number }> {
  return placerAteliers(deps, { userId, posts, aujourdhui, controleCreneaux });
}

/**
 * Idempotent : pour chaque post à venir et non publié de la campagne, crée les tâches de
 * production qui manquent (une étape déjà présente, faite ou non, n'est pas recréée).
 * Sert à `/resume`, `/redeploy` et au script de rattrapage des campagnes existantes.
 */
export async function placerTachesProductionPourCampagne(
  deps: PlacementDeps,
  { userId, campaignId, aujourdhui = aujourdhuiLocal(), controleCreneaux = true }: {
    userId: string; campaignId: number; aujourdhui?: string; controleCreneaux?: boolean;
  },
): Promise<{ creees: number }> {
  const posts = ((await requis(deps, 'getContent')(userId, 100000, undefined, campaignId)) as PostPlacable[])
    .filter((p) => typeof p?.id === 'number' && postAProduire(p, aujourdhui));
  if (posts.length === 0) return { creees: 0 };
  const existantes = await requis(deps, 'getTasksForContents')(userId, posts.map((p) => p.id));
  return placerTachesProductionPosts(deps, { userId, posts, aujourdhui, controleCreneaux, existantes });
}

/**
 * Crée les posts du plan de contenu, répartis sur les jours travaillés de chaque semaine à
 * partir de `debut`, PUIS les tâches de production de chacun (`placerTachesProductionPosts`) :
 * un post n'est jamais créé sans ses tâches. `fin` borne seulement la lecture des
 * indisponibilités (défaut : un an).
 * `bornerA` (défaut : aucune borne, comportement historique) : un post dont le jour calculé
 * tombe après ce jour n'est pas créé.
 * Jamais de publication automatique : le texte d'un post de campagne est une consigne.
 */
export async function placerPostsCampagne(
  deps: PlacementDeps,
  { userId, campaign, debut, fin, bornerA, aujourdhui, controleCreneaux = true, plafondParSemaine = null, apartirDe, portees }: {
    userId: string; campaign: CampagnePlacable; debut: Date; fin?: Date; bornerA?: Date;
    aujourdhui?: string; controleCreneaux?: boolean;
    /** Aucun post un jour antérieur (spec 2026-12-04 : semaine courante écrite en cours de route). */
    apartirDe?: string;
    /** Rythme retenu pour la marque (campagne/rythme.ts) : au plus round(n) posts par semaine. */
    plafondParSemaine?: number | null;
    /** Sujets (index du plan) déjà portés par un post resté en place : ils gardent leur part de la semaine, sans être recréés. */
    portees?: { has(index: number): boolean };
  },
): Promise<{ crees: number; tachesProduction: number; ids: number[]; idsParIndex: (number | null)[] }> {
  const borneStr = bornerA ? campaignDateToStr(bornerA) : null;
  const startDate = debut;
  const finFenetre = fin ?? campaignAddDays(startDate, 365);
  const { prefs, isWorkDay } = await joursTravailles(deps, userId, campaignDateToStr(startDate), campaignDateToStr(finFenetre));

  const contentPlan = (campaign.contentPlan || []) as Array<{
    phase: number; week: string; platform: string; format: string;
    angle: string; pillar: string; goal: string; copyDirections: string;
    /** Index, dans ce plan, de la source dont la pièce est une déclinaison (placée avant elle). */
    declineDe?: number;
    /** Atelier v2 : le post d'un essai (« Tes envies »), hors campagne. */
    essaiId?: number;
    /** Cerveau (spec 2026-12-08) : raison (avec la suite prévue), langue et forme, recopiées sur le post. */
    raison?: string; suite?: string; langue?: string; forme?: string;
  }>;
  // Id créé de chaque pièce, par index du plan (déclinaisons → sourceId).
  const idParIndex = new Map<number, number>();
  const indexDe = new Map<object, number>();
  contentPlan.forEach((p, i) => indexDe.set(p, i));

  // Regroupe les pièces par numéro de semaine
  const contentByWeek = new Map<number, typeof contentPlan>();
  for (const piece of contentPlan) {
    let weekNum = 1;
    const wMatch = piece.week.match(/[Ww]eek\s*(\d+)/);
    const mMatch = piece.week.match(/[Mm]onth\s*(\d+)/);
    if (wMatch) weekNum = parseInt(wMatch[1]);
    else if (mMatch) weekNum = (parseInt(mMatch[1]) - 1) * 4 + 1;
    if (!contentByWeek.has(weekNum)) contentByWeek.set(weekNum, []);
    contentByWeek.get(weekNum)!.push(piece);
  }

  let crees = 0;
  const postsCrees: PostPlacable[] = [];
  // Heure de chaque post : les meilleures heures du réseau ce jour-là (grille du lot 7 : celle de
  // la marque si elle a assez de posts mesurés, sinon la générique), DANS les heures de travail
  // (prefs, défaut 9 h – 18 h), espacées de 2 h ; le k-ième post du jour prend la k-ième heure.
  // Jusqu'au lot 7 : 9 h, 11 h, 14 h, 16 h quel que soit le réseau.
  const debutTravail = Math.ceil(hhmmToMin(prefs?.workDayStart || '09:00') / 60);
  const finTravail = Math.floor(hhmmToMin(prefs?.workDayEnd || '18:00') / 60);
  const matrices = new Map<string, Promise<Matrice>>();
  const matriceDe = (platform: string): Promise<Matrice> => {
    const reseau = (platform || '').trim().toLowerCase();
    let m = matrices.get(reseau);
    if (!m) {
      const generique = matriceGenerique(reseau);
      m = deps.getMesuresPublication
        ? deps.getMesuresPublication(userId, campaign.projectId ?? null, reseau, new Date(Date.now() - 548 * 86400000))
          .then((mesures) => meilleuresHeures(reseau, mesures).matrice)
          .catch(() => generique)
        : Promise.resolve(generique);
      matrices.set(reseau, m);
    }
    return m;
  };
  // Rythme de la marque (posts par semaine, peut être fractionnaire) : la semaine w reçoit
  // ceil(w·n) − ceil((w−1)·n) posts. Le total suit exactement le rythme (0,5 → 1 post toutes les
  // deux semaines, dès la première ; 2,5 → 3, 2, 3, 2…). Plafond par campagne.
  const rythme = plafondParSemaine != null && plafondParSemaine > 0 ? plafondParSemaine : null;
  // Rythme à zéro : la marque publie déjà hors de Naya ; aucun post de campagne n'est ajouté.
  if (plafondParSemaine === 0) return { crees: 0, tachesProduction: 0, ids: [], idsParIndex: contentPlan.map(() => null) };
  const quota = (w: number) => Math.ceil(w * rythme! - 1e-9) - Math.ceil((w - 1) * rythme! - 1e-9);
  for (const [weekNum, planSemaine] of Array.from(contentByWeek.entries())) {
    const plafond = rythme != null ? quota(Math.max(1, weekNum)) : null;
    const dejaLa = (p: (typeof planSemaine)[number]) => portees?.has(indexDe.get(p)!) === true;
    // Au-delà du rythme de la marque : on garde des pièces prises dans tout le plan de la semaine,
    // celles qui ont déjà leur post comptant d'abord.
    const aPrendre = planSemaine.filter((p) => !dejaLa(p));
    const places = plafond == null ? aPrendre.length : Math.min(aPrendre.length, Math.max(0, plafond - (planSemaine.length - aPrendre.length)));
    const prises = new Set(Array.from({ length: places }, (_, j) => aPrendre[Math.floor((j * aPrendre.length) / places)]));
    const pieces = plafond === 0 ? [] : planSemaine.filter((p) => dejaLa(p) || prises.has(p));
    const weekStart = campaignAddDays(startDate, (weekNum - 1) * 7);
    const workDaysInWeek: string[] = [];
    for (let d = 0; d < 7; d++) {
      const dateStr = campaignDateToStr(campaignAddDays(weekStart, d));
      if (isWorkDay(dateStr) && (apartirDe == null || dateStr >= apartirDe)) workDaysInWeek.push(dateStr);
    }
    // Semaine entièrement passée : ses pièces ne sont pas créées (pas de repli au mercredi).
    if (workDaysInWeek.length === 0 && apartirDe != null) continue;
    if (workDaysInWeek.length === 0) {
      // Repli : le mercredi de la semaine
      workDaysInWeek.push(campaignDateToStr(campaignAddDays(weekStart, 2)));
    }

    const dayUsageCounts = new Map<string, number>();
    for (let i = 0; i < pieces.length; i++) {
      const piece = pieces[i];
      // Sous plafond, les posts gardés s'étalent sur la semaine (« pour ne pas noyer le flux »).
      const dayStr = plafond != null
        ? workDaysInWeek[Math.floor((i * workDaysInWeek.length) / pieces.length)]
        : workDaysInWeek[i % workDaysInWeek.length];
      if (borneStr !== null && dayStr > borneStr) continue;
      const usageCount = dayUsageCounts.get(dayStr) || 0;
      dayUsageCounts.set(dayStr, usageCount + 1);
      if (dejaLa(piece)) continue;
      const jourIso = (new Date(dayStr + 'T12:00:00Z').getUTCDay() + 6) % 7;
      const heures = heuresDuJour(await matriceDe(piece.platform), jourIso, { debut: debutTravail, fin: finTravail });
      const hour = heures[usageCount % heures.length];

      // Heure murale de Paris (la grille l'est), quel que soit le fuseau du serveur (UTC en prod).
      const pieceDate = parisWallClockToInstant(dayStr, minToHHMM(hour * 60));

      const ligne = {
        userId,
        projectId: campaign.projectId ?? undefined,
        // Un post d'essai n'appartient à aucune campagne (atelier v2).
        campaignId: piece.essaiId != null ? null : campaign.id,
        ...(piece.essaiId != null ? { essaiId: piece.essaiId } : {}),
        title: piece.angle,
        body: piece.copyDirections,
        platform: piece.platform,
        contentType: mapFormatToContentType(piece.format),
        postFormat: mapFormatToPostFormat(piece.format),
        pillar: piece.pillar,
        goal: piece.goal,
        status: 'draft',
        contentStatus: 'idea',
        scheduledFor: pieceDate,
        // JAMAIS de publication automatique pour un post de campagne : son texte est
        // une consigne de rédaction, pas un post. Le 6 oct. 2026, 19 posts ainsi créés
        // étaient prêts à partir seuls sur Instagram et LinkedIn (défaut de la colonne).
        autoPost: false,
        ...(piece.declineDe != null && idParIndex.has(piece.declineDe) ? { sourceId: idParIndex.get(piece.declineDe)! } : {}),
        ...(raisonDuPost(piece) ? { raison: raisonDuPost(piece) } : {}),
        ...(piece.langue ? { langue: piece.langue } : {}),
        ...(piece.forme ? { forme: piece.forme } : {}),
      };
      const cree = await requis(deps, 'createContent')(ligne);
      postsCrees.push({ ...ligne, ...(cree || {}) });
      if (typeof cree?.id === 'number') idParIndex.set(indexDe.get(piece)!, cree.id);
      crees++;
    }
  }

  const { creees: tachesProduction } = await placerTachesProductionPosts(deps, {
    userId, posts: postsCrees, aujourdhui, controleCreneaux,
  });
  const idsParIndex = contentPlan.map((_, i) => idParIndex.get(i) ?? null);
  const ids = idsParIndex.filter((x): x is number => x != null);
  return { crees, tachesProduction, ids, idsParIndex };
}
