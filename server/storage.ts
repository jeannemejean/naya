import {
  users,
  brandDna,
  tasks,
  content,
  leads,
  outreachMessages,
  metrics,
  strategyReports,
  savedArticles,
  socialAccounts,
  messagesCommunaute,
  reglagesCommunaute,
  mediaLibrary,
  livrables,
  reelsEdito,
  evenementsAgendaFaits,
  projects,
  projectGoals,
  projectStrategyProfiles,
  userPreferences,
  taskScheduleEvents,
  quickCaptureEntries,
  userPersonas,
  targetPersonas,
  personaStrategyMapping,
  personaAnalysisResults,
  userOperatingProfiles,
  behavioralSignals,
  taskWorkspaceEntries,
  taskFeedback,
  taskDependencies,
  dailyRhythmFeedback,
  type DailyRhythmFeedback,
  clients,
  milestoneTriggers,
  projectMilestones,
  milestoneConditions,
  taskLists,
  taskListItems,
  companionConversations,
  companionPendingMessages,
  campaigns,
  prospectionCampaigns,
  type ProspectionCampaign,
  type InsertProspectionCampaign,
  dayAvailability, weekends,
  type DayAvailability,
  type InsertDayAvailability,
  type User,
  type UpsertUser,
  type BrandDna,
  type InsertBrandDna,
  type Task,
  reprisesTaches,
  type RepriseTache,
  type InsertRepriseTache,
  type InsertTask,
  type Content,
  type InsertContent,
  type Lead,
  type InsertLead,
  type OutreachMessage,
  type InsertOutreachMessage,
  type Metrics,
  type InsertMetrics,
  type StrategyReport,
  type InsertStrategyReport,
  type SavedArticle,
  type InsertSavedArticle,
  type SocialAccount,
  type InsertSocialAccount,
  type SafeSocialAccount,
  type MediaLibrary,
  type InsertMediaLibrary,
  type Project,
  type InsertProject,
  type ProjectGoal,
  type InsertProjectGoal,
  type ProjectStrategyProfile,
  type InsertProjectStrategyProfile,
  type UserPreferences,
  type InsertUserPreferences,
  type TaskScheduleEvent,
  type InsertTaskScheduleEvent,
  type QuickCaptureEntry,
  type InsertQuickCaptureEntry,
  type UserPersona,
  type InsertUserPersona,
  type TargetPersona,
  type InsertTargetPersona,
  type PersonaAnalysisResult,
  type InsertPersonaAnalysisResult,
  type UserOperatingProfile,
  type InsertUserOperatingProfile,
  type BehavioralSignal,
  type InsertBehavioralSignal,
  type TaskWorkspaceEntry,
  type InsertTaskWorkspaceEntry,
  type TaskFeedback,
  type InsertTaskFeedback,
  type TaskDependency,
  type InsertTaskDependency,
  type Client,
  type InsertClient,
  type MilestoneTrigger,
  type InsertMilestoneTrigger,
  type ProjectMilestone,
  type InsertProjectMilestone,
  type MilestoneCondition,
  type InsertMilestoneCondition,
  type TaskList,
  type TaskListItem,
  type CompanionConversation,
  type Campaign,
  type InsertCampaign,
  businessMemory,
  type BusinessMemory,
  type InsertBusinessMemory,
  memoryEntries,
  googleCalendarTokens,
  type GoogleCalendarToken,
  type InsertGoogleCalendarToken,
  subscriptions,
  type Subscription,
  type InsertSubscription,
  accessCodes,
  type AccessCode,
  accessCodeRedemptions,
  processedStripeEvents,
  prospectionUsage,
  type InsertProspectionUsage,
  campaignSequenceSteps,
  type CampaignSequenceStep,
  type InsertCampaignSequenceStep,
  leadSequenceState,
  prospectionSalves,
  type ProspectionSalve,
  type LeadSequenceState,
  type OutreachStepSend,
  type InsertLeadSequenceState,
  leadStepMessages,
  projectProofs,
  routines,
  routineRuns,
  veilleItems,
  veilleReleves,
  veilleConstats,
  fondations,
  mesuresMensuelles,
  connexionsProjet,
  rapportsClient,
  prospectionMessageFeedback,
  prospectionLearnedRules,
  type LeadStepMessage,
  type InsertLeadStepMessage,
  type ProjectProof,
  type Routine,
  type InsertRoutine,
  type RoutineRun,
  type InsertRoutineRun,
  type VeilleItem,
  type InsertVeilleItem,
  type VeilleReleve,
  type InsertVeilleReleve,
  type VeilleConstat,
  type InsertVeilleConstat,
  type Fondations,
  type InsertFondations,
  type MesureMensuelle,
  type ConnexionProjet,
  type RapportClient,
  type InsertMesureMensuelle,
  type InsertProjectProof,
  type ProspectionMessageFeedback,
  type InsertProspectionMessageFeedback,
  type ProspectionLearnedRule,
  type InsertProspectionLearnedRule,
  outreachStepSends,
  linkedinSendAttempts,
  prospectsBloques,
  envoisPlafond,
  aiInvocations,
  type AiInvocation,
  type InsertAiInvocation,
  recurringRituals,
  type RecurringRitual,
  type InsertRecurringRitual,
  contentReception,
  type ContentReception,
  type InsertContentReception,
  competitors,
  brandConversions,
  type BrandConversion,
  conversionAttributions,
  type ConversionAttribution,
  taskPrompts,
  type TaskPrompt,
  inboxConversations,
  inboxMessages,
  type InboxConversation,
  type EtatAvantReponse,
  type InsertInboxConversation,
  type InsertInboxMessage,
  type InboxMessage,
} from "@shared/schema";
import { db, type DbExecutor } from "./db";
import { requeteEtatsProspects, requeteListeProspects } from "./lectures-prospects";
import { memesChiffres } from "./services/mesure/calculs";
import { eq, and, or, desc, gt, gte, lt, lte, isNull, isNotNull, inArray, notInArray, ne, sql, type SQL } from "drizzle-orm";
import { sqlBloqueParValidation, sqlValideDansLaGrace } from "./services/validation/garde-publication";
import { sqlStoryDuJour } from "./services/publication/story-du-jour";
import { encryptToken, encryptNullable, decryptToken } from "./services/token-crypto";
import { gardeSonHeurePassee, plusLonguePlage, repackEnCascade, type GesteRetassage } from "./services/schedule-repack";
import { aRamener, contrainteDe, comparerRang, echeanceFixe, jourDeRamenee } from "./services/orchestre/contrainte";
import { TYPE_ATELIER, TYPE_VALIDATION, echeanceAtelier } from "@shared/atelier";
import { estTachePerso, SOURCE_VIE_PERSO } from "@shared/vie-perso";
import { jourHorsVacances, joursVacancesDe } from "@shared/vacances";
import { dansLaFenetre, demiJourneesDe, horairesDe, journeeDe, type DemiJournee } from "@shared/journee";
import { jourDuPost, echeanceTache, estTachePublier, joursEtapesEnOrdre, majEtape, postAProduire, rangEtape } from "./services/campagne/production";
import { clesRetirees } from "./services/fondations/sections";
import { agregerAvancement } from "./services/fil/avancement";
import { chevauchements, heurePublicationLibre, peutDeplacerPublication } from "./services/publication-libre";
import { respecterPrecedences } from "./services/precedence";
import { champsJourFait, cochee, decochee, memoireDeCoche } from "./services/taches/jour-fait";
import { stabiliserPlanning, calendrierDepuisPreferences, deplacementsAdmissibles } from "./services/stabiliser-planning";
import { BUFFER_MIN_CEILING } from "./services/rhythm-buffer";
import { blockedRangesByDate } from "./services/task-schedule-fields";
import { deriveSignals, planAcceptance, statutsNonEcrasables, type LeadSignals } from "./services/sequence-signals";
import { aggregateStepAnalytics } from "./services/campaign-step-analytics";
import type { StepSendKey } from "./services/prospection-idempotence";
import type { LeadSequenceGuard } from "./services/sequence-distinct";
import { creditSumFromAggregate } from "./services/attribution/credit-sum";
import { publicIdFromUrl } from "./services/linkedin";
import { clesPersonne, memePersonne, type ClesPersonne } from "./services/reponses/rattachement";
import { extraitDe } from "@shared/citation";
import { estLeadTest, TAG_LEAD_TEST } from "./services/prospection-mode-test";
import { sansDeconnexion } from "./services/connexions/unipile";
import type { PlanEntrant } from "./services/reponses/ingestion";
import type { TracesSequence } from "./services/reponses/message-manuel";
import { RESERVATION_RELANCE_MS, type DecisionRelance, type SuiteReponse } from "./services/reponses/relance-etat";
import { ETAPE_EN_ATTENTE_DE_VALIDATION, ETAPE_PREMIER_CONTACT } from "./services/prospection-validation";
import { memeEntreprise } from "./services/prospection-entreprises";
import { assembleConversionsWithCredits } from "./services/attribution/credits-view";
import { parisDayBoundsUTC, localWallClock, wallClockToInstant } from "./utils/timezone";
import { contenuBrut, contenuSupprimable, statutALaCorbeille } from "./services/campagne/gardes-sql";
import {
  supprimerLeadDansTransaction, conditionBlocage, estContrainteLead, purgerSuppressionsExpirees,
  bloquerDesinscritsAvantSuppression, desinscrireProspect, type RaisonRefus, type IssueDesinscription,
} from "./services/prospection-suppression";
import { archiverTachesDuProspect } from "./services/suites/taches";
import { sqlParMetricool } from "./services/metricool/envoi/interrupteur";

/**
 * « Aujourd'hui » (YYYY-MM-DD) et « maintenant » (minutes depuis minuit) en heure de Paris —
 * pour ne JAMAIS replanifier une tâche du jour courant dans le passé.
 */
function maintenantParis(): { aujourdhui: string; maintenantMin: number } {
  const aujourdhui = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());
  const [h, m] = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit', hour12: false,
  }).format(new Date()).split(':').map(Number);
  return { aujourdhui, maintenantMin: h * 60 + (m || 0) };
}

/**
 * Un crédit d'attribution ENRICHI du titre du contenu crédité, résolu côté serveur.
 * `contentTitle: null` = contenu réellement introuvable (supprimé depuis) — jamais
 * « pas chargé ». Voir services/attribution/credits-view.ts.
 */
export type CreditedAttribution = ConversionAttribution & { contentTitle: string | null };
export type BrandConversionWithCredits = BrandConversion & { attributions: CreditedAttribution[] };
/** Ligne de la boîte « Réponses » (extrait = début du dernier message). */
export type ConversationInboxListe = {
  id: number; leadId: number; leadName: string; company: string | null; channel: string; statut: string;
  nonLu: boolean; extrait: string | null; lastMessageAt: Date | null; projectId: number | null;
  /** Campagne du prospect (null : prospect hors campagne). Ajout rétrocompatible. */
  campaignId: number | null; campaignName: string | null;
};
/** Un contenu vu par les fondations : son étiquette (motivation, format) et son état. */
export type ContenuEtiquete = {
  id: number; title: string; status: string; publishedAt: Date | null;
  angle: string | null; formatCreatif: string | null; etiquetage: string | null; createdAt: Date | null;
};

export interface IStorage {
  // User operations
  getUser(id: string): Promise<User | undefined>;
  getUserByEmail(email: string): Promise<User | undefined>;
  upsertUser(user: UpsertUser): Promise<User>;
  getActiveUserIds(): Promise<string[]>;
  
  // Brand DNA operations
  getBrandDna(userId: string): Promise<BrandDna | undefined>;
  getBrandDnaForProject(userId: string, projectId: number): Promise<BrandDna | undefined>;
  upsertBrandDna(brandDnaData: InsertBrandDna): Promise<BrandDna>;
  upsertBrandDnaForProject(userId: string, projectId: number, brandDnaData: Partial<InsertBrandDna>): Promise<BrandDna>;
  /** Retire la marque propre d'un projet (jamais la générale) : il retombe sur la générale. */
  deleteBrandDnaForProject(userId: string, projectId: number): Promise<boolean>;
  upsertProjectBrandDnaClean(userId: string, projectId: number, brandDnaData: Partial<InsertBrandDna>): Promise<BrandDna>;
  
  // Project operations
  getProjects(userId: string, limit?: number, offset?: number): Promise<Project[]>;
  getProject(id: number, userId: string): Promise<Project | undefined>;
  createProject(data: InsertProject): Promise<Project>;
  updateProject(id: number, userId: string, data: Partial<Project>): Promise<Project | null>;
  deleteProject(id: number, userId: string): Promise<boolean>;
  getPrimaryProject(userId: string): Promise<Project | undefined>;
  setPrimaryProject(id: number, userId: string): Promise<Project | null>;

  // Project goal operations
  getProjectGoal(id: number): Promise<ProjectGoal | null>;
  getProjectGoals(projectId: number): Promise<ProjectGoal[]>;
  getActiveGoalsForProject(projectId: number): Promise<ProjectGoal[]>;
  createProjectGoal(data: InsertProjectGoal): Promise<ProjectGoal>;
  updateProjectGoal(id: number, data: Partial<ProjectGoal>): Promise<ProjectGoal | null>;
  deleteProjectGoal(id: number): Promise<boolean>;
  getGoalProgress(goalId: number): Promise<{ completed: number; total: number }>;

  // Project strategy profile operations
  getProjectStrategyProfile(projectId: number): Promise<ProjectStrategyProfile | undefined>;
  upsertProjectStrategyProfile(data: InsertProjectStrategyProfile): Promise<ProjectStrategyProfile>;
  updateProjectStrategyProfileFields(projectId: number, patch: Partial<InsertProjectStrategyProfile>): Promise<ProjectStrategyProfile>;

  // User preferences operations
  getUserPreferences(userId: string): Promise<UserPreferences | undefined>;
  upsertUserPreferences(userId: string, data: Partial<InsertUserPreferences>): Promise<UserPreferences>;
  setBufferMin(userId: string, bufferMin: number, adjustedAt: Date): Promise<void>;

  // Day availability operations
  getDayAvailability(userId: string, date: string): Promise<DayAvailability | undefined>;
  getDayAvailabilityRange(userId: string, startDate: string, endDate: string): Promise<DayAvailability[]>;
  upsertDayAvailability(userId: string, date: string, data: Partial<InsertDayAvailability>): Promise<DayAvailability>;

  // Task schedule event operations
  createScheduleEvent(data: InsertTaskScheduleEvent): Promise<TaskScheduleEvent>;
  getScheduleEvents(taskId: number): Promise<TaskScheduleEvent[]>;

  // Quick capture operations
  createCaptureEntry(data: InsertQuickCaptureEntry): Promise<QuickCaptureEntry>;
  getCaptureEntries(userId: string, processed?: boolean): Promise<QuickCaptureEntry[]>;
  updateCaptureEntry(id: number, userId: string, data: Partial<QuickCaptureEntry>): Promise<QuickCaptureEntry | null>;
  getCaptureEntry(id: number, userId: string): Promise<QuickCaptureEntry | undefined>;
  deleteCaptureEntry(id: number, userId: string): Promise<boolean>;

  // User Operating Profile operations
  getUserOperatingProfile(userId: string): Promise<UserOperatingProfile | undefined>;
  upsertUserOperatingProfile(userId: string, data: Partial<InsertUserOperatingProfile>): Promise<UserOperatingProfile>;
  deleteBrandDna(userId: string): Promise<boolean>;
  resetUserOnboardingState(userId: string): Promise<void>;
  deleteUser(userId: string): Promise<boolean>;

  // Behavioral Signal operations
  createBehavioralSignal(data: InsertBehavioralSignal): Promise<BehavioralSignal>;
  getBehavioralSignals(userId: string, limit?: number): Promise<BehavioralSignal[]>;

  // Task Workspace Entry operations
  getWorkspaceEntries(taskId: number): Promise<TaskWorkspaceEntry[]>;
  createWorkspaceEntry(data: InsertTaskWorkspaceEntry): Promise<TaskWorkspaceEntry>;
  updateWorkspaceEntry(id: number, updates: { content?: string; title?: string }): Promise<TaskWorkspaceEntry>;
  getWorkspaceEntry(id: number, userId: string): Promise<TaskWorkspaceEntry | undefined>;
  deleteWorkspaceEntry(id: number, userId: string): Promise<boolean>;
  getRecentWorkspaceEntries(userId: string, projectId?: number, limit?: number): Promise<TaskWorkspaceEntry[]>;

  // Task Feedback operations
  createTaskFeedback(data: InsertTaskFeedback): Promise<TaskFeedback>;
  getRecentTaskFeedback(userId: string, projectId?: number, limit?: number): Promise<TaskFeedback[]>;
  updateTaskFeedback(id: number, userId: string, data: Partial<InsertTaskFeedback>): Promise<TaskFeedback | undefined>;

  // Daily Rhythm Feedback operations
  recordDailyRhythmFeedback(entry: {
    userId: string; feedbackDate: string; signal: string;
    taskCount: number; plannedMinutes: number; bufferMin: number;
  }): Promise<void>;
  getRecentRhythmFeedback(userId: string, days: number): Promise<DailyRhythmFeedback[]>;
  deleteTask(taskId: number): Promise<void>;
  archiveIncompleteFutureTasks(userId: string, fromDate: string): Promise<number>;

  // Task Prompts — trace des notifications de fin de tâche (voir shared/schema.ts pour le
  // pourquoi : distinguer « restée sans réponse » de « pas fait »).
  /**
   * Crée les alarmes d'UN jour pour un utilisateur, en REMPLAÇANT celles déjà posées pour
   * ce jour QUI NE SONT PAS ENCORE ÉCHUES — supprime puis insère dans la MÊME transaction,
   * même discipline que `replaceConversionAttributions`. `now` est fourni par l'appelant
   * (pas d'horloge implicite ici — même discipline que `unansweredStreak(prompts, now)`).
   *
   * Double garde, jamais effacée par une reprogrammation :
   *  1. une alarme déjà répondue (`answeredAt` non nul) — l'effacer perdrait la trace même
   *     que cette table existe pour garder ;
   *  2. une alarme ÉCHUE mais SANS réponse (`scheduledFor <= now`, `answeredAt` nul) — c'est
   *     précisément une notification IGNORÉE, le signal que la soupape (`throttle.ts`) doit
   *     voir. La replanification tourne plusieurs fois par jour (repack anti-chevauchement,
   *     report de fin de journée, drag-and-drop, replanification 15 min) : sans cette garde,
   *     chaque appel rincerait l'historique des ignorées du jour et `unansweredStreak` ne
   *     compterait jamais 3 absences consécutives — en silence, exactement le risque que la
   *     soupape existe pour éviter.
   *
   * Seules les alarmes FUTURES (`scheduledFor > now`) sont donc remplacées. La contrainte
   * UNIQUE `(task_id, scheduled_for)` reste le filet de sécurité si un appel se rejoue :
   * `onConflictDoNothing` évite qu'une course double une ligne.
   */
  replaceTaskPromptsForDay(
    userId: string,
    day: string, // YYYY-MM-DD
    prompts: Array<{ taskId: number; scheduledFor: Date }>,
    now: Date,
  ): Promise<TaskPrompt[]>;
  /**
   * Enregistre la réponse à une alarme. `answeredAt` est fourni par l'appelant (pas
   * d'horloge implicite ici). Filtré par propriétaire : une alarme d'un autre utilisateur
   * ne renvoie rien.
   */
  answerTaskPrompt(id: number, userId: string, answer: "done" | "not_done", answeredAt: Date): Promise<TaskPrompt | undefined>;
  /**
   * Les `limit` dernières alarmes d'un utilisateur, triées de la plus récente à la plus
   * ancienne — exactement ce que consomme `unansweredStreak` (voir
   * `services/result-capture/throttle.ts`). Aucun filtre sur l'échéance ici : c'est
   * `unansweredStreak` qui exclut elle-même les alarmes dont `scheduledFor` n'est pas
   * encore passé, pour ne jamais dépendre de la discipline de l'appelant.
   */
  getRecentTaskPrompts(userId: string, limit: number): Promise<TaskPrompt[]>;

  // Task Dependency operations
  getTaskDependencies(taskId: number): Promise<TaskDependency[]>;
  createTaskDependency(data: InsertTaskDependency): Promise<TaskDependency>;
  deleteTaskDependency(id: number, userId: string): Promise<boolean>;
  getTaskDependenciesForUser(userId: string, projectId?: number): Promise<TaskDependency[]>;

  // Task range query (for planning views)
  getTasksInRange(userId: string, startDate: string, endDate: string, projectId?: number): Promise<Task[]>;
  getArchivedTasks(userId: string, projectId?: number): Promise<Task[]>;

  // Scheduling signals (for replan)
  getRecentScheduleEvents(userId: string, limit?: number): Promise<TaskScheduleEvent[]>;

  // Persona operations
  getUserPersonaArchetypes(): Promise<UserPersona[]>;
  upsertUserPersona(data: InsertUserPersona): Promise<UserPersona>;
  getTargetPersonas(userId: string, projectId?: number): Promise<TargetPersona[]>;
  createTargetPersona(data: InsertTargetPersona): Promise<TargetPersona>;
  deleteTargetPersona(id: number, userId: string): Promise<boolean>;
  getTargetPersona(id: number, userId: string): Promise<TargetPersona | undefined>;
  updateTargetPersona(id: number, userId: string, data: Partial<InsertTargetPersona>): Promise<TargetPersona | undefined>;
  savePersonaAnalysisResult(data: InsertPersonaAnalysisResult): Promise<PersonaAnalysisResult>;
  getLatestPersonaAnalysis(userId: string, personaType: string): Promise<PersonaAnalysisResult | undefined>;

  // Task operations
  getTask(taskId: number): Promise<Task | undefined>;
  getTasks(userId: string, dueDate?: Date, projectId?: number, campaignId?: number): Promise<Task[]>;
  checkSlotAvailability(userId: string, date: string, startTime: string, durationMinutes: number, excludeTaskId?: number, fixesSeulement?: boolean): Promise<{ available: boolean; nextAvailableTime?: string }>;
  findFirstFreeSlot(userId: string, fromDate: string, durationMinutes: number): Promise<{ date: string; time: string }>;
  createTask(task: InsertTask): Promise<Task>;
  updateTask(id: number, updates: Partial<Task>): Promise<Task>;
  completeTask(id: number): Promise<Task>;
  toggleTaskCompletion(id: number): Promise<Task>;
  getTomorrowPreviewData(userId: string, projectId?: number): Promise<{ carryover: Task[]; scheduledTomorrow: Task[]; approachingDeadlines: any[] }>;
  
  // Content operations
  /** `projectId` : une marque, ou les marques d'un groupe (liste ; vide → aucun post). */
  getContent(userId: string, limit?: number, projectId?: number | number[], campaignId?: number): Promise<Content[]>;
  getContentById(id: number, userId: string): Promise<Content | undefined>;
  createContent(content: InsertContent): Promise<Content>;
  /** Contenu deja issu de cette tache, s'il existe. Evite de creer un doublon a chaque enregistrement. */
  getContentBySourceTask(userId: string, taskId: number): Promise<Content | undefined>;
  updateContent(id: number, updates: Partial<Content>): Promise<Content>;
  deleteContent(id: number): Promise<void>;
  /** Le post, même s'il est dans la corbeille (restaurer, supprimer définitivement, historique). */
  getContentByIdMemeSupprime(id: number, userId: string): Promise<Content | undefined>;
  /** Ces posts vivants de l'utilisatrice (hors corbeille). */
  getContentsByIds(userId: string, ids: number[]): Promise<Content[]>;
  /** Met le post à la corbeille (jamais un post en train de partir). Rend false sinon. */
  mettreALaCorbeille(id: number, userId: string): Promise<boolean>;
  /** Sort le post de la corbeille (déprogrammé), avec les tâches archivées en même temps que lui. */
  restaurerContenu(id: number, userId: string): Promise<boolean>;
  /** Posts mis à la corbeille depuis `depuis`, les plus récents d'abord. */
  getCorbeille(userId: string, depuis: Date): Promise<Content[]>;
  getTasksForContents(userId: string, contentIds: number[]): Promise<Task[]>;
  /** Posts dont la publication tombe dans [debut, fin[ (atelier de contenu). */
  getPostsEntre(userId: string, debut: Date, fin: Date): Promise<Content[]>;
  /** Posts ni datés ni publiés, hors corbeille, du plus récent au plus ancien. */
  getPostsSansDate(userId: string, limite: number): Promise<Content[]>;
  /**
   * Meilleures heures (lot 7) : les posts publiés de la marque (projet, ou null = marque des
   * Réglages) sur ce réseau depuis `depuis`, avec leur DERNIÈRE mesure de réception.
   */
  getMesuresPublication(userId: string, projectId: number | null, reseau: string, depuis: Date): Promise<Array<{ contentId: number; publieLe: Date; saves: number | null; shares: number | null; comments: number | null; reach: number | null }>>;
  /** Tâches d'atelier non archivées de la semaine qui commence ce lundi (YYYY-MM-DD). */
  getTachesAtelier(userId: string, semaine: string): Promise<Task[]>;
  /** Journal de la reprise des tâches non faites. */
  ajouterReprises(lignes: InsertRepriseTache[]): Promise<void>;
  /** Ce que la reprise a fait depuis `depuis` et que l'utilisatrice n'a pas encore vu. */
  getReprisesNonVues(userId: string, depuis: Date): Promise<RepriseTache[]>;
  getReprise(id: number, userId: string): Promise<RepriseTache | undefined>;
  marquerReprisesVues(userId: string): Promise<void>;
  marquerRepriseAnnulee(id: number, userId: string): Promise<void>;
  deleteAllCampaignContent(campaignId: number): Promise<number>;
  deleteCampaignContentItems(campaignId: number, ids: number[], userId?: string): Promise<number>;
  getContentByStatus(userId: string, status: string, projectId?: number | number[]): Promise<Content[]>;
  getDueScheduledContent(now: Date): Promise<Content[]>;
  claimContentForPosting(id: number, opts?: { malgreValidation?: boolean }): Promise<boolean>;

  // Réception (Fil 3) — mesure de la réception d'un contenu, triangulée contre son intention.
  /**
   * Upsert idempotent : rejouer la même mesure écrase, ne double pas.
   *
   * Renvoie `inserted` : `true` si la mesure est NEUVE, `false` si elle a écrasé une mesure
   * déjà présente pour la même clé `(content_id, platform, measured_at)`. L'appelant en a
   * besoin — les effets de bord ADDITIFS qui accompagnent une mesure (l'écriture mémoire du
   * fil « reception ») ne sont pas idempotents tout seuls : sans cette information ils se
   * rejouent à chaque import et empilent des doublons.
   */
  upsertContentReception(row: InsertContentReception): Promise<{ inserted: boolean }>;
  /** Filtré par propriétaire : un contenu d'un autre utilisateur ne renvoie rien. */
  getContentReception(contentId: number, userId: string): Promise<ContentReception[]>;

  // Attribution multi-touch (Fil 3, LOT 3B) — voir server/services/attribution/attribute.ts
  // pour la doctrine (jamais de last-touch, fenêtre figée sur la conversion).
  /**
   * `attributionWindowDays` est ici un champ REQUIS (contrairement à la colonne, nullable en
   * base) : cette méthode est le seul point d'écriture, et une conversion sans fenêtre figée
   * ne doit jamais pouvoir être créée.
   */
  createBrandConversion(conversion: {
    projectId: number;
    convertedAt: Date;
    attributionWindowDays: number;
    conversionType?: string | null;
    value?: number | null;
  }): Promise<BrandConversion>;
  getBrandConversion(id: number): Promise<BrandConversion | undefined>;
  /** Une conversion par ligne, avec ses lignes de crédit déjà jointes (peut être `[]`). */
  /**
   * Les conversions d'une marque avec leurs crédits, chacun portant le TITRE du contenu
   * crédité — résolu ICI plutôt qu'à l'écran, qui lisait `/api/content` (plafonné aux 50
   * contenus les plus récents) et annonçait « Contenu supprimé depuis » sur des contenus
   * vivants. `contentTitle: null` = contenu réellement introuvable.
   */
  getBrandConversionsWithCredits(projectId: number): Promise<BrandConversionWithCredits[]>;
  /**
   * Les lignes d'attribution d'UNE conversion, telles qu'elles sont AUJOURD'HUI. Sert à
   * connaître les contenus crédités AVANT une ré-attribution : ceux qui perdent leur crédit
   * ont, eux aussi, un score de réception à rafraîchir.
   */
  getConversionAttributions(conversionId: number): Promise<ConversionAttribution[]>;
  /** Tout le contenu de la marque, filtrage fenêtre/publication laissé aux fonctions pures. */
  getContentCandidatesForProject(
    projectId: number,
  ): Promise<Array<{ id: number; projectId: number; publishedAt: Date | null }>>;
  /**
   * REMPLACE les lignes d'attribution d'une conversion : supprime puis insère dans la MÊME
   * transaction. C'est ce qui rend `attributeConversion` idempotent — un rejeu ne double
   * jamais les lignes, et un échec ne peut pas laisser un mélange de deux générations.
   */
  replaceConversionAttributions(
    conversionId: number,
    lines: Array<{ contentId: number; creditWeight: number }>,
  ): Promise<ConversionAttribution[]>;
  /**
   * Boucle de retour vers 3A (§4.3) : la somme FRACTIONNAIRE des `creditWeight` de toutes
   * les lignes d'attribution d'un contenu — jamais un compte entier de conversions (le
   * §5.3 de la spec interdit « ce post a converti X »).
   *
   * `null` = AUCUNE ligne d'attribution, c'est-à-dire NON MESURÉ : ce contenu n'est jamais
   * passé par une fenêtre de conversion. Ce n'est PAS un zéro mesuré — `attribute()` donne
   * un poids strictement positif à tout contenu d'une fenêtre, donc « était dans des
   * fenêtres, n'a rien capté » n'existe pas. Voir `credit-sum.ts` pour la démonstration et
   * `receivedVsIntentScore` (score.ts) pour ce que les deux canaux coûtent.
   */
  getConversionCreditSumForContent(contentId: number): Promise<number | null>;

  // Prospection Campaign operations
  getProspectionCampaigns(userId: string): Promise<ProspectionCampaign[]>;
  getProspectionCampaign(id: number): Promise<ProspectionCampaign | null>;
  createProspectionCampaign(campaign: InsertProspectionCampaign): Promise<ProspectionCampaign>;
  updateProspectionCampaign(id: number, userId: string, updates: Partial<ProspectionCampaign>): Promise<ProspectionCampaign | null>;
  deleteProspectionCampaign(id: number, userId: string, executor?: DbExecutor): Promise<void>;

  // Séquences de prospection
  getSequenceSteps(campaignId: number): Promise<CampaignSequenceStep[]>;
  replaceSequenceSteps(campaignId: number, userId: string, steps: Array<{ stepOrder: number; channel: string; delayDays: number; subjectTemplate?: string | null; bodyTemplate?: string | null; intention?: string | null; condition?: string; role?: string | null }>): Promise<CampaignSequenceStep[]>;
  saveSequencePlan(campaignId: number, userId: string, plan: { steps: { channel: string; delayDays: number; intention: string; condition: string; role?: string | null }[] }): Promise<void>;
  getLeadSequenceState(leadId: number): Promise<LeadSequenceState | undefined>;
  getStepSendsForLead(leadId: number): Promise<OutreachStepSend[]>;
  getEnvoisEtapes(leadIds: number[], campaignId: number): Promise<{ leadId: number; stepOrder: number }[]>;
  getEnrollmentsByCampaign(campaignId: number): Promise<{ leadId: number; status: string }[]>;
  enrollLead(leadId: number, campaignId: number, userId: string, opts?: { salveId: number; nextRunAt: Date }): Promise<LeadSequenceState | null>;
  creerSalve(userId: string, campaignId: number, parJour: number): Promise<ProspectionSalve>;
  supprimerSalve(id: number, userId: string): Promise<void>;
  /** Les salves d'une campagne, les plus récentes d'abord, avec l'état de leurs prospects. */
  salvesDeCampagne(campaignId: number, userId: string): Promise<{ salve: ProspectionSalve; etats: LeadSequenceState[] }[]>;
  /** Les prospects d'une salve dont une séquence est en cours. */
  sequencesEnCoursDeSalve(id: number, userId: string): Promise<number[]>;
  /** Mode test : état de séquence créé directement « terminé » après l'étape 1 (jamais repris par le worker). */
  terminerSequenceTest(leadId: number, campaignId: number, userId: string, at: Date): Promise<void>;
  /** Mode test : un prospect NON test de l'utilisatrice (archivé compris) porte-t-il cette adresse normalisée ? */
  adresseDeVraiProspect(userId: string, emailNormalise: string): Promise<boolean>;
  /** Mode test : prospects test créés depuis `depuis` (archivés compris). */
  compterLeadsTestDepuis(userId: string, depuis: Date): Promise<number>;
  updateLeadSequenceState(leadId: number, updates: Partial<LeadSequenceState>): Promise<LeadSequenceState | null>;
  /** Remet l'état d'avant la réponse (bouton « Ce n'était pas une vraie réponse ») ; seulement depuis stopped_replied. */
  restaurerEtatSequence(leadId: number, etat: EtatAvantReponse, opts?: { libererBrouillonEtape?: number }): Promise<LeadSequenceState | null>;
  /** R13 : défait `responseReceived/responseDate` posés par l'ingestion pour la réponse de cet instant. */
  annulerReponseOutreach(leadId: number, repondueLe: Date): Promise<number>;
  getDueEnrollments(now: Date, limit?: number): Promise<LeadSequenceState[]>;
  getLeadStepMessage(leadId: number, stepId: number): Promise<LeadStepMessage | undefined>;
  getMessagesEcrits(leadIds: number[]): Promise<LeadStepMessage[]>;
  upsertLeadStepMessage(row: InsertLeadStepMessage): Promise<void>;
  purgeLeadStepMessagesForCampaign(campaignId: number): Promise<void>;
  purgeLeadStepMessagesForUser(userId: string): Promise<void>;
  deleteLeadStepMessage(leadId: number, stepId: number): Promise<void>;
  /** Supprime le cache NON édité d'un prospect (brief modifié → réécriture). */
  purgeUneditedLeadStepMessages(leadId: number): Promise<void>;

  // Bibliothèque de preuves (par projet)
  getProjectProofs(userId: string, projectId: number, status?: string): Promise<ProjectProof[]>;
  getProjectProof(id: number, userId: string): Promise<ProjectProof | undefined>;
  createProjectProof(row: InsertProjectProof): Promise<ProjectProof>;
  updateProjectProof(id: number, userId: string, patch: Partial<InsertProjectProof>): Promise<ProjectProof | null>;
  deleteProjectProof(id: number, userId: string): Promise<boolean>;

  // Apprentissage de rédaction
  addMessageFeedback(row: InsertProspectionMessageFeedback): Promise<ProspectionMessageFeedback>;
  getMessageFeedback(userId: string, projectId: number | null, opts?: { role?: string; limit?: number; sinceId?: number }): Promise<ProspectionMessageFeedback[]>;
  markFeedbackReplied(userId: string, leadId: number): Promise<void>;
  markFeedbackExtracted(userId: string, ids: number[]): Promise<void>;

  // Routines planifiées
  ensureRoutine(row: InsertRoutine): Promise<Routine>;
  getRoutineByCible(userId: string, kind: string, cibleCle: string): Promise<Routine | undefined>;
  updateRoutine(id: number, userId: string, patch: Partial<InsertRoutine>): Promise<Routine | null>;
  getDueRoutines(now: Date, limit: number): Promise<Routine[]>;
  /** Verrou : avance prochainPassage SEULEMENT s'il vaut encore `attendu`. true = ce processus a la main. */
  claimRoutine(id: number, attendu: Date | null, prochain: Date): Promise<boolean>;
  addRoutineRun(row: InsertRoutineRun): Promise<RoutineRun>;
  /** Verrou d'exécution (libre, ou posé il y a plus de 30 min). true = pris par ce processus. */
  prendreRoutine(id: number): Promise<boolean>;
  libererRoutine(id: number): Promise<void>;
  getRoutineRuns(routineId: number, userId: string, limit: number): Promise<RoutineRun[]>;
  // Veille élargie
  getVeilleItems(userId: string, projectId: number): Promise<VeilleItem[]>;
  getVeilleItem(id: number, userId: string): Promise<VeilleItem | undefined>;
  createVeilleItems(rows: InsertVeilleItem[]): Promise<VeilleItem[]>;
  updateVeilleItem(id: number, userId: string, patch: Partial<InsertVeilleItem>): Promise<VeilleItem | null>;
  deleteVeilleItem(id: number, userId: string): Promise<boolean>;
  getRelevesParCles(userId: string, projectId: number, kind: string, cles: string[]): Promise<VeilleReleve[]>;
  getDerniersReleves(userId: string, projectId: number, kind: string): Promise<VeilleReleve[]>;
  addVeilleReleves(rows: InsertVeilleReleve[]): Promise<void>;
  addVeilleConstats(rows: InsertVeilleConstat[]): Promise<VeilleConstat[]>;
  getVeilleConstats(userId: string, projectId: number, opts?: { limite?: number; depuis?: Date; jusqua?: Date; statuts?: string[] }): Promise<VeilleConstat[]>;
  /** Contenus d'un projet publiés dans [debut, fin[ (rapports client). */
  getContenusPubliesEntre(userId: string, projectId: number, debut: Date, fin: Date): Promise<Content[]>;
  updateVeilleConstat(id: number, userId: string, patch: { statut: string }): Promise<VeilleConstat | null>;

  // Fondations et étiquetage des contenus
  getFondations(userId: string, projectId: number): Promise<Fondations | undefined>;
  creerFondationsSiAbsentes(userId: string, projectId: number): Promise<boolean>;
  upsertFondations(userId: string, projectId: number, patch: Partial<InsertFondations>): Promise<Fondations>;
  getContenusAEtiqueter(userId: string, projectId: number, depuis: Date, limite: number): Promise<Array<{ id: number; title: string; body: string }>>;
  etiqueterContenus(userId: string, rows: Array<{ id: number; angle: string; formatCreatif: string | null }>): Promise<number>;
  getContenusEtiquetes(userId: string, projectId: number, depuis: Date): Promise<ContenuEtiquete[]>;
  getScoresReception(contentIds: number[]): Promise<Array<{ contentId: number; score: number }>>;
  etiqueterContenuManuel(id: number, userId: string, e: { angle: string; formatCreatif: string | null }): Promise<Content | null>;

  // Mesure (registre mensuel)
  getMesures(userId: string, projectId: number, limite?: number): Promise<MesureMensuelle[]>;
  upsertMesure(userId: string, projectId: number, mois: string, data: Partial<InsertMesureMensuelle>): Promise<MesureMensuelle>;
  deleteMesure(userId: string, projectId: number, mois: string): Promise<boolean>;
  importerMesures(userId: string, projectId: number, lignes: Array<{ mois: string; data: Partial<InsertMesureMensuelle> }>): Promise<number>;
  setBilanMesure(userId: string, projectId: number, mois: string, bilan: string, lu?: Date | string | null): Promise<void>;
  getAllActiveProspectionCampaigns(): Promise<ProspectionCampaign[]>;
  getAllProspectionCampaignsEnCours(): Promise<ProspectionCampaign[]>;
  getLearnedRules(userId: string, projectId: number, statut?: string): Promise<ProspectionLearnedRule[]>;
  /** Ce qui marche : messages envoyés du projet avec leur accroche et la tonalité de la réponse. */
  getEnvoisAccroches(userId: string, projectId: number): Promise<Array<{ accroche: any; responseReceived: boolean; reponseTonalite: string | null }>>;
  createLearnedRule(row: InsertProspectionLearnedRule): Promise<ProspectionLearnedRule>;
  updateLearnedRule(id: number, userId: string, patch: Partial<InsertProspectionLearnedRule>): Promise<ProspectionLearnedRule | null>;

  // Lead operations
  getLeads(userId: string): Promise<Lead[]>;
  /** La liste affichée (/api/leads) : sans le profil LinkedIn brut (lectures-prospects.ts). */
  getLeadsListe(userId: string): Promise<Lead[]>;
  /** L'état seul des prospects actifs, d'une campagne ou de toutes (« À toi de jouer »). */
  getEtatsProspects(userId: string, campagneId?: number): Promise<Pick<Lead, "id" | "prospectionCampaignId" | "stage" | "validatedAt" | "archivedAt" | "tags">[]>;
  getLead(id: number, userId: string): Promise<Lead | undefined>;
  getLeadsByCampaign(campaignId: number, userId: string): Promise<Lead[]>;
  /** Ids de TOUS les prospects rattachés à la campagne (archivés et prospects test compris). */
  getLeadIdsOfProspectionCampaign(campaignId: number, userId: string): Promise<number[]>;
  createLead(lead: InsertLead): Promise<Lead>;
  updateLead(id: number, userId: string, updates: Partial<Lead>): Promise<Lead | null>;
  bulkArchiveLeads(ids: number[], userId: string): Promise<number>;
  /**
   * Suppression DÉFINITIVE (une transaction par prospect, voir prospection-suppression.ts).
   * Les ids qui ne sont pas à l'utilisatrice sont ignorés (`refuses` : introuvable).
   */
  deleteLeads(ids: number[], userId: string): Promise<{ supprimes: number[]; refuses: { id: number; raison: RaisonRefus }[]; bloques: number }>;
  /** Cette fiche (email / LinkedIn) est-elle sur la liste « ne plus contacter » de l'utilisatrice ? Lève sur erreur de lecture. */
  estProspectBloque(userId: string, fiche: { email?: string | null; linkedinProviderId?: string | null; linkedinUrl?: string | null }): Promise<boolean>;
  /**
   * Désinscription reçue (lien Naya, un clic, webhook SendGrid) — prospect existant, prospect
   * supprimé (pierre tombale) ou, à défaut, adresse + utilisatrice. `inconnu` : rien n'a pu
   * être enregistré, l'appelant doit le dire.
   */
  desinscrireProspect(leadId: number | null, opts?: { userId?: string | null; email?: string | null }): Promise<IssueDesinscription>;
  /** Toute la liste « ne plus contacter » (pour filtrer un import ou un sourcing en une lecture). */
  getProspectsBloques(userId: string): Promise<{ emails: Set<string>; linkedinIds: Set<string> }>;
  bulkMoveLeads(ids: number[], userId: string, campaignId: number): Promise<number>;
  /** Un message vient de partir : le suivi quitte « messages prêts », sans jamais reculer. */
  marquerPremierContact(leadId: number, userId: string): Promise<void>;
  /** Met une séquence en pause, raison visible dans l'aperçu. */
  suspendreSequence(leadId: number, raison: string): Promise<void>;
  /** « active » devient « paused », avec sa raison ; false si elle n'était plus active (rien n'est écrit). */
  mettreEnPauseSiActive(leadId: number, raison: string): Promise<boolean>;
  /** Les séquences de cette personne (toutes ses fiches) et la trace de ce que Naya lui a envoyé. */
  tracesSequence(lead: Pick<Lead, "id" | "email" | "linkedinProviderId" | "linkedinUrl">, userId: string): Promise<TracesSequence>;
  /** Prospect en séquence active qui correspond à ces identifiants, même jamais contacté. */
  leadEnSequence(userId: string, qui: ClesPersonne): Promise<number | null>;
  /** Les prospects de la même entreprise et du même projet dont une séquence est en cours. */
  colleguesEnSequence(lead: Pick<Lead, "id" | "company" | "email" | "projectId">, userId: string): Promise<number[]>;
  /** Les prospects d'un projet qui ont répondu : leurs collègues ne sont pas à recontacter en masse. */
  prospectsAyantRepondu(userId: string, projectId: number | null): Promise<{ company: string | null; email: string | null }[]>;
  getLeadsByStatus(userId: string, status: string): Promise<Lead[]>;
  setLeadLinkedinConnected(leadId: number, at: Date): Promise<void>;
  /** Public de campagne : retire le prospect de la séquence (état définitif `excluded_audience`). */
  excludeLeadFromCampaign(leadId: number, raison: string): Promise<void>;
  /**
   * Public de campagne : note que la relation LinkedIn a été vérifiée. Pour une campagne
   * « relations » dont le prospect est en relation, passe par `setLeadLinkedinConnected`
   * (point d'entrée unique de la connexion).
   */
  markRelationVerifiee(leadId: number, enRelation: boolean, relations: boolean): Promise<void>;
  /**
   * Candidats au poller Unipile — BORNÉ par `limit` (revue post-commit f17af17, défaut
   * Critique : sans limite, un compte avec des centaines de leads en attente ferait
   * consulter LinkedIn sans aucune borne, à chaque passage du poller).
   */
  getLeadsAwaitingInvite(limit: number, consulteAvant: Date): Promise<{ id: number; userId: string; linkedinUrl: string | null; campaignId: number | null }[]>;
  /**
   * Trace une raison de non-joignabilité STRUCTURELLE (pays inconnu, aucun créneau
   * commun) — jamais une raison temporelle (pas un jour ouvré, hors fenêtre du jour),
   * qui redeviendrait vraie plus tard et écraserait la colonne à tort. `reason: null`
   * efface la marque quand le lead redevient joignable.
   */
  setLeadUnreachable(leadId: number, reason: string | null): Promise<void>;
  /**
   * Garde « message trop proche » du moteur de séquence, rangée dans
   * `leads.enriched_profile -> 'nayaSequence'` (aucune migration). `null` l'efface.
   * Fusion jsonb atomique : ne touche jamais aux données d'enrichissement voisines.
   */
  setLeadSequenceGuard(leadId: number, guard: LeadSequenceGuard | null): Promise<void>;

  // Outreach operations
  getOutreachMessages(userId: string, leadId?: number): Promise<OutreachMessage[]>;
  getLeadSignals(leadId: number): Promise<LeadSignals>;
  createOutreachMessage(message: InsertOutreachMessage): Promise<OutreachMessage>;
  setOutreachProviderIds(outreachId: number, providerMessageId: string | null, providerThreadId: string | null): Promise<void>;
  // Garde d'idempotence des envois de séquence (cf. services/prospection-idempotence.ts)
  claimStepSend(key: StepSendKey): Promise<boolean>;
  markStepSendSent(key: StepSendKey, status: "sent" | "draft"): Promise<void>;
  releaseStepSend(key: StepSendKey): Promise<void>;
  /** Rangs d'étapes déjà réservés pour ce couple (prospect, campagne) — sert au rattrapage. */
  getReservedStepOrders(leadId: number, campaignId: number): Promise<number[]>;
  updateOutreachMessage(id: number, updates: Partial<OutreachMessage>): Promise<OutreachMessage>;
  getLatestOutreachByLead(leadId: number, platform?: string): Promise<OutreachMessage | undefined>;
  /** Instant du dernier envoi RÉEL de l'utilisatrice sur ce canal (null = aucun). */
  getLastOutreachSentAt(userId: string, platform: string): Promise<Date | null>;
  /** Désinscrit ou a signalé un spam — ce prospect OU une autre fiche de la même adresse. */
  isLeadUnsubscribed(leadId: number, userId: string): Promise<boolean>;
  /**
   * Une AUTRE fiche de l'utilisatrice pour la même personne (même email normalisé, même
   * identifiant LinkedIn interne ou même profil public) a-t-elle répondu (séquence
   * `stopped_replied` ou conversation « à traiter ») ? Lève sur erreur de lecture.
   */
  memePersonneARepondu(leadId: number, userId: string): Promise<boolean>;
  /** Brouillons LinkedIn (jamais envoyés) des prospects d'une campagne, à envoyer à la main. */
  getLinkedInDraftsForCampaign(campaignId: number, userId: string): Promise<Array<{ message: OutreachMessage; lead: Lead; sequenceStatus: string; currentStep: number }>>;
  deleteOutreachMessage(id: number): Promise<void>;
  getOutreachMessageById(id: number): Promise<OutreachMessage | undefined>;
  getOutreachForLeads(leadIds: number[]): Promise<OutreachMessage[]>;
  countOutreachSentSince(userId: string, since: Date, platform?: string): Promise<number>;
  /**
   * Journalise UNE tentative d'envoi LinkedIn (réussie ou non). Source de vérité de
   * `prospection-linkedin-guard.ts` : les plafonds comptent les TENTATIVES (ce que
   * LinkedIn voit), pas seulement les succès — voir `linkedinSendAttempts` dans le schéma.
   */
  recordLinkedInSendAttempt(userId: string, leadId: number | null, ok: boolean, error: string | null, projectId?: number | null): Promise<void>;
  /** Instants de TOUTES les tentatives d'envoi LinkedIn d'un user depuis `since` (succès ET échecs). */
  getLinkedInAttemptTimestampsSince(userId: string, since: Date, projectId?: number | null): Promise<Date[]>;
  getCampaignStepAnalytics(campaignId: number): Promise<{
    byStep: { stepOrder: number; channel: string; sent: number; opened: number; clicked: number; bounced: number }[];
    byChannel: { channel: string; sent: number; replied: number }[];
  }>;

  // Metrics operations
  getMetrics(userId: string, week?: string): Promise<Metrics | undefined>;
  upsertMetrics(metricsData: InsertMetrics): Promise<Metrics>;
  
  // Strategy operations
  getStrategyReport(userId: string, week?: string, projectId?: number | null): Promise<StrategyReport | undefined>;
  createStrategyReport(report: InsertStrategyReport): Promise<StrategyReport>;
  getWeeklyBriefing(userId: string, week: string): Promise<StrategyReport | undefined>;
  dismissWeeklyBriefing(userId: string, week: string): Promise<void>;
  
  // Saved articles operations (Reading Hub)
  getSavedArticles(userId: string, category?: string): Promise<SavedArticle[]>;
  createSavedArticle(article: InsertSavedArticle): Promise<SavedArticle>;
  updateSavedArticle(id: number, userId: string, updates: Partial<SavedArticle>): Promise<SavedArticle | null>;
  deleteSavedArticle(id: number, userId: string): Promise<boolean>;
  getSavedArticleById(id: number, userId: string): Promise<SavedArticle | undefined>;
  markArticleAsRead(id: number, userId: string, isRead: boolean): Promise<SavedArticle | null>;
  toggleArticleFavorite(id: number, userId: string, isFavorite: boolean): Promise<SavedArticle | null>;
  
  // Social account operations
  getSocialAccounts(userId: string): Promise<SocialAccount[]>;
  getSafeSocialAccounts(userId: string): Promise<SafeSocialAccount[]>;
  createSocialAccount(account: InsertSocialAccount): Promise<SocialAccount>;
  createSafeSocialAccount(account: InsertSocialAccount): Promise<SafeSocialAccount>;
  updateSocialAccount(id: number, userId: string, updates: Partial<SocialAccount>): Promise<SocialAccount | null>;
  updateSafeSocialAccount(id: number, userId: string, updates: Partial<SocialAccount>): Promise<SafeSocialAccount | null>;
  deleteSocialAccount(id: number, userId: string): Promise<boolean>;
  deleteSocialAccountsByPlatformUserId(platformUserId: string): Promise<number>;

  // Abonnement & accès (Stripe)
  getSubscription(userId: string): Promise<Subscription | undefined>;
  upsertSubscription(sub: InsertSubscription): Promise<Subscription>;
  setProspectionPlan(userId: string, plan: "base" | "enrichissement"): Promise<void>;
  // Tracking interne des coûts de prospection
  recordProspectionUsage(entry: InsertProspectionUsage): Promise<void>;
  countProspectionOperationsSince(userId: string, operationTypes: string[], since: Date): Promise<number>;
  setUserRole(userId: string, role: string): Promise<void>;
  setUserRoleByEmail(email: string, role: string): Promise<boolean>;
  getAccessCodeByCode(code: string): Promise<AccessCode | undefined>;
  createAccessCode(input: { code: string; label?: string; maxRedemptions?: number | null; expiresAt?: Date | null }): Promise<AccessCode>;
  hasRedeemed(codeId: number, userId: string): Promise<boolean>;
  recordRedemption(codeId: number, userId: string): Promise<void>;
  isStripeEventProcessed(eventId: string): Promise<boolean>;
  markStripeEventProcessed(eventId: string): Promise<void>;
  getSocialAccountById(id: number, userId: string): Promise<SocialAccount | undefined>;
  getSafeSocialAccountById(id: number, userId: string): Promise<SafeSocialAccount | undefined>;
  /** Périmètre : `projectId` null (défaut) = comptes de l'utilisatrice ; sinon ceux du projet client. */
  getSocialAccountByPlatform(userId: string, platform: string, projectId?: number | null): Promise<SocialAccount | undefined>;
  // Connexions d'un projet client (mode agence)
  getConnexionProjet(userId: string, projectId: number): Promise<ConnexionProjet | undefined>;
  getConnexionsProjetDe(userId: string): Promise<ConnexionProjet[]>;
  upsertConnexionProjet(userId: string, projectId: number, patch: Partial<ConnexionProjet>): Promise<ConnexionProjet>;

  // Réception des webhooks Unipile (chantier 2, boîte « Réponses »)
  /** Périmètre et canal d'un compte Unipile connecté (utilisatrice ou projet client) ; null si inconnu. */
  trouverCompteUnipile(accountId: string): Promise<{ userId: string; projectId: number | null; canal: "email" | "linkedin" } | null>;
  /** Lead dont un message envoyé (fil ou message) ou une conversation porte l'un de ces identifiants. */
  leadParFilReponse(userId: string, ids: string[]): Promise<number | null>;
  /** Les trois suivants ne voient que les leads non archivés DÉJÀ contactés (envoi réel) ou en conversation. */
  leadContacteParLinkedinProviderId(userId: string, providerId: string): Promise<number | null>;
  leadContacteParLinkedinPublicId(userId: string, publicId: string): Promise<number | null>;
  leadContacteParEmail(userId: string, email: string): Promise<number | null>;
  inboxMessageExiste(providerMessageId: string): Promise<boolean>;
  getInboxConversation(leadId: number, channel: string): Promise<InboxConversation | undefined>;
  /**
   * Message entrant, EN UNE TRANSACTION : conversation obtenue (créée si absente), message réservé
   * (null s'il existait déjà, rien d'autre n'est écrit), état de séquence verrouillé puis `plan`
   * appliqué à l'état (mêmes protections que updateLeadSequenceState) et à la conversation.
   */
  enregistrerEntrantInbox(conv: InsertInboxConversation, msg: Omit<InsertInboxMessage, "conversationId">, plan: PlanEntrant): Promise<InboxConversation | null>;
  /** taskId = nouveau seulement si la conversation porte encore `ancien` ; false sinon. */
  attacherTacheInbox(conversationId: number, ancien: number | null, nouveau: number): Promise<boolean>;
  updateInboxConversation(id: number, patch: Partial<InboxConversation>): Promise<void>;
  ajouterInboxMessage(row: InsertInboxMessage): Promise<boolean>;
  dernierEntrantInboxAt(conversationId: number): Promise<Date | null>;
  // Boîte « Réponses » (Task 10) — toutes filtrées par utilisateur.
  getInboxConversationParId(id: number, userId: string): Promise<InboxConversation | undefined>;
  /** Messages d'une conversation, du plus ancien au plus récent. */
  getInboxMessages(conversationId: number): Promise<InboxMessage[]>;
  /** Liste de la boîte : à traiter d'abord, puis du plus récent au plus ancien. */
  listerConversationsInbox(userId: string, filtre?: { projectId?: number; statut?: string }): Promise<ConversationInboxListe[]>;
  compterInboxATraiter(userId: string): Promise<number>;
  /** Change la nature du dernier message entrant (faux positif → « accuse »). */
  requalifierDernierEntrantInbox(conversationId: number, nature: string): Promise<boolean>;
  /** Ligne sortante « en_attente » → « nous » avec l'id réel ; supprimée si l'écho du webhook l'a déjà stocké. */
  finaliserEnvoiInbox(cleAttente: string, providerId: string | null, sentAt: Date): Promise<void>;
  supprimerInboxMessage(providerMessageId: string): Promise<void>;
  /** Une AUTRE réponse du lead attend : autre conversation à traiter, ou un entrant « reponse » (n'importe laquelle de ses conversations). */
  autreReponseEnAttente(leadId: number, conversationId: number): Promise<boolean>;
  /**
   * Relances (decisions dans etat_avant_reponse.relances, voir relance-etat.ts) — écritures
   * atomiques, la clé de l'état d'avant n'est jamais touchée.
   * Réserve la validation du message (`en_cours`) : false si une décision existe déjà
   * (sauf une réservation abandonnée de plus de 5 min).
   */
  reserverRelanceInbox(conversationId: number, messageId: number, now: Date): Promise<boolean>;
  /**
   * Pose (ou retire, avec null) la décision de relance d'un message. Avec `siEnCoursLe`,
   * seulement si la décision est encore la réservation `en_cours` posée à cet instant.
   */
  ecrireRelanceInbox(conversationId: number, messageId: number, decision: DecisionRelance | null, siEnCoursLe?: string): Promise<void>;
  /** « Non merci » : false si la relance est déjà validée ou en cours de validation. */
  refuserRelanceInbox(conversationId: number, messageId: number, now: Date): Promise<boolean>;
  /** La suite de la dernière réponse (etat_avant_reponse.suite) : remplace la précédente. */
  ecrireSuiteInbox(conversationId: number, suite: SuiteReponse): Promise<void>;
  /** À la réception : ne remplace ni une suite déjà décidée, ni celle d'une réponse plus récente. */
  noterTonaliteSuiteInbox(conversationId: number, suite: SuiteReponse): Promise<void>;
  /** Pose la suite conclue ; false si celle de CETTE réponse (`le`) l'était déjà (double clic). */
  conclureSuiteInbox(conversationId: number, suite: SuiteReponse): Promise<boolean>;
  /** Range le brouillon dans la suite de CETTE réponse (`le`), sans toucher au reste. Sans suite : rien. */
  garderBrouillonSuiteInbox(conversationId: number, le: string, brouillon: NonNullable<SuiteReponse["brouillon"]>): Promise<void>;
  /** État d'avant consommé : ne garde du jsonb que les décisions de relance (null s'il n'y en a pas). La suite s'efface. */
  effacerEtatAvantReponse(conversationId: number): Promise<void>;
  deleteLinkedInDraftsForLead(leadId: number, userId: string): Promise<number>;
  marquerSuiviEmail(userId: string, leadId: number, step: number, champ: "openedAt" | "clickedAt", at: Date): Promise<void>;
  /**
   * Compte en erreur : note la déconnexion dans `comptesDeconnectes` du périmètre. L'identifiant
   * reste en place (les webhooks continuent d'être rattachés) ; le sender met ce canal en pause.
   */
  deconnecterCompteUnipile(userId: string, projectId: number | null, canal: "email" | "linkedin", at: Date): Promise<void>;
  /** Compte de nouveau synchronisé : efface la marque de déconnexion de ce canal (rien si absente). */
  reconnecterCompteUnipile(userId: string, projectId: number | null, canal: "email" | "linkedin"): Promise<void>;
  // Rapports client (mode agence)
  getRapports(userId: string, projectId: number): Promise<RapportClient[]>;
  getRapport(userId: string, projectId: number, mois: string): Promise<RapportClient | undefined>;
  /** Crée ou remplace le BROUILLON du mois ; un rapport publié n'est jamais réécrit (renvoie undefined). */
  enregistrerBrouillonRapport(userId: string, projectId: number, mois: string, v: { donnees: unknown; sections: unknown }): Promise<RapportClient | undefined>;
  /** `siBrouillon` : n'écrit que sur un brouillon (condition dans la requête). */
  updateRapport(userId: string, projectId: number, mois: string, patch: Partial<RapportClient>, opts?: { siBrouillon?: boolean }): Promise<RapportClient | undefined>;
  deleteRapport(userId: string, projectId: number, mois: string): Promise<boolean>;
  getRapportParJeton(jeton: string): Promise<RapportClient | undefined>;
  
  // Media library operations
  getMediaLibrary(userId: string): Promise<MediaLibrary[]>;
  createMediaItem(media: InsertMediaLibrary): Promise<MediaLibrary>;
  updateMediaItem(id: number, userId: string, updates: Partial<MediaLibrary>): Promise<MediaLibrary | null>;
  deleteMediaItem(id: number, userId: string): Promise<boolean>;
  getMediaItemById(id: number, userId: string): Promise<MediaLibrary | undefined>;

  // Client operations
  createClient(data: InsertClient): Promise<Client>;
  getClients(userId: string, projectId: number): Promise<Client[]>;
  getClient(id: number): Promise<Client | undefined>;
  /** Tous ses clients, actifs et désactivés, tous projets. */
  getClientsTous(userId: string): Promise<Client[]>;
  updateClient(id: number, data: Partial<InsertClient>): Promise<Client>;
  deleteClient(id: number): Promise<void>;
  getClientTasks(clientId: number): Promise<Task[]>;

  // Milestone Trigger operations
  createMilestoneTrigger(data: InsertMilestoneTrigger): Promise<MilestoneTrigger>;
  getMilestoneTriggers(userId: string, status?: string): Promise<MilestoneTrigger[]>;
  getMilestoneTrigger(id: number): Promise<MilestoneTrigger | undefined>;
  updateMilestoneTrigger(id: number, data: Partial<MilestoneTrigger>): Promise<MilestoneTrigger | null>;
  deleteMilestoneTrigger(id: number, userId: string): Promise<boolean>;

  // Campaign operations
  getCampaigns(userId: string, projectId?: number): Promise<Campaign[]>;
  getCampaign(id: number, userId: string): Promise<Campaign | undefined>;
  createCampaign(campaign: InsertCampaign): Promise<Campaign>;
  updateCampaign(id: number, userId: string, data: Partial<Campaign>): Promise<Campaign>;
  deleteCampaign(id: number, userId: string): Promise<void>;
  remplacerCampagnesDuProjet(userId: string, projectId: number, nouvelleId: number): Promise<{ remplacees: Array<{ id: number; name: string }>; posts: number }>;
  compterPostsAVenir(userId: string, campaignId: number): Promise<number>;

  // Business Memory operations
  getBusinessMemories(userId: string, opts?: { archived?: boolean; limit?: number }): Promise<BusinessMemory[]>;
  createBusinessMemory(data: InsertBusinessMemory): Promise<BusinessMemory>;
  updateBusinessMemory(id: number, userId: string, data: Partial<BusinessMemory>): Promise<BusinessMemory | null>;
  archiveBusinessMemory(id: number, userId: string): Promise<BusinessMemory | null>;

  // Google Calendar Token operations
  getGoogleCalendarToken(userId: string): Promise<GoogleCalendarToken | undefined>;
  upsertGoogleCalendarToken(data: InsertGoogleCalendarToken): Promise<GoogleCalendarToken>;
  deleteGoogleCalendarToken(userId: string): Promise<void>;
  hasGoogleCalendarToken(userId: string): Promise<boolean>;

  // Companion pending messages
  createPendingMessage(data: {
    userId: string;
    message: string;
    triggerType: string;
    relatedTaskId?: number | null;
    lien?: string | null;
  }): Promise<{ id: number; userId: string; message: string; triggerType: string; relatedTaskId: number | null; isRead: boolean | null; createdAt: Date | null }>;

  getPendingMessages(userId: string): Promise<Array<{
    id: number;
    message: string;
    triggerType: string;
    relatedTaskId: number | null;
    isRead: boolean | null;
    createdAt: Date | null;
  }>>;

  markPendingMessageRead(id: number, userId: string): Promise<boolean>;

  getPendingMessageByTaskAndType(taskId: number, triggerType: string): Promise<{ id: number } | undefined>;

  getStuckTasks(userId: string): Promise<Array<{
    id: number;
    title: string;
    learnedAdjustmentCount: number | null;
    scheduledDate: string | null;
  }>>;

  // Rituels récurrents
  createRitual(data: InsertRecurringRitual): Promise<RecurringRitual>;
  getRituals(userId: string, projectId?: number): Promise<RecurringRitual[]>;
  getActiveRituals(userId: string): Promise<RecurringRitual[]>;
  /** Dernière tâche de ce rituel datée dans [depuis, avant[ (archivées comprises). */
  getDerniereTacheRituel(ritualId: number, depuis: string, avant: string): Promise<{ id: number; completed: boolean | null; archivedAt: Date | null } | undefined>;
  deactivateRitual(id: number, userId: string): Promise<boolean>;
  getRitualTaskForDate(ritualId: number, date: string): Promise<{ id: number } | undefined>;

  // Journal des invocations IA (Phase 1 — corpus propriétaire)
  createAiInvocation(entry: InsertAiInvocation): Promise<AiInvocation>;
  getAiInvocations(opts?: { userId?: string; limit?: number }): Promise<AiInvocation[]>;
}

export class DatabaseStorage implements IStorage {
  // User operations
  async getUser(id: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email));
    return user;
  }

  async getActiveUserIds(): Promise<string[]> {
    // Returns all userId values that have brand DNA configured (= onboarded users)
    const rows = await db.selectDistinct({ userId: brandDna.userId }).from(brandDna);
    return rows.map(r => r.userId);
  }

  async upsertUser(userData: UpsertUser): Promise<User> {
    const [user] = await db
      .insert(users)
      .values(userData)
      .onConflictDoUpdate({
        target: users.id,
        set: { ...userData, updatedAt: new Date() },
      })
      .returning();
    return user;
  }

  // Brand DNA operations
  async getBrandDna(userId: string): Promise<BrandDna | undefined> {
    // Return global (non-project-specific) record
    const [dna] = await db.select().from(brandDna)
      .where(and(eq(brandDna.userId, userId), isNull(brandDna.projectId)));
    return dna;
  }

  async getBrandDnaForProject(userId: string, projectId: number): Promise<BrandDna | undefined> {
    const [projectDna] = await db.select().from(brandDna)
      .where(and(eq(brandDna.userId, userId), eq(brandDna.projectId, projectId)));
    return projectDna;
  }

  async upsertBrandDna(brandDnaData: InsertBrandDna): Promise<BrandDna> {
    const [existing] = await db.select({ id: brandDna.id }).from(brandDna)
      .where(and(eq(brandDna.userId, brandDnaData.userId), isNull(brandDna.projectId)));
    if (existing) {
      const [updated] = await db.update(brandDna)
        .set({ ...brandDnaData, updatedAt: new Date() })
        .where(eq(brandDna.id, existing.id))
        .returning();
      return updated;
    }
    const [inserted] = await db.insert(brandDna).values(brandDnaData).returning();
    return inserted;
  }

  async upsertBrandDnaForProject(userId: string, projectId: number, brandDnaData: Partial<InsertBrandDna>): Promise<BrandDna> {
    const [existing] = await db.select({ id: brandDna.id }).from(brandDna)
      .where(and(eq(brandDna.userId, userId), eq(brandDna.projectId, projectId)));
    if (existing) {
      const [updated] = await db.update(brandDna)
        .set({ ...brandDnaData, updatedAt: new Date() })
        .where(eq(brandDna.id, existing.id))
        .returning();
      return updated;
    }
    // Get global DNA as base template (if any), then overlay project-specific fields
    const [globalDna] = await db.select().from(brandDna)
      .where(and(eq(brandDna.userId, userId), isNull(brandDna.projectId)));
    const baseData = globalDna
      ? (({ id: _id, createdAt: _c, updatedAt: _u, projectId: _p, ...rest }) => rest)(globalDna as any)
      : {};
    const [inserted] = await db.insert(brandDna)
      .values({ ...baseData, ...brandDnaData, userId, projectId })
      .returning();
    return inserted;
  }

  async deleteBrandDnaForProject(userId: string, projectId: number): Promise<boolean> {
    const r = await db.delete(brandDna).where(and(eq(brandDna.userId, userId), eq(brandDna.projectId, projectId)));
    return (r.rowCount ?? 0) > 0;
  }

  // DNA propre à un projet, SANS hériter du DNA global. À utiliser quand le projet est un
  // AUTRE business (ex. blog de cuisine ≠ agence mode) : aucun champ (y compris
  // nayaIntelligenceSummary) ne doit être recopié depuis le projet principal.
  async upsertProjectBrandDnaClean(userId: string, projectId: number, brandDnaData: Partial<InsertBrandDna>): Promise<BrandDna> {
    const [existing] = await db.select({ id: brandDna.id }).from(brandDna)
      .where(and(eq(brandDna.userId, userId), eq(brandDna.projectId, projectId)));
    if (existing) {
      const [updated] = await db.update(brandDna)
        .set({ ...brandDnaData, nayaIntelligenceSummary: null, lastStrategyRefreshAt: null, updatedAt: new Date() } as any)
        .where(eq(brandDna.id, existing.id))
        .returning();
      return updated;
    }
    const [inserted] = await db.insert(brandDna)
      .values({ ...brandDnaData, userId, projectId } as any)
      .returning();
    return inserted;
  }

  // Project operations
  async getProjects(userId: string, limit = 50, offset = 0): Promise<Project[]> {
    return await db.select().from(projects)
      .where(eq(projects.userId, userId))
      .orderBy(desc(projects.isPrimary), projects.createdAt)
      .limit(limit)
      .offset(offset);
  }

  async getProject(id: number, userId: string): Promise<Project | undefined> {
    const [project] = await db.select().from(projects)
      .where(and(eq(projects.id, id), eq(projects.userId, userId)));
    return project;
  }

  async createProject(data: InsertProject): Promise<Project> {
    const [project] = await db.insert(projects).values(data).returning();
    return project;
  }

  async updateProject(id: number, userId: string, data: Partial<Project>): Promise<Project | null> {
    const [project] = await db.update(projects)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
      .returning();
    return project || null;
  }

  async deleteProject(id: number, userId: string): Promise<boolean> {
    // Une seule transaction : si la suppression du projet échoue (contenus, campagnes ou
    // prospects qui le référencent encore), rien n'est perdu — ni ses connexions (jetons
    // OAuth, clé SendGrid, compte LinkedIn), ni sa veille, ni ses fondations.
    return await db.transaction(async (tx) => {
      // La veille et les fondations du projet partent avec lui (pas de clé étrangère : nettoyage explicite).
      await tx.delete(fondations).where(and(eq(fondations.projectId, id), eq(fondations.userId, userId)));
      await tx.delete(mesuresMensuelles).where(and(eq(mesuresMensuelles.projectId, id), eq(mesuresMensuelles.userId, userId)));
      await tx.delete(veilleConstats).where(and(eq(veilleConstats.projectId, id), eq(veilleConstats.userId, userId)));
      await tx.delete(veilleReleves).where(and(eq(veilleReleves.projectId, id), eq(veilleReleves.userId, userId)));
      await tx.delete(veilleItems).where(and(eq(veilleItems.projectId, id), eq(veilleItems.userId, userId)));
      // Connexions du client : posts détachés de ses comptes (et arrêtés), puis comptes, connexion et budget LinkedIn.
      const comptes = await tx.select({ id: socialAccounts.id }).from(socialAccounts)
        .where(and(eq(socialAccounts.projectId, id), eq(socialAccounts.userId, userId)));
      if (comptes.length) {
        await this.detacherPostsDesComptes(tx, userId, comptes.map((c) => c.id));
        await tx.delete(socialAccounts).where(and(eq(socialAccounts.projectId, id), eq(socialAccounts.userId, userId)));
      }
      await tx.delete(connexionsProjet).where(and(eq(connexionsProjet.projectId, id), eq(connexionsProjet.userId, userId)));
      // Ses rapports aussi : leurs liens cessent de répondre.
      await tx.delete(rapportsClient).where(and(eq(rapportsClient.projectId, id), eq(rapportsClient.userId, userId)));
      await tx.delete(linkedinSendAttempts).where(and(eq(linkedinSendAttempts.projectId, id), eq(linkedinSendAttempts.userId, userId)));
      // Le projet ouvert en dernier est noté dans les préférences : sans ça, la base refuse de le supprimer.
      await tx.update(userPreferences).set({ activeProjectId: null }).where(and(eq(userPreferences.userId, userId), eq(userPreferences.activeProjectId, id)));
      const result = await tx.delete(projects)
        .where(and(eq(projects.id, id), eq(projects.userId, userId)));
      return (result.rowCount ?? 0) > 0;
    });
  }

  /**
   * Avant de supprimer des comptes sociaux : les posts qui les visaient en sont détachés (la clé
   * étrangère bloquerait sinon). Un post pas encore parti est ARRÊTÉ (plus de publication
   * automatique, « compte_supprime ») : détaché seul, il partirait sur un autre compte de la
   * plateforme. Il faut le relier à un compte, délibérément, pour qu'il reparte.
   */
  private async detacherPostsDesComptes(ex: any, userId: string, ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    const vises = and(inArray(content.socialAccountId, ids), eq(content.userId, userId));
    await ex.update(content)
      .set({ autoPost: false, postStatus: 'failed', lastError: 'compte_supprime' } as any)
      .where(and(vises, isNull(content.publishedAt), sql`coalesce(${content.postStatus}, '') <> 'posted'`));
    await ex.update(content).set({ socialAccountId: null } as any).where(vises);
  }

  async getPrimaryProject(userId: string): Promise<Project | undefined> {
    const [project] = await db.select().from(projects)
      .where(and(eq(projects.userId, userId), eq(projects.isPrimary, true)));
    return project;
  }

  async setPrimaryProject(id: number, userId: string): Promise<Project | null> {
    // Unset all primary flags first
    await db.update(projects)
      .set({ isPrimary: false, updatedAt: new Date() })
      .where(eq(projects.userId, userId));
    // Set the new primary
    const [project] = await db.update(projects)
      .set({ isPrimary: true, priorityLevel: 'primary', updatedAt: new Date() })
      .where(and(eq(projects.id, id), eq(projects.userId, userId)))
      .returning();
    return project || null;
  }

  // Project goal operations
  async getProjectGoal(id: number): Promise<ProjectGoal | null> {
    const [goal] = await db.select().from(projectGoals).where(eq(projectGoals.id, id));
    return goal || null;
  }

  async getProjectGoals(projectId: number): Promise<ProjectGoal[]> {
    return await db.select().from(projectGoals)
      .where(eq(projectGoals.projectId, projectId))
      .orderBy(projectGoals.createdAt);
  }

  async getActiveGoalsForProject(projectId: number): Promise<ProjectGoal[]> {
    return await db.select().from(projectGoals)
      .where(and(eq(projectGoals.projectId, projectId), eq(projectGoals.status, 'active')))
      .orderBy(projectGoals.createdAt);
  }

  async createProjectGoal(data: InsertProjectGoal): Promise<ProjectGoal> {
    const [goal] = await db.insert(projectGoals).values(data).returning();
    return goal;
  }

  async updateProjectGoal(id: number, data: Partial<ProjectGoal>): Promise<ProjectGoal | null> {
    const [goal] = await db.update(projectGoals)
      .set(data)
      .where(eq(projectGoals.id, id))
      .returning();
    return goal || null;
  }

  async deleteProjectGoal(id: number): Promise<boolean> {
    const result = await db.delete(projectGoals).where(eq(projectGoals.id, id));
    return (result.rowCount ?? 0) > 0;
  }

  async getGoalProgress(goalId: number): Promise<{ completed: number; total: number }> {
    const rows = await db
      .select({ completed: tasks.completed })
      .from(tasks)
      .where(eq(tasks.goalId, goalId));
    return {
      total: rows.length,
      completed: rows.filter(r => r.completed).length,
    };
  }

  // Project strategy profile operations
  async getProjectStrategyProfile(projectId: number): Promise<ProjectStrategyProfile | undefined> {
    const [profile] = await db.select().from(projectStrategyProfiles)
      .where(eq(projectStrategyProfiles.projectId, projectId));
    return profile;
  }

  async upsertProjectStrategyProfile(data: InsertProjectStrategyProfile): Promise<ProjectStrategyProfile> {
    const [profile] = await db.insert(projectStrategyProfiles)
      .values(data)
      .onConflictDoUpdate({
        target: projectStrategyProfiles.projectId,
        set: { ...data, updatedAt: new Date() },
      })
      .returning();
    return profile;
  }

  async updateProjectStrategyProfileFields(projectId: number, patch: Partial<InsertProjectStrategyProfile>): Promise<ProjectStrategyProfile> {
    const existing = await this.getProjectStrategyProfile(projectId);
    if (existing) {
      const [updated] = await db.update(projectStrategyProfiles)
        .set({ ...patch, updatedAt: new Date() })
        .where(eq(projectStrategyProfiles.projectId, projectId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(projectStrategyProfiles)
      .values({ projectId, ...patch } as InsertProjectStrategyProfile)
      .returning();
    return created;
  }

  // User preferences
  async getUserPreferences(userId: string): Promise<UserPreferences | undefined> {
    const [prefs] = await db.select().from(userPreferences)
      .where(eq(userPreferences.userId, userId));
    return prefs;
  }

  async upsertUserPreferences(userId: string, data: Partial<InsertUserPreferences>): Promise<UserPreferences> {
    const [prefs] = await db.insert(userPreferences)
      .values({ userId, ...data })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: { ...data, updatedAt: new Date() },
      })
      .returning();
    return prefs;
  }

  async setBufferMin(userId: string, bufferMin: number, adjustedAt: Date): Promise<void> {
    // upsert plutôt qu'un simple UPDATE : si l'utilisateur n'a pas encore de ligne
    // userPreferences (cas normal pour un utilisateur qui ne l'a jamais ouverte),
    // un UPDATE seul ne toucherait aucune ligne et échouerait silencieusement.
    await this.upsertUserPreferences(userId, { bufferMin, bufferAdjustedAt: adjustedAt });
  }

  // Day availability
  async getDayAvailability(userId: string, date: string): Promise<DayAvailability | undefined> {
    const [row] = await db.select().from(dayAvailability)
      .where(and(eq(dayAvailability.userId, userId), eq(dayAvailability.date, date)));
    return row;
  }

  async getDayAvailabilityRange(userId: string, startDate: string, endDate: string): Promise<DayAvailability[]> {
    return await db.select().from(dayAvailability)
      .where(and(
        eq(dayAvailability.userId, userId),
        gte(dayAvailability.date, startDate),
        lte(dayAvailability.date, endDate),
      ));
  }

  /** Les jours réglés à la main à partir de `depuis`, sur un an. Illisibles : aucun, le planning continue. */
  private async joursRegles(userId: string, depuis: string): Promise<DayAvailability[]> {
    const jusqua = `${Number(depuis.slice(0, 4)) + 1}${depuis.slice(4)}`;
    return this.getDayAvailabilityRange(userId, depuis, jusqua).catch((e: any) => {
      console.error('[vacances] jours illisibles :', e?.message ?? e);
      return [];
    });
  }

  /** Les jours de vacances à partir de `depuis`, sur un an. */
  async joursVacances(userId: string, depuis: string): Promise<Set<string>> {
    return joursVacancesDe(await this.joursRegles(userId, depuis));
  }

  /** Les demi-journées à partir de `depuis`, sur un an (shared/journee.ts dit ce qu'elles laissent au travail). */
  async demiJournees(userId: string, depuis: string): Promise<Map<string, DemiJournee>> {
    return demiJourneesDe(await this.joursRegles(userId, depuis));
  }

  async upsertDayAvailability(userId: string, date: string, data: Partial<InsertDayAvailability>): Promise<DayAvailability> {
    const existing = await this.getDayAvailability(userId, date);
    if (existing) {
      const [row] = await db.update(dayAvailability)
        .set({ ...data })
        .where(and(eq(dayAvailability.userId, userId), eq(dayAvailability.date, date)))
        .returning();
      return row;
    }
    const [row] = await db.insert(dayAvailability)
      .values({ userId, date, ...data })
      .returning();
    return row;
  }

  // Task schedule events
  async createScheduleEvent(data: InsertTaskScheduleEvent): Promise<TaskScheduleEvent> {
    const [event] = await db.insert(taskScheduleEvents).values(data).returning();
    return event;
  }

  async getScheduleEvents(taskId: number): Promise<TaskScheduleEvent[]> {
    return await db.select().from(taskScheduleEvents)
      .where(eq(taskScheduleEvents.taskId, taskId))
      .orderBy(desc(taskScheduleEvents.createdAt));
  }

  // Quick capture
  async createCaptureEntry(data: InsertQuickCaptureEntry): Promise<QuickCaptureEntry> {
    const [entry] = await db.insert(quickCaptureEntries).values(data).returning();
    return entry;
  }

  async getCaptureEntries(userId: string, processed?: boolean): Promise<QuickCaptureEntry[]> {
    const conditions = [eq(quickCaptureEntries.userId, userId)];
    if (processed === false) conditions.push(eq(quickCaptureEntries.isProcessed, false));
    if (processed === true) conditions.push(eq(quickCaptureEntries.isProcessed, true));
    return await db.select().from(quickCaptureEntries)
      .where(and(...conditions))
      .orderBy(desc(quickCaptureEntries.createdAt));
  }

  async updateCaptureEntry(id: number, userId: string, data: Partial<QuickCaptureEntry>): Promise<QuickCaptureEntry | null> {
    const [entry] = await db.update(quickCaptureEntries)
      .set(data)
      .where(and(eq(quickCaptureEntries.id, id), eq(quickCaptureEntries.userId, userId)))
      .returning();
    return entry || null;
  }

  async getCaptureEntry(id: number, userId: string): Promise<QuickCaptureEntry | undefined> {
    const [entry] = await db.select().from(quickCaptureEntries)
      .where(and(eq(quickCaptureEntries.id, id), eq(quickCaptureEntries.userId, userId)));
    return entry;
  }

  async deleteCaptureEntry(id: number, userId: string): Promise<boolean> {
    const result = await db.delete(quickCaptureEntries)
      .where(and(eq(quickCaptureEntries.id, id), eq(quickCaptureEntries.userId, userId)));
    return (result.rowCount ?? 0) > 0;
  }

  // Persona operations
  async getUserPersonaArchetypes(): Promise<UserPersona[]> {
    return await db.select().from(userPersonas).orderBy(userPersonas.id);
  }

  async upsertUserPersona(data: InsertUserPersona): Promise<UserPersona> {
    const existing = await db.select().from(userPersonas).where(eq(userPersonas.name, data.name));
    if (existing.length > 0) return existing[0];
    const [persona] = await db.insert(userPersonas).values(data).returning();
    return persona;
  }

  async getTargetPersonas(userId: string, projectId?: number): Promise<TargetPersona[]> {
    const conditions = [eq(targetPersonas.userId, userId)];
    if (projectId !== undefined) conditions.push(eq(targetPersonas.projectId, projectId));
    return await db.select().from(targetPersonas)
      .where(and(...conditions))
      .orderBy(desc(targetPersonas.createdAt));
  }

  async createTargetPersona(data: InsertTargetPersona): Promise<TargetPersona> {
    const [persona] = await db.insert(targetPersonas).values(data).returning();
    return persona;
  }

  async deleteTargetPersona(id: number, userId: string): Promise<boolean> {
    const result = await db.delete(targetPersonas)
      .where(and(eq(targetPersonas.id, id), eq(targetPersonas.userId, userId)));
    return (result.rowCount ?? 0) > 0;
  }

  async getTargetPersona(id: number, userId: string): Promise<TargetPersona | undefined> {
    const [p] = await db.select().from(targetPersonas).where(and(eq(targetPersonas.id, id), eq(targetPersonas.userId, userId)));
    return p;
  }

  async updateTargetPersona(id: number, userId: string, data: Partial<InsertTargetPersona>): Promise<TargetPersona | undefined> {
    const { id: _i, userId: _u, createdAt: _c, ...champs } = data as any;
    const [p] = await db.update(targetPersonas).set(champs)
      .where(and(eq(targetPersonas.id, id), eq(targetPersonas.userId, userId))).returning();
    return p;
  }

  async savePersonaAnalysisResult(data: InsertPersonaAnalysisResult): Promise<PersonaAnalysisResult> {
    const [result] = await db.insert(personaAnalysisResults).values(data).returning();
    return result;
  }

  async getLatestPersonaAnalysis(userId: string, personaType: string): Promise<PersonaAnalysisResult | undefined> {
    const [result] = await db.select().from(personaAnalysisResults)
      .where(and(eq(personaAnalysisResults.userId, userId), eq(personaAnalysisResults.personaType, personaType)))
      .orderBy(desc(personaAnalysisResults.createdAt))
      .limit(1);
    return result;
  }

  // Task operations
  async getTask(taskId: number): Promise<Task | undefined> {
    const [task] = await db.select().from(tasks).where(eq(tasks.id, taskId));
    return task;
  }

  async getTasks(userId: string, dueDate?: Date, projectId?: number, campaignId?: number): Promise<Task[]> {
    // Les tâches archivées (« Ignorer » → archivedAt non nul) sont exclues GLOBALEMENT de toutes
    // les surfaces actives (Planning, Today, analytics). Pour les retrouver : getArchivedTasks().
    const conditions = [eq(tasks.userId, userId), isNull(tasks.archivedAt)];
    if (dueDate) {
      const startOfDay = new Date(dueDate);
      startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(dueDate);
      endOfDay.setHours(23, 59, 59, 999);
      conditions.push(gte(tasks.dueDate, startOfDay), lte(tasks.dueDate, endOfDay));
    }
    if (projectId) {
      conditions.push(eq(tasks.projectId, projectId));
    }
    if (campaignId !== undefined) {
      conditions.push(eq(tasks.campaignId, campaignId));
    }
    return await db.select().from(tasks)
      .where(and(...conditions))
      .orderBy(desc(tasks.priority), tasks.createdAt);
  }

  async getTomorrowPreviewData(userId: string, projectId?: number): Promise<{ carryover: Task[]; scheduledTomorrow: Task[]; approachingDeadlines: any[] }> {
    const now = new Date();
    const todayStart = new Date(now); todayStart.setHours(0, 0, 0, 0);
    const todayEnd = new Date(now); todayEnd.setHours(23, 59, 59, 999);
    const tomorrowStart = new Date(now); tomorrowStart.setDate(now.getDate() + 1); tomorrowStart.setHours(0, 0, 0, 0);
    const tomorrowEnd = new Date(now); tomorrowEnd.setDate(now.getDate() + 1); tomorrowEnd.setHours(23, 59, 59, 999);
    const in7Days = new Date(now); in7Days.setDate(now.getDate() + 7);

    const baseConditions = [eq(tasks.userId, userId), isNull(tasks.archivedAt)];
    if (projectId) baseConditions.push(eq(tasks.projectId, projectId));

    const todayConditions = [...baseConditions, eq(tasks.completed, false), gte(tasks.dueDate, todayStart), lte(tasks.dueDate, todayEnd)];
    const tomorrowConditions = [...baseConditions, eq(tasks.completed, false), gte(tasks.dueDate, tomorrowStart), lte(tasks.dueDate, tomorrowEnd)];

    const [carryover, scheduledTomorrow] = await Promise.all([
      db.select().from(tasks).where(and(...todayConditions)).orderBy(desc(tasks.priority)).limit(3),
      db.select().from(tasks).where(and(...tomorrowConditions)).orderBy(desc(tasks.priority)).limit(5),
    ]);

    const goalConditions = [eq(projectGoals.status, 'active'), lte(projectGoals.dueDate, in7Days), gte(projectGoals.dueDate, now)];
    let goalsQuery = db.select({ id: projectGoals.id, title: projectGoals.title, dueDate: projectGoals.dueDate, successMode: projectGoals.successMode, projectId: projectGoals.projectId })
      .from(projectGoals)
      .innerJoin(projects, eq(projectGoals.projectId, projects.id))
      .where(and(eq(projects.userId, userId), ...goalConditions))
      .limit(3);

    const approachingDeadlines = await goalsQuery;

    return { carryover, scheduledTomorrow, approachingDeadlines };
  }

  async createTask(task: InsertTask): Promise<Task> {
    // Chaque tâche est liée à un projet, ou au perso (règle produit, 27 nov. 2026).
    task = await (await import("./services/taches/projet-par-defaut")).avecProjetParDefaut(task as any) as InsertTask;
    // ── Auto-assignation d'horaire ─────────────────────────────────────────
    // Cœur produit : une tâche DATÉE doit avoir une HEURE de réalisation (Naya
    // place les tâches dans la semaine). Les générateurs (goal-tasks, pré-génération
    // stratégique) ne fournissent qu'une date suggérée → on place ici la tâche au
    // premier créneau libre (respecte heures/jours de travail + tâches existantes).
    // Couvre TOUS les chemins de création, pas seulement la route POST /api/tasks.
    // Exclusions : jalons (all-day) et tâches `fixed` (ancrées par l'utilisateur).
    if (
      task.userId &&
      task.scheduledDate &&
      (typeof task.scheduledTime !== 'string' || !/^\d{2}:\d{2}$/.test(task.scheduledTime as string)) &&
      (task as any).type !== 'milestone' &&
      (task as any).schedulingMode !== 'fixed'
    ) {
      const duration = (task.estimatedDuration as number) || 30;
      const slot = await this.findFirstFreeSlot(task.userId as string, task.scheduledDate as string, duration);
      const [h, m] = slot.time.split(':').map(Number);
      const endMin = h * 60 + m + duration;
      const endStr = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
      task = { ...task, scheduledDate: slot.date, scheduledTime: slot.time, scheduledEndTime: endStr };
    }

    // ── Slot-collision guard ───────────────────────────────────────────────
    // Règle non négociable : deux tâches ne sont jamais planifiées en même temps.
    // Toute tâche avec une date + une heure concrètes est décalée au prochain
    // créneau libre si le slot est déjà occupé. S'applique à TOUS les chemins de
    // création (auto-planner, companion, jalons, manuel…), pas seulement certains.
    // Exception : les tâches `fixed` (ancrées par l'utilisateur, ex. un rendez-vous)
    // gardent leur heure — ce sont les autres tâches qui les évitent.
    if (
      task.userId &&
      task.scheduledDate &&
      typeof task.scheduledTime === 'string' &&
      /^\d{2}:\d{2}$/.test(task.scheduledTime) &&
      task.schedulingMode !== 'fixed'
    ) {
      const duration = (task.estimatedDuration as number) || 30;
      const check = await this.checkSlotAvailability(
        task.userId as string,
        task.scheduledDate as string,
        task.scheduledTime,
        duration,
      );
      if (!check.available && check.nextAvailableTime) {
        const start = check.nextAvailableTime;
        const [h, m] = start.split(':').map(Number);
        const endMin = h * 60 + m + duration;
        const endStr = `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`;
        task = { ...task, scheduledTime: start, scheduledEndTime: endStr };
      }
    }

    const [newTask] = await db.insert(tasks).values(task).returning();
    return newTask;
  }

  async updateTask(id: number, updates: Partial<Task>): Promise<Task> {
    // Cochée en avance → rangée au jour où elle a été faite (sauf si l'appel fixe lui-même la date).
    const patch: any = (updates as any).completed === true && !('scheduledDate' in updates)
      ? { ...updates, ...champsJourFait(new Date()) }
      : updates;
    const [updatedTask] = await db.update(tasks).set(patch).where(eq(tasks.id, id)).returning();
    return updatedTask;
  }

  async completeTask(id: number): Promise<Task> {
    const [completedTask] = await db
      .update(tasks)
      .set(cochee() as any)
      .where(eq(tasks.id, id))
      .returning();
    return completedTask;
  }

  async toggleTaskCompletion(id: number): Promise<Task> {
    const [current] = await db.select().from(tasks).where(eq(tasks.id, id));
    if (!current) throw new Error("Task not found");
    const [updated] = await db
      .update(tasks)
      .set((!current.completed ? { ...cochee(), ...memoireDeCoche(current) } : decochee(current)) as any)
      .where(eq(tasks.id, id))
      .returning();
    return updated;
  }

  // Content operations
  async getContent(userId: string, limit = 50, projectId?: number | number[], campaignId?: number): Promise<Content[]> {
    const conditions = [eq(content.userId, userId), isNull(content.supprimeLe)];
    if (Array.isArray(projectId)) {
      if (projectId.length === 0) return [];
      conditions.push(inArray(content.projectId, projectId));
    } else if (projectId !== undefined) conditions.push(eq(content.projectId, projectId));
    if (campaignId !== undefined) conditions.push(eq((content as any).campaignId, campaignId));
    return await db.select().from(content)
      .where(and(...conditions))
      .orderBy(desc(content.createdAt))
      .limit(limit);
  }

  async getContenusPubliesEntre(userId: string, projectId: number, debut: Date, fin: Date): Promise<Content[]> {
    return await db.select().from(content).where(and(
      eq(content.userId, userId), eq(content.projectId, projectId),
      gte(content.publishedAt, debut), lt(content.publishedAt, fin),
    ));
  }

  async getContentById(id: number, userId: string): Promise<Content | undefined> {
    const [item] = await db.select().from(content)
      .where(and(eq(content.id, id), eq(content.userId, userId), isNull(content.supprimeLe)));
    return item;
  }

  async getContentByIdMemeSupprime(id: number, userId: string): Promise<Content | undefined> {
    const [item] = await db.select().from(content)
      .where(and(eq(content.id, id), eq(content.userId, userId)));
    return item;
  }

  async getContentsByIds(userId: string, ids: number[]): Promise<Content[]> {
    if (ids.length === 0) return [];
    return await db.select().from(content)
      .where(and(eq(content.userId, userId), inArray(content.id, ids), isNull(content.supprimeLe)));
  }

  /**
   * Corbeille : le post sort des vues et ne part plus (déprogrammé, et exclu du worker).
   * Ses tâches de production non faites sont archivées AU MÊME INSTANT que lui : c'est ce
   * qui permet de ne ramener qu'elles à la restauration. La garde « en cours d'envoi » est
   * redite en SQL : entre la lecture et ici, le publieur a pu prendre le post.
   */
  async mettreALaCorbeille(id: number, userId: string): Promise<boolean> {
    const maintenant = new Date();
    return db.transaction(async (tx) => {
      const [fait] = await tx.update(content)
        .set({ supprimeLe: maintenant, autoPost: false, contentStatus: statutALaCorbeille(), updatedAt: maintenant } as any)
        .where(and(eq(content.id, id), eq(content.userId, userId), isNull(content.supprimeLe),
          // Jamais un post en train de partir. Un post publié peut quitter le calendrier : il est
          // déjà en ligne, la corbeille ne fait que le cacher.
          sql`lower(trim(coalesce(${content.postStatus}, ''))) not in ('posting', 'processing', 'uploading')`))
        .returning({ id: content.id });
      if (!fait) return false;
      await tx.update(tasks).set({ archivedAt: maintenant } as any)
        .where(and(eq(tasks.userId, userId), eq(tasks.contentId, id), eq(tasks.completed, false), isNull(tasks.archivedAt)));
      return true;
    });
  }

  async restaurerContenu(id: number, userId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const [post] = await tx.select({ supprimeLe: content.supprimeLe }).from(content)
        .where(and(eq(content.id, id), eq(content.userId, userId), isNotNull(content.supprimeLe))).for("update");
      if (!post?.supprimeLe) return false;
      await tx.update(content).set({ supprimeLe: null, updatedAt: new Date() } as any)
        .where(and(eq(content.id, id), eq(content.userId, userId)));
      await tx.update(tasks).set({ archivedAt: null } as any)
        .where(and(eq(tasks.userId, userId), eq(tasks.contentId, id), eq(tasks.completed, false), eq(tasks.archivedAt, post.supprimeLe)));
      return true;
    });
  }

  async getCorbeille(userId: string, depuis: Date): Promise<Content[]> {
    return await db.select().from(content)
      .where(and(eq(content.userId, userId), isNotNull(content.supprimeLe), gte(content.supprimeLe, depuis)))
      .orderBy(desc(content.supprimeLe))
      .limit(200);
  }

  async createContent(contentData: InsertContent): Promise<Content> {
    const [newContent] = await db.insert(content).values(contentData).returning();
    return newContent;
  }

  /**
   * Contenu deja issu de cette tache. Sans cette lecture, cliquer deux fois sur Enregistrer
   * creerait deux brouillons identiques dans le calendrier, sans qu'aucun ne sache que
   * l'autre existe.
   */
  async getContentBySourceTask(userId: string, taskId: number): Promise<Content | undefined> {
    const [row] = await db.select().from(content)
      .where(and(eq(content.userId, userId), eq(content.sourceTaskId, taskId), isNull(content.supprimeLe)))
      .limit(1);
    return row;
  }

  async updateContent(id: number, updates: Partial<Content>): Promise<Content> {
    const [updatedContent] = await db.update(content)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(content.id, id))
      .returning();
    return updatedContent;
  }

  // Réception (Fil 3) — voir IStorage pour la doc.
  async upsertContentReception(row: InsertContentReception): Promise<{ inserted: boolean }> {
    // `xmax` est la colonne système qui porte le transaction id ayant VERROUILLÉ/périmé la
    // version de ligne renvoyée : il vaut 0 pour un tuple fraîchement inséré et la
    // transaction courante pour un tuple mis à jour par la branche ON CONFLICT. C'est la
    // seule façon, en un aller-retour, de distinguer une insertion d'une mise à jour —
    // un SELECT préalable serait à la fois plus lent et sujet à une course.
    const [result] = await db.insert(contentReception).values(row)
      .onConflictDoUpdate({
        target: [contentReception.contentId, contentReception.platform, contentReception.measuredAt],
        set: {
          saves: row.saves, shares: row.shares, comments: row.comments, reach: row.reach,
          sentimentScore: row.sentimentScore, receivedVsIntentScore: row.receivedVsIntentScore,
          confidence: row.confidence, rationale: row.rationale, source: row.source,
        },
      })
      .returning({ inserted: sql<boolean>`(xmax = 0)` });
    // node-postgres décode un `bool` en booléen JS ; la normalisation couvre le cas où un
    // futur driver renverrait la forme textuelle de Postgres ('t'/'f') plutôt qu'un booléen.
    const raw = result?.inserted as unknown;
    return { inserted: raw === true || raw === "t" || raw === "true" };
  }

  async getContentReception(contentId: number, userId: string): Promise<ContentReception[]> {
    // Le filtre d'ownership vit ICI, pas seulement chez les appelants : `content_reception`
    // ne porte pas de `user_id`, il se déduit du contenu. Les deux appelants actuels
    // vérifient déjà en amont — ce filtre est là pour le troisième, celui qui oubliera.
    const rows = await db.select({ reception: contentReception })
      .from(contentReception)
      .innerJoin(content, eq(contentReception.contentId, content.id))
      .where(and(eq(contentReception.contentId, contentId), eq(content.userId, userId)))
      .orderBy(desc(contentReception.measuredAt));
    return rows.map((r) => r.reception);
  }

  // Attribution multi-touch (Fil 3) — voir IStorage pour la doctrine.
  async createBrandConversion(conversion: {
    projectId: number;
    convertedAt: Date;
    attributionWindowDays: number;
    conversionType?: string | null;
    value?: number | null;
  }): Promise<BrandConversion> {
    const [row] = await db.insert(brandConversions).values({
      projectId: conversion.projectId,
      convertedAt: conversion.convertedAt,
      attributionWindowDays: conversion.attributionWindowDays,
      conversionType: conversion.conversionType ?? null,
      value: conversion.value ?? null,
    }).returning();
    return row;
  }

  async getBrandConversion(id: number): Promise<BrandConversion | undefined> {
    const [row] = await db.select().from(brandConversions).where(eq(brandConversions.id, id));
    return row;
  }

  async getBrandConversionsWithCredits(projectId: number): Promise<BrandConversionWithCredits[]> {
    const conversions = await db.select().from(brandConversions)
      .where(eq(brandConversions.projectId, projectId))
      .orderBy(desc(brandConversions.convertedAt));
    if (conversions.length === 0) return [];

    const ids = conversions.map((c) => c.id);
    const attributions = await db.select().from(conversionAttributions)
      .where(inArray(conversionAttributions.conversionId, ids));

    // Le TITRE des contenus crédités est résolu ICI, pas à l'écran : les ids sont tous
    // connus, la recherche est donc bornée. L'écran les lisait dans `/api/content`, plafonné
    // aux 50 contenus les plus récents — et affichait « Contenu supprimé depuis » sur des
    // contenus bien vivants. Voir services/attribution/credits-view.ts.
    const contentIds = Array.from(new Set(attributions.map((a) => a.contentId)));
    const titres = contentIds.length > 0
      ? await db.select({ id: content.id, title: content.title })
          .from(content).where(inArray(content.id, contentIds))
      : [];
    const titreParContenu = new Map(titres.map((t) => [t.id, t.title]));

    return assembleConversionsWithCredits(conversions, attributions, titreParContenu);
  }

  async getConversionAttributions(conversionId: number): Promise<ConversionAttribution[]> {
    return await db.select().from(conversionAttributions)
      .where(eq(conversionAttributions.conversionId, conversionId));
  }

  async getContentCandidatesForProject(
    projectId: number,
  ): Promise<Array<{ id: number; projectId: number; publishedAt: Date | null }>> {
    const rows = await db.select({
      id: content.id,
      projectId: content.projectId,
      publishedAt: content.publishedAt,
    }).from(content).where(eq(content.projectId, projectId));
    // Le filtre ci-dessus garantit projectId === projectId (jamais null) pour chaque ligne.
    return rows.map((r) => ({ id: r.id, projectId: r.projectId as number, publishedAt: r.publishedAt }));
  }

  async replaceConversionAttributions(
    conversionId: number,
    lines: Array<{ contentId: number; creditWeight: number }>,
  ): Promise<ConversionAttribution[]> {
    // Supprimer puis insérer dans LA MÊME transaction : c'est ce qui rend le rejeu
    // idempotent (jamais deux générations mélangées) et sûr (jamais zéro ligne en cas
    // d'échec à mi-chemin — soit tout l'ancien est retiré ET le nouveau posé, soit rien).
    return await db.transaction(async (tx) => {
      await tx.delete(conversionAttributions).where(eq(conversionAttributions.conversionId, conversionId));
      if (lines.length === 0) return [];
      return await tx.insert(conversionAttributions).values(
        lines.map((l) => ({ conversionId, contentId: l.contentId, creditWeight: l.creditWeight })),
      ).returning();
    });
  }

  // Boucle de retour vers 3A — voir IStorage pour la doc.
  async getConversionCreditSumForContent(contentId: number): Promise<number | null> {
    const [row] = await db.select({
      // `sum()` SANS `coalesce` : sur zéro ligne d'attribution Postgres renvoie NULL, et
      // c'est exactement ce qu'on veut dire (NON MESURÉ). Un `coalesce(..., 0)` fabriquerait
      // ici un zéro MESURÉ à partir d'une absence — voir la démonstration complète dans
      // services/attribution/credit-sum.ts.
      sum: sql<string | null>`sum(${conversionAttributions.creditWeight})`,
    }).from(conversionAttributions).where(eq(conversionAttributions.contentId, contentId));
    return creditSumFromAggregate(row?.sum);
  }

  async getContentByStatus(userId: string, status: string, projectId?: number | number[]): Promise<Content[]> {
    const conditions = [eq(content.userId, userId), eq(content.status, status), isNull(content.supprimeLe)];
    if (Array.isArray(projectId)) {
      if (projectId.length === 0) return [];
      conditions.push(inArray(content.projectId, projectId));
    } else if (projectId !== undefined) conditions.push(eq(content.projectId, projectId));
    return await db.select().from(content)
      .where(and(...conditions))
      .orderBy(desc(content.createdAt));
  }

  async deleteContent(id: number): Promise<void> {
    // Envoyé par Naya à Metricool, pas encore publié : jamais supprimé avant d'être retiré de
    // Metricool (sinon il partirait quand même). Il va à la corbeille ; le rattrapage de l'envoi
    // le retire (spec 2026-12-21-metricool-envoi § 4).
    const [envoye] = await db.select({ userId: content.userId }).from(content)
      .where(and(eq(content.id, id), isNotNull(content.metricoolRef), sql`coalesce(${content.origine}, '') not like 'metricool%'`,
        isNull(content.publishedAt), sql`coalesce(${content.postStatus}, '') <> 'posted'`));
    if (envoye) {
      await this.mettreALaCorbeille(id, envoye.userId);
      return;
    }
    await db.transaction(async (tx) => {
      await this.libererTachesDesContenus(tx, [id]);
      await tx.delete(content).where(eq(content.id, id));
    });
  }

  /**
   * Avant de supprimer des posts : leurs tâches de production NON FAITES partent avec eux
   * (sinon elles resteraient orphelines dans le planning), les tâches faites restent,
   * détachées (`tasks.content_id` est en NO ACTION : sans ça, la suppression échoue).
   * À appeler dans la transaction qui supprime les posts.
   */
  private async libererTachesDesContenus(tx: DbExecutor, contentIds: number[]): Promise<void> {
    if (contentIds.length === 0) return;
    const nonFaites = await tx.select({ id: tasks.id }).from(tasks)
      .where(and(inArray(tasks.contentId, contentIds), eq(tasks.completed, false)));
    const ids = nonFaites.map((t) => t.id);
    if (ids.length > 0) {
      await this.clearTaskReferences(tx, ids);
      await tx.delete(tasks).where(inArray(tasks.id, ids));
    }
    await tx.update(tasks).set({ contentId: null }).where(inArray(tasks.contentId, contentIds));
  }

  /** Tâches reliées à ces posts (`tasks.content_id`), faites ou non, archivées comprises. */
  async getTasksForContents(userId: string, contentIds: number[]): Promise<Task[]> {
    if (contentIds.length === 0) return [];
    return await db.select().from(tasks)
      .where(and(eq(tasks.userId, userId), inArray(tasks.contentId, contentIds)));
  }

  async getPostsEntre(userId: string, debut: Date, fin: Date): Promise<Content[]> {
    return await db.select().from(content).where(and(
      eq(content.userId, userId), gte(content.scheduledFor, debut), lt(content.scheduledFor, fin),
      isNull(content.supprimeLe),
    )).orderBy(content.scheduledFor);
  }

  async getPostsSansDate(userId: string, limite: number): Promise<Content[]> {
    return await db.select().from(content).where(and(
      eq(content.userId, userId), isNull(content.scheduledFor), isNull(content.publishedAt), isNull(content.supprimeLe),
      sql`coalesce(${content.postStatus}, 'pending') not in ('posted', 'posting', 'processing', 'uploading')`,
    )).orderBy(desc(content.id)).limit(limite);
  }

  async getMesuresPublication(userId: string, projectId: number | null, reseau: string, depuis: Date) {
    const rows = await db.select({
      contentId: content.id, publieLe: content.publishedAt, saves: contentReception.saves, shares: contentReception.shares,
      comments: contentReception.comments, reach: contentReception.reach,
    }).from(contentReception)
      .innerJoin(content, eq(contentReception.contentId, content.id))
      .where(and(
        eq(content.userId, userId),
        projectId == null ? isNull(content.projectId) : eq(content.projectId, projectId),
        sql`lower(${content.platform}) = ${reseau.toLowerCase()}`,
        isNotNull(content.publishedAt), gte(content.publishedAt, depuis), isNull(content.supprimeLe),
      ))
      .orderBy(desc(contentReception.measuredAt));
    // Une mesure par post : la plus récente (les lignes arrivent de la plus récente à la plus ancienne).
    const vus = new Set<number>();
    const res: Array<{ contentId: number; publieLe: Date; saves: number | null; shares: number | null; comments: number | null; reach: number | null }> = [];
    for (const r of rows) {
      if (vus.has(r.contentId) || !r.publieLe) continue;
      vus.add(r.contentId);
      res.push({ ...r, publieLe: r.publieLe });
    }
    return res;
  }

  async getTachesAtelier(userId: string, semaine: string): Promise<Task[]> {
    return await db.select().from(tasks).where(and(
      eq(tasks.userId, userId),
      isNull(tasks.archivedAt),
      inArray(tasks.taskType, [TYPE_ATELIER, TYPE_VALIDATION]),
      sql`${tasks.actionData}->>'semaine' = ${semaine}`,
    )).orderBy(tasks.id);
  }

  async ajouterReprises(lignes: InsertRepriseTache[]): Promise<void> {
    if (lignes.length) await db.insert(reprisesTaches).values(lignes);
  }

  async getReprisesNonVues(userId: string, depuis: Date): Promise<RepriseTache[]> {
    return await db.select().from(reprisesTaches)
      .where(and(eq(reprisesTaches.userId, userId), gte(reprisesTaches.createdAt, depuis), isNull(reprisesTaches.vueAt)))
      .orderBy(reprisesTaches.id);
  }

  async getReprise(id: number, userId: string): Promise<RepriseTache | undefined> {
    const [l] = await db.select().from(reprisesTaches).where(and(eq(reprisesTaches.id, id), eq(reprisesTaches.userId, userId)));
    return l;
  }

  async marquerReprisesVues(userId: string): Promise<void> {
    await db.update(reprisesTaches).set({ vueAt: new Date() })
      .where(and(eq(reprisesTaches.userId, userId), isNull(reprisesTaches.vueAt)));
  }

  async marquerRepriseAnnulee(id: number, userId: string): Promise<void> {
    await db.update(reprisesTaches).set({ annuleeAt: new Date() })
      .where(and(eq(reprisesTaches.id, id), eq(reprisesTaches.userId, userId)));
  }

  // ── Auto-publication des posts programmés ────────────────────────────────
  // Renvoie les contenus dont l'heure de publication vient d'être atteinte et
  // qui attendent encore d'être postés (autoPost activé, pas déjà publiés).
  //
  // FENÊTRE DE GRÂCE (sécurité critique) : on ne publie QUE les posts dont
  // l'heure prévue est dans [now - grâce, now]. Un post en retard de plus que
  // la fenêtre (ex. programmé il y a plusieurs jours) n'est JAMAIS auto-publié
  // — sinon le worker « viderait » tout l'arriéré d'un coup. Ces posts restent
  // en attente et devront être republiés/replanifiés manuellement.
  // Réglable via SOCIAL_PUBLISH_GRACE_MINUTES (défaut 120 min). Une story garde sa journée :
  // en retard, elle part encore jusqu'à minuit (Paris), jamais au-delà.
  async getDueScheduledContent(now: Date): Promise<Content[]> {
    const graceMin = parseInt(process.env.SOCIAL_PUBLISH_GRACE_MINUTES || '120', 10);
    const earliest = new Date(now.getTime() - graceMin * 60 * 1000);
    return await db.select().from(content)
      .where(and(
        eq(content.autoPost, true),
        eq(content.postStatus, 'pending'),
        isNull(content.publishedAt),
        // Un post dans la corbeille ne part JAMAIS, même programmé.
        isNull(content.supprimeLe),
        // Un article (chantier D) se copie à la main sur Substack et LinkedIn : jamais publié par le worker.
        sql`coalesce(${content.postFormat}, '') <> 'article'`,
        // « À finir sur le téléphone » (lot 10) : jamais lu comme dû par le worker.
        sql`coalesce(${content.finirSurTelephone}, false) = false`,
        // Un post écrit hors de Naya (Metricool) est publié par Metricool : jamais par Naya.
        sql`coalesce(${content.origine}, '') <> 'metricool'`,
        // Projet qui publie par Metricool (spec 2026-12-21-metricool-envoi) : un seul chemin, jamais le worker.
        sql`not ${sqlParMetricool()}`,
        isNotNull(content.scheduledFor),
        lte(content.scheduledFor, now),
        // Validé par le client pendant la grâce de validation (3 h) : il part quand même.
        or(gte(content.scheduledFor, earliest), sqlStoryDuJour(now), sqlValideDansLaGrace(now)),
        // Validation client (lot 8) : « à valider » ou « refusé » ne part jamais seul.
        sql`not ${sqlBloqueParValidation}`,
      ))
      .orderBy(content.scheduledFor)
      .limit(25);
  }

  /** Contenus dont la vidéo est en cours de traitement (conteneur async à finaliser). */
  async getProcessingContent(): Promise<Content[]> {
    return await db.select().from(content)
      .where(and(
        eq(content.postStatus, 'processing'),
        isNotNull(content.providerContainerId),
      ))
      .limit(25);
  }

  // Claim atomique : passe pending → posting une seule fois. Renvoie false si
  // un autre passage du worker a déjà pris ce contenu (anti double-publication).
  // autoPost=true est revérifié ici : si l'utilisatrice refuse un post après la lecture
  // des contenus échus mais avant le claim, le refus (autoPost=false) doit gagner la course.
  // Validation client (lot 8) : un post « à valider » ou « refusé » n'est jamais réclamé, sauf
  // `malgreValidation` (« Publier maintenant », geste explicite de l'utilisatrice).
  async claimContentForPosting(id: number, opts?: { malgreValidation?: boolean }): Promise<boolean> {
    const claimed = await db.update(content)
      .set({ postStatus: 'posting', updatedAt: new Date() })
      .where(and(eq(content.id, id), eq(content.postStatus, 'pending'), eq(content.autoPost, true), isNull(content.supprimeLe),
        // « À finir sur le téléphone » (lot 10) : jamais publié par le worker.
        sql`coalesce(${content.finirSurTelephone}, false) = false`,
        // Un article (chantier D) : copié à la main, jamais publié par le worker.
        sql`coalesce(${content.postFormat}, '') <> 'article'`,
        // Un post écrit hors de Naya (Metricool) : jamais réclamé, même sur « Publier maintenant ».
        sql`coalesce(${content.origine}, '') <> 'metricool'`,
        // Projet qui publie par Metricool : jamais réclamé par le worker, même sur « Publier maintenant ».
        sql`not ${sqlParMetricool()}`,
        opts?.malgreValidation ? undefined : sql`not ${sqlBloqueParValidation}`))
      .returning({ id: content.id });
    return claimed.length > 0;
  }

  async deleteAllCampaignContent(campaignId: number): Promise<number> {
    return this.supprimerContenusEtLeursTaches(eq(content.campaignId, campaignId));
  }

  /** Supprime les posts ciblés et, avant eux, leurs tâches de production non faites. */
  private async supprimerContenusEtLeursTaches(portee: SQL): Promise<number> {
    return db.transaction(async (tx) => {
      const cibles = await tx.select({ id: content.id }).from(content).where(portee);
      if (cibles.length === 0) return 0;
      const ids = cibles.map((c) => c.id);
      await this.libererTachesDesContenus(tx, ids);
      const deleted = await tx.delete(content).where(inArray(content.id, ids)).returning({ id: content.id });
      return deleted.length;
    });
  }

  // Supprime ces seuls contenus, et seulement s'ils appartiennent bien à la campagne (et à
  // l'utilisatrice si fournie). Les conditions de garde (idée brute, jamais touchée) sont
  // REDITES en SQL (`contenuBrut`) : entre la lecture de la route et ici, elle a pu écrire
  // dessus, ou le publieur prendre le post. Les posts partants sont
  // verrouillés ; leurs tâches de production non faites sont supprimées, les faites
  // détachées (`tasks.content_id` en NO ACTION) ; puis les posts sont supprimés, en une
  // transaction. Rend le nombre réellement supprimé.
  async deleteCampaignContentItems(campaignId: number, ids: number[], userId?: string): Promise<number> {
    if (ids.length === 0) return 0;
    return db.transaction(async (tx) => {
      const portee = and(
        eq(content.campaignId, campaignId),
        ...(userId ? [eq(content.userId, userId)] : []),
        inArray(content.id, ids),
        contenuBrut(),
      );
      const partants = await tx.select({ id: content.id }).from(content).where(portee).for("update");
      if (partants.length === 0) return 0;
      const idsPartants = partants.map((c) => c.id);
      await this.libererTachesDesContenus(tx, idsPartants);
      const deleted = await tx.delete(content).where(and(
        eq(content.campaignId, campaignId),
        ...(userId ? [eq(content.userId, userId)] : []),
        inArray(content.id, idsPartants),
        contenuBrut(),
      )).returning({ id: content.id });
      return deleted.length;
    });
  }

  // ─── Prospection Campaign operations ─────────────────────────────────────────
  async getProspectionCampaigns(userId: string): Promise<ProspectionCampaign[]> {
    return await db.select().from(prospectionCampaigns)
      .where(eq(prospectionCampaigns.userId, userId))
      .orderBy(desc(prospectionCampaigns.createdAt));
  }

  async getProspectionCampaign(id: number): Promise<ProspectionCampaign | null> {
    const [c] = await db.select().from(prospectionCampaigns).where(eq(prospectionCampaigns.id, id));
    return c || null;
  }

  async createProspectionCampaign(campaign: InsertProspectionCampaign): Promise<ProspectionCampaign> {
    const [c] = await db.insert(prospectionCampaigns).values(campaign).returning();
    return c;
  }

  async updateProspectionCampaign(id: number, userId: string, updates: Partial<ProspectionCampaign>): Promise<ProspectionCampaign | null> {
    const [c] = await db.update(prospectionCampaigns)
      .set({ ...updates, updatedAt: new Date() })
      .where(and(eq(prospectionCampaigns.id, id), eq(prospectionCampaigns.userId, userId)))
      .returning();
    return c || null;
  }

  // Suppression d'une campagne de prospection AVEC cascade (les FK n'ont pas ON DELETE CASCADE) :
  // - prospects : ARCHIVÉS (soft-delete réversible) + détachés de la campagne
  // - séquences (steps + états d'enrôlement) : supprimées
  // - tracking de coûts : campaign_id remis à NULL (historique préservé)
  // - campagne marketing liée : lien remis à NULL
  // Le tout dans une transaction pour rester cohérent.
  //
  // `executor` : optionnel, pour l'appelant qui tient DÉJÀ une transaction ouverte
  // (ex. `rejeterCampagne`, `server/services/campaign-reject/rejeter.ts`, qui doit
  // supprimer la campagne de prospection liée DANS LA MÊME transaction que le reste
  // du rejet — sinon une panne à mi-chemin laisserait l'un validé sans l'autre).
  // Ouvrir ICI une seconde `db.transaction` imbriquerait deux transactions, ce que le
  // pool de connexions ne gère pas comme l'atomicité voulue. Même motif que
  // `jaEnTransaction` dans `services/result-capture/observation-writer.ts` : quand un
  // exécuteur est fourni, le corps de la cascade s'exécute dedans, sans rien ouvrir de
  // nouveau ; sans exécuteur (tous les appelants existants, dont `deleteCampaign`
  // ci-dessous), le comportement est EXACTEMENT celui d'avant — une transaction
  // dédiée, ouverte ici.
  async deleteProspectionCampaign(id: number, userId: string, executor?: DbExecutor): Promise<void> {
    const lecteur = executor ?? db;
    const [owned] = await lecteur.select({ id: prospectionCampaigns.id }).from(prospectionCampaigns)
      .where(and(eq(prospectionCampaigns.id, id), eq(prospectionCampaigns.userId, userId)));
    if (!owned) return; // inexistante ou pas au user → no-op

    const cascade = async (tx: DbExecutor) => {
      // Prospects : archiver (réversible) + détacher pour lever la FK
      await tx.update(leads)
        .set({ archivedAt: new Date(), prospectionCampaignId: null, updatedAt: new Date() })
        .where(and(eq(leads.prospectionCampaignId, id), eq(leads.userId, userId)));
      // Séquences liées à la campagne. Les désinscrits passent d'abord sur « ne plus contacter » :
      // leur ligne `unsubscribed` est la seule trace de la désinscription.
      await bloquerDesinscritsAvantSuppression(tx, eq(leadSequenceState.campaignId, id));
      await tx.delete(leadSequenceState).where(eq(leadSequenceState.campaignId, id));
      // Réservations d'envoi de cette campagne (FK campaign_id, pas de cascade)
      await tx.delete(outreachStepSends).where(eq(outreachStepSends.campaignId, id));
      // Messages générés par step (FK step_id → campaign_sequence_steps.id, pas de cascade) :
      // purger AVANT de supprimer les steps pour éviter une violation FK.
      const stepIds = (
        await tx.select({ id: campaignSequenceSteps.id })
          .from(campaignSequenceSteps)
          .where(eq(campaignSequenceSteps.campaignId, id))
      ).map((r) => r.id);
      if (stepIds.length > 0) {
        await tx.delete(leadStepMessages).where(inArray(leadStepMessages.stepId, stepIds));
      }
      await tx.delete(campaignSequenceSteps).where(eq(campaignSequenceSteps.campaignId, id));
      // Tracking de coûts : conserver la ligne, retirer la référence
      await tx.update(prospectionUsage).set({ campaignId: null }).where(eq(prospectionUsage.campaignId, id));
      // Campagne marketing qui pointait vers cette prospection : délier
      await tx.update(campaigns).set({ linkedProspectionCampaignId: null } as any)
        .where(eq((campaigns as any).linkedProspectionCampaignId, id));
      // Tâche « Valider les messages préparés par Naya — n prospects (campagne) » encore ouverte :
      // rangée (réversible), sinon elle resterait au planning d'une campagne qui n'existe plus
      // (la synchronisation du matin ne parcourt que les campagnes existantes). Type en dur :
      // TYPE_TACHE_VALIDATION (prospection-verification.ts) importe ce module.
      await tx.update(tasks).set({ archivedAt: new Date() } as any)
        .where(and(
          eq(tasks.userId, userId),
          eq(tasks.taskType, "prospection_validation"),
          eq(tasks.completed, false),
          isNull(tasks.archivedAt),
          sql`${tasks.actionData}->>'prospectionCampaignId' = ${String(id)}`,
        ));
      // Enfin, la campagne elle-même
      await tx.delete(prospectionCampaigns)
        .where(and(eq(prospectionCampaigns.id, id), eq(prospectionCampaigns.userId, userId)));
    };

    if (executor) {
      await cascade(executor);
    } else {
      await db.transaction(cascade);
    }
  }

  // ─── Séquences de prospection ──────────────────────────────────────────────

  async getSequenceSteps(campaignId: number): Promise<CampaignSequenceStep[]> {
    return await db.select().from(campaignSequenceSteps)
      .where(eq(campaignSequenceSteps.campaignId, campaignId))
      .orderBy(campaignSequenceSteps.stepOrder);
  }

  async replaceSequenceSteps(
    campaignId: number,
    userId: string,
    steps: Array<{ stepOrder: number; channel: string; delayDays: number; subjectTemplate?: string | null; bodyTemplate?: string | null; intention?: string | null; condition?: string; role?: string | null }>,
  ): Promise<CampaignSequenceStep[]> {
    // Fetch old step IDs and purge dependent leadStepMessages before deletion
    const oldStepIds = (
      await db.select({ id: campaignSequenceSteps.id })
        .from(campaignSequenceSteps)
        .where(eq(campaignSequenceSteps.campaignId, campaignId))
    ).map((r) => r.id);
    if (oldStepIds.length > 0) {
      await db.delete(leadStepMessages).where(inArray(leadStepMessages.stepId, oldStepIds));
    }

    await db.delete(campaignSequenceSteps).where(eq(campaignSequenceSteps.campaignId, campaignId));
    if (steps.length === 0) return [];
    const rows = await db.insert(campaignSequenceSteps).values(
      steps.map(s => ({
        campaignId,
        userId,
        stepOrder: s.stepOrder,
        channel: s.channel,
        delayDays: s.delayDays,
        subjectTemplate: s.subjectTemplate ?? null,
        bodyTemplate: s.bodyTemplate ?? null,
        intention: s.intention ?? null,
        condition: s.condition ?? "always",
        role: s.role ?? null,
      })),
    ).returning();
    return rows;
  }

  // Plan de séquence multicanal généré par l'IA (canal intelligent + branches conditionnelles).
  // Remplace toute la séquence existante — pas de bodyTemplate/subjectTemplate : le texte réel
  // est généré sur-mesure par prospect (voir leadStepMessages).
  async saveSequencePlan(campaignId: number, userId: string, plan: { steps: { channel: string; delayDays: number; intention: string; condition: string; role?: string | null }[] }): Promise<void> {
    // Fetch old step IDs and purge dependent leadStepMessages before deletion
    const oldStepIds = (
      await db.select({ id: campaignSequenceSteps.id })
        .from(campaignSequenceSteps)
        .where(eq(campaignSequenceSteps.campaignId, campaignId))
    ).map((r) => r.id);
    if (oldStepIds.length > 0) {
      await db.delete(leadStepMessages).where(inArray(leadStepMessages.stepId, oldStepIds));
    }

    await db.delete(campaignSequenceSteps).where(eq(campaignSequenceSteps.campaignId, campaignId));
    if (plan.steps.length === 0) return;
    await db.insert(campaignSequenceSteps).values(plan.steps.map((s, i) => ({
      campaignId, userId, stepOrder: i + 1,
      channel: s.channel, delayDays: s.delayDays, intention: s.intention, condition: s.condition,
      role: s.role ?? null,
      bodyTemplate: null, subjectTemplate: null, isActive: true,
    })));
  }

  async getLeadSequenceState(leadId: number): Promise<LeadSequenceState | undefined> {
    const [s] = await db.select().from(leadSequenceState).where(eq(leadSequenceState.leadId, leadId));
    return s;
  }

  // Étapes réservées / envoyées / en brouillon de ce prospect (suivi du prospect).
  async getStepSendsForLead(leadId: number): Promise<OutreachStepSend[]> {
    return db.select().from(outreachStepSends).where(eq(outreachStepSends.leadId, leadId)).orderBy(outreachStepSends.stepOrder);
  }

  /** Étapes d'une campagne déjà parties, ou en train de partir, vers ces personnes. */
  async getEnvoisEtapes(leadIds: number[], campaignId: number): Promise<{ leadId: number; stepOrder: number }[]> {
    if (!leadIds.length) return [];
    return db.select({ leadId: outreachStepSends.leadId, stepOrder: outreachStepSends.stepOrder }).from(outreachStepSends)
      .where(and(inArray(outreachStepSends.leadId, leadIds), eq(outreachStepSends.campaignId, campaignId), ne(outreachStepSends.status, "draft")));
  }

  // État d'enrôlement groupé par campagne — sert la sélection manuelle (badge de statut par
  // prospect dans ProspectsTab) sans faire un aller-retour par lead.
  async getEnrollmentsByCampaign(campaignId: number): Promise<{ leadId: number; status: string }[]> {
    return await db.select({ leadId: leadSequenceState.leadId, status: leadSequenceState.status })
      .from(leadSequenceState)
      .where(eq(leadSequenceState.campaignId, campaignId));
  }

  async enrollLead(leadId: number, campaignId: number, userId: string, opts?: { salveId: number; nextRunAt: Date }): Promise<LeadSequenceState | null> {
    // Un prospect test (mode test) ne reçoit que sa première touche : jamais de séquence.
    const [cible] = await db.select({ tags: leads.tags }).from(leads).where(eq(leads.id, leadId));
    if (estLeadTest(cible)) return null;
    const steps = await this.getSequenceSteps(campaignId);
    if (steps.length === 0) return null; // pas de séquence définie → rien à enrôler
    // Un désinscrit ne rentre plus jamais en séquence, ni par une relance de campagne,
    // ni par une autre fiche portant la même adresse.
    if (await this.isLeadUnsubscribed(leadId, userId)) return null;
    const firstDelayDays = steps[0].delayDays || 0;
    const nextRunAt = new Date((opts?.nextRunAt.getTime() ?? Date.now()) + firstDelayDays * 86400000);

    const existing = await this.getLeadSequenceState(leadId);
    if (existing) {
      // Reprise : un brouillon LinkedIn jamais envoyé n'est pas une étape faite. Sa réservation
      // ferait passer le premier message pour parti et la relance arriverait sans lui.
      await this.deleteLinkedInDraftsForLead(leadId, userId);
      await db.delete(outreachStepSends).where(and(eq(outreachStepSends.leadId, leadId), eq(outreachStepSends.status, "draft")));
    }
    // Nouveau départ : le compteur « message trop proche » et sa raison d'arrêt aussi.
    await this.setLeadSequenceGuard(leadId, null);
    // Nouveau départ : le public de la campagne sera revérifié (autre campagne possible).
    await db.update(leads).set({ relationVerifieeAt: null, exclusionRaison: null, updatedAt: new Date() }).where(eq(leads.id, leadId));
    const values = {
      leadId, campaignId, userId,
      status: "active", currentStep: 0, nextRunAt,
      // Reprise : les délais repartent de maintenant, pas de la première entrée en séquence,
      // sinon une relance en retard partirait dans la minute.
      lastStepSentAt: null, delayAnchorAt: existing ? new Date() : null, repliedAt: null,
      // Décision explicite (revue post-commit f17af17, mineur) : un enrôlement (y compris
      // une RELANCE de campagne) est un vrai nouveau départ — currentStep, nextRunAt et
      // repliedAt sont déjà remis à zéro ci-dessus. Un lead ABANDONNÉ (status:"failed" après
      // 5 échecs LinkedIn consécutifs) puis ré-enrôlé garderait sinon son compteur d'échecs :
      // le tout premier échec de la relance déclencherait un abandon IMMÉDIAT (silencieux,
      // sans nouvelle chance). Remis à 0 pour la même raison que le reste de cette ligne.
      linkedinConsecutiveFailures: 0,
      // Sans salve (reprise à la main), le prospect reste compté dans celle où il est parti.
      ...(opts ? { salveId: opts.salveId } : {}),
    };
    if (existing) {
      const [updated] = await db.update(leadSequenceState)
        .set({ ...values, updatedAt: new Date() })
        .where(eq(leadSequenceState.leadId, leadId)).returning();
      return updated || null;
    }
    const [created] = await db.insert(leadSequenceState).values(values).returning();
    return created || null;
  }

  async creerSalve(userId: string, campaignId: number, parJour: number): Promise<ProspectionSalve> {
    const [salve] = await db.insert(prospectionSalves).values({ userId, campaignId, parJour }).returning();
    return salve;
  }

  async supprimerSalve(id: number, userId: string): Promise<void> {
    await db.delete(prospectionSalves).where(and(eq(prospectionSalves.id, id), eq(prospectionSalves.userId, userId)));
  }

  async salvesDeCampagne(campaignId: number, userId: string): Promise<{ salve: ProspectionSalve; etats: LeadSequenceState[] }[]> {
    const salves = await db.select().from(prospectionSalves)
      .where(and(eq(prospectionSalves.campaignId, campaignId), eq(prospectionSalves.userId, userId)))
      .orderBy(desc(prospectionSalves.id));
    if (salves.length === 0) return [];
    const etats = await db.select().from(leadSequenceState)
      .where(inArray(leadSequenceState.salveId, salves.map((s) => s.id)));
    return salves.map((salve) => ({ salve, etats: etats.filter((e) => e.salveId === salve.id) }));
  }

  async sequencesEnCoursDeSalve(id: number, userId: string): Promise<number[]> {
    const rows = await db.select({ leadId: leadSequenceState.leadId }).from(leadSequenceState)
      .where(and(
        eq(leadSequenceState.salveId, id),
        eq(leadSequenceState.userId, userId),
        inArray(leadSequenceState.status, ["active", "awaiting_linkedin"]),
      ));
    return rows.map((r) => r.leadId);
  }

  async adresseDeVraiProspect(userId: string, emailNormalise: string): Promise<boolean> {
    // Même normalisation que leadContacteParEmail (rattachement des réponses).
    const [l] = await db.select({ id: leads.id }).from(leads)
      .where(and(
        eq(leads.userId, userId),
        sql`lower(regexp_replace(${leads.email}, '\\s', '', 'g')) = ${emailNormalise}`,
        sql`not (coalesce(${leads.tags}, '{}'::text[]) @> array[${TAG_LEAD_TEST}]::text[])`,
      ))
      .limit(1);
    return !!l;
  }

  async compterLeadsTestDepuis(userId: string, depuis: Date): Promise<number> {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(leads)
      .where(and(
        eq(leads.userId, userId),
        sql`${leads.tags} @> array[${TAG_LEAD_TEST}]::text[]`,
        gte(leads.createdAt, depuis),
      ));
    return Number(r?.n ?? 0);
  }

  async terminerSequenceTest(leadId: number, campaignId: number, userId: string, at: Date): Promise<void> {
    // `completed` + nextRunAt nul : getDueEnrollments (status = active) ne le voit jamais, et
    // l'enrôlement groupé ne ré-enrôle jamais un état terminé.
    await db.insert(leadSequenceState).values({
      leadId, campaignId, userId, status: "completed", currentStep: 1, nextRunAt: null,
      lastStepSentAt: at, delayAnchorAt: null, repliedAt: null,
    }).onConflictDoNothing();
  }

  async updateLeadSequenceState(leadId: number, updates: Partial<LeadSequenceState>): Promise<LeadSequenceState | null> {
    // Une désinscription est définitive : aucune écriture (pause, réponse, rebond, worker)
    // ne fait ressortir un prospect de cet état. Une réponse (`stopped_replied`) non plus :
    // le worker qui finit un envoi pendant l'arrivée du webhook ne la ressuscite pas.
    const [updated] = await db.update(leadSequenceState)
      .set({ ...updates, updatedAt: new Date() })
      .where(and(
        eq(leadSequenceState.leadId, leadId),
        notInArray(leadSequenceState.status, statutsNonEcrasables(updates.status)),
      )).returning();
    return updated || null;
  }

  async restaurerEtatSequence(
    leadId: number, etat: EtatAvantReponse, opts: { libererBrouillonEtape?: number } = {},
  ): Promise<LeadSequenceState | null> {
    // « Ce n'était pas une vraie réponse » : SEUL chemin qui fait sortir de stopped_replied.
    const date = (v: unknown) => (v ? new Date(v as any) : null);
    return db.transaction(async (tx) => {
      const [updated] = await tx.update(leadSequenceState)
        .set({
          status: etat.status, currentStep: etat.currentStep,
          nextRunAt: date(etat.nextRunAt), delayAnchorAt: date(etat.delayAnchorAt),
          repliedAt: null, updatedAt: new Date(),
        })
        .where(and(eq(leadSequenceState.leadId, leadId), eq(leadSequenceState.status, "stopped_replied")))
        .returning();
      if (!updated) return null;
      // R13 : le brouillon LinkedIn attendu a été supprimé par l'ingestion. On libère sa
      // réservation pour que le worker le régénère — UNIQUEMENT une réservation « draft »
      // (jamais un envoi réel « sent » ni une réservation « claimed » en vol).
      if (opts.libererBrouillonEtape != null) {
        await tx.delete(outreachStepSends).where(and(
          eq(outreachStepSends.leadId, leadId),
          eq(outreachStepSends.campaignId, updated.campaignId),
          eq(outreachStepSends.stepOrder, opts.libererBrouillonEtape),
          eq(outreachStepSends.status, "draft"),
        ));
      }
      return updated;
    });
  }

  async annulerReponseOutreach(leadId: number, repondueLe: Date): Promise<number> {
    const rows = await db.update(outreachMessages).set({ responseReceived: false, responseDate: null })
      .where(and(
        eq(outreachMessages.leadId, leadId),
        eq(outreachMessages.responseReceived, true),
        eq(outreachMessages.responseDate, repondueLe),
      ))
      .returning({ id: outreachMessages.id });
    return rows.length;
  }

  async getDueEnrollments(now: Date, limit: number = 50): Promise<LeadSequenceState[]> {
    // La campagne doit être ACTIVE : « En pause » et « Terminée » n'envoient plus rien.
    // L'état des prospects n'est pas touché — à la reprise, chacun repart où il en était.
    const rows = await db.select({ state: leadSequenceState }).from(leadSequenceState)
      .innerJoin(prospectionCampaigns, eq(prospectionCampaigns.id, leadSequenceState.campaignId))
      .where(and(
        eq(leadSequenceState.status, "active"),
        eq(prospectionCampaigns.status, "active"),
        isNotNull(leadSequenceState.nextRunAt),
        lte(leadSequenceState.nextRunAt, now),
      ))
      .orderBy(leadSequenceState.nextRunAt)
      .limit(limit);
    return rows.map((r) => r.state);
  }

  async getLeadStepMessage(leadId: number, stepId: number): Promise<LeadStepMessage | undefined> {
    const [row] = await db.select().from(leadStepMessages)
      .where(and(eq(leadStepMessages.leadId, leadId), eq(leadStepMessages.stepId, stepId)));
    return row;
  }

  /** Les messages écrits d'avance de ces prospects, toutes étapes. L'appelant a vérifié qu'ils sont à l'utilisatrice. */
  async getMessagesEcrits(leadIds: number[]): Promise<LeadStepMessage[]> {
    return leadIds.length ? db.select().from(leadStepMessages).where(inArray(leadStepMessages.leadId, leadIds)) : [];
  }

  async upsertLeadStepMessage(row: InsertLeadStepMessage): Promise<void> {
    await db.insert(leadStepMessages).values(row)
      .onConflictDoUpdate({
        target: [leadStepMessages.leadId, leadStepMessages.stepId],
        set: {
          subject: row.subject ?? null, body: row.body!, edited: row.edited ?? false,
          qualite: row.qualite ?? "ok", defauts: row.defauts ?? null, generatedAt: new Date(),
        },
      });
  }

  async deleteLeadStepMessage(leadId: number, stepId: number): Promise<void> {
    await db.delete(leadStepMessages)
      .where(and(eq(leadStepMessages.leadId, leadId), eq(leadStepMessages.stepId, stepId)));
  }

  async purgeUneditedLeadStepMessages(leadId: number): Promise<void> {
    await db.delete(leadStepMessages)
      .where(and(eq(leadStepMessages.leadId, leadId), eq(leadStepMessages.edited, false)));
  }

  async getProjectProofs(userId: string, projectId: number, status?: string): Promise<ProjectProof[]> {
    const conds = [eq(projectProofs.userId, userId), eq(projectProofs.projectId, projectId)];
    if (status) conds.push(eq(projectProofs.status, status));
    return db.select().from(projectProofs).where(and(...conds)).orderBy(desc(projectProofs.updatedAt));
  }

  async getProjectProof(id: number, userId: string): Promise<ProjectProof | undefined> {
    const [row] = await db.select().from(projectProofs)
      .where(and(eq(projectProofs.id, id), eq(projectProofs.userId, userId)));
    return row;
  }

  async createProjectProof(row: InsertProjectProof): Promise<ProjectProof> {
    const [created] = await db.insert(projectProofs).values(row).returning();
    return created;
  }

  async updateProjectProof(id: number, userId: string, patch: Partial<InsertProjectProof>): Promise<ProjectProof | null> {
    const { id: _i, userId: _u, projectId: _p, createdAt: _c, ...rest } = patch as any;
    const [row] = await db.update(projectProofs).set({ ...rest, updatedAt: new Date() })
      .where(and(eq(projectProofs.id, id), eq(projectProofs.userId, userId))).returning();
    return row ?? null;
  }

  async deleteProjectProof(id: number, userId: string): Promise<boolean> {
    const res = await db.delete(projectProofs)
      .where(and(eq(projectProofs.id, id), eq(projectProofs.userId, userId)));
    return (res.rowCount ?? 0) > 0;
  }

  async addMessageFeedback(row: InsertProspectionMessageFeedback): Promise<ProspectionMessageFeedback> {
    const [created] = await db.insert(prospectionMessageFeedback).values(row).returning();
    return created;
  }

  async getMessageFeedback(userId: string, projectId: number | null, opts: { role?: string; limit?: number; sinceId?: number } = {}): Promise<ProspectionMessageFeedback[]> {
    const conds: SQL[] = [eq(prospectionMessageFeedback.userId, userId)];
    conds.push(projectId == null ? isNull(prospectionMessageFeedback.projectId) : eq(prospectionMessageFeedback.projectId, projectId));
    if (opts.role) conds.push(eq(prospectionMessageFeedback.role, opts.role));
    if (opts.sinceId != null) conds.push(gt(prospectionMessageFeedback.id, opts.sinceId));
    return db.select().from(prospectionMessageFeedback).where(and(...conds))
      .orderBy(desc(prospectionMessageFeedback.id)).limit(opts.limit ?? 200);
  }

  async markFeedbackReplied(userId: string, leadId: number): Promise<void> {
    await db.update(prospectionMessageFeedback).set({ aRepondu: true })
      .where(and(eq(prospectionMessageFeedback.userId, userId), eq(prospectionMessageFeedback.leadId, leadId)));
  }

  async ensureRoutine(row: InsertRoutine): Promise<Routine> {
    await db.insert(routines).values(row).onConflictDoNothing();
    const [r] = await db.select().from(routines)
      .where(and(eq(routines.userId, row.userId), eq(routines.kind, row.kind), eq(routines.cibleCle, row.cibleCle)));
    return r;
  }

  async getRoutineByCible(userId: string, kind: string, cibleCle: string): Promise<Routine | undefined> {
    const [r] = await db.select().from(routines)
      .where(and(eq(routines.userId, userId), eq(routines.kind, kind), eq(routines.cibleCle, cibleCle)));
    return r;
  }

  async updateRoutine(id: number, userId: string, patch: Partial<InsertRoutine>): Promise<Routine | null> {
    const { id: _i, userId: _u, kind: _k, cible: _c, cibleCle: _cc, createdAt: _cr, ...rest } = patch as any;
    const [r] = await db.update(routines).set({ ...rest, updatedAt: new Date() })
      .where(and(eq(routines.id, id), eq(routines.userId, userId))).returning();
    return r ?? null;
  }

  async getDueRoutines(now: Date, limit: number): Promise<Routine[]> {
    return db.select().from(routines)
      .where(and(eq(routines.actif, true), isNotNull(routines.prochainPassage), lte(routines.prochainPassage, now)))
      .orderBy(routines.prochainPassage).limit(limit);
  }

  async claimRoutine(id: number, attendu: Date | null, prochain: Date): Promise<boolean> {
    const cond = attendu ? eq(routines.prochainPassage, attendu) : isNull(routines.prochainPassage);
    // `actif` revérifié : une mise en pause juste avant le passage est respectée.
    const res = await db.update(routines).set({ prochainPassage: prochain, updatedAt: new Date() })
      .where(and(eq(routines.id, id), eq(routines.actif, true), cond));
    return (res.rowCount ?? 0) > 0;
  }

  async prendreRoutine(id: number): Promise<boolean> {
    const perime = new Date(Date.now() - 30 * 60_000);
    const res = await db.update(routines).set({ enCoursDepuis: new Date() })
      .where(and(eq(routines.id, id), or(isNull(routines.enCoursDepuis), lt(routines.enCoursDepuis, perime))));
    return (res.rowCount ?? 0) > 0;
  }

  async libererRoutine(id: number): Promise<void> {
    await db.update(routines).set({ enCoursDepuis: null }).where(eq(routines.id, id));
  }

  async addRoutineRun(row: InsertRoutineRun): Promise<RoutineRun> {
    const [r] = await db.insert(routineRuns).values(row).returning();
    return r;
  }

  async getRoutineRuns(routineId: number, userId: string, limit: number): Promise<RoutineRun[]> {
    return db.select().from(routineRuns)
      .where(and(eq(routineRuns.routineId, routineId), eq(routineRuns.userId, userId)))
      .orderBy(desc(routineRuns.debut)).limit(limit);
  }

  // ─── Veille élargie ──────────────────────────────────────────────────────────
  async getVeilleItems(userId: string, projectId: number): Promise<VeilleItem[]> {
    return db.select().from(veilleItems)
      .where(and(eq(veilleItems.userId, userId), eq(veilleItems.projectId, projectId)))
      .orderBy(veilleItems.type, veilleItems.id);
  }

  async getVeilleItem(id: number, userId: string): Promise<VeilleItem | undefined> {
    const [r] = await db.select().from(veilleItems).where(and(eq(veilleItems.id, id), eq(veilleItems.userId, userId)));
    return r;
  }

  async createVeilleItems(rows: InsertVeilleItem[]): Promise<VeilleItem[]> {
    if (rows.length === 0) return [];
    return db.insert(veilleItems).values(rows).returning();
  }

  async updateVeilleItem(id: number, userId: string, patch: Partial<InsertVeilleItem>): Promise<VeilleItem | null> {
    const { id: _i, userId: _u, projectId: _p, type: _t, createdAt: _c, ...rest } = patch as any;
    const [r] = await db.update(veilleItems).set({ ...rest, updatedAt: new Date() })
      .where(and(eq(veilleItems.id, id), eq(veilleItems.userId, userId))).returning();
    return r ?? null;
  }

  async deleteVeilleItem(id: number, userId: string): Promise<boolean> {
    const res = await db.delete(veilleItems).where(and(eq(veilleItems.id, id), eq(veilleItems.userId, userId)));
    return (res.rowCount ?? 0) > 0;
  }

  /** Le relevé le plus récent de chacune des clés demandées (l'historique ne sert pas). */
  async getRelevesParCles(userId: string, projectId: number, kind: string, cles: string[]): Promise<VeilleReleve[]> {
    if (cles.length === 0) return [];
    return db.selectDistinctOn([veilleReleves.cle]).from(veilleReleves)
      .where(and(eq(veilleReleves.userId, userId), eq(veilleReleves.projectId, projectId),
        eq(veilleReleves.kind, kind), inArray(veilleReleves.cle, cles)))
      .orderBy(veilleReleves.cle, desc(veilleReleves.id));
  }

  /** Le relevé le plus récent de chaque clé d'un type de veille (tableaux GEO et SERP). */
  async getDerniersReleves(userId: string, projectId: number, kind: string): Promise<VeilleReleve[]> {
    const rows = await db.selectDistinctOn([veilleReleves.cle]).from(veilleReleves)
      .where(and(eq(veilleReleves.userId, userId), eq(veilleReleves.projectId, projectId), eq(veilleReleves.kind, kind)))
      .orderBy(veilleReleves.cle, desc(veilleReleves.id));
    return rows;
  }

  async addVeilleReleves(rows: InsertVeilleReleve[]): Promise<void> {
    if (rows.length === 0) return;
    await db.insert(veilleReleves).values(rows);
  }

  async addVeilleConstats(rows: InsertVeilleConstat[]): Promise<VeilleConstat[]> {
    if (rows.length === 0) return [];
    return db.insert(veilleConstats).values(rows).returning();
  }

  async getVeilleConstats(userId: string, projectId: number, opts: { limite?: number; depuis?: Date; jusqua?: Date; statuts?: string[] } = {}): Promise<VeilleConstat[]> {
    const conds: SQL[] = [eq(veilleConstats.userId, userId), eq(veilleConstats.projectId, projectId)];
    if (opts.depuis) conds.push(gte(veilleConstats.createdAt, opts.depuis));
    if (opts.jusqua) conds.push(lt(veilleConstats.createdAt, opts.jusqua));
    if (opts.statuts?.length) conds.push(inArray(veilleConstats.statut, opts.statuts));
    return db.select().from(veilleConstats).where(and(...conds))
      .orderBy(desc(veilleConstats.id)).limit(opts.limite ?? 30);
  }

  async updateVeilleConstat(id: number, userId: string, patch: { statut: string }): Promise<VeilleConstat | null> {
    const [r] = await db.update(veilleConstats).set({ statut: patch.statut })
      .where(and(eq(veilleConstats.id, id), eq(veilleConstats.userId, userId))).returning();
    return r ?? null;
  }

  // ─── Fondations ──────────────────────────────────────────────────────────────
  async getFondations(userId: string, projectId: number): Promise<Fondations | undefined> {
    const [r] = await db.select().from(fondations).where(and(eq(fondations.userId, userId), eq(fondations.projectId, projectId)));
    return r;
  }

  /**
   * `patch.statuts` ne porte que les sections touchées : il est FUSIONNÉ dans la base
   * (`statuts || patch`), jamais réécrit en bloc. Deux écritures concurrentes sur deux
   * sections différentes (une validation pendant une proposition) ne s'écrasent donc pas.
   */
  /** Pose une ligne vide si le projet n'en a pas ; vrai seulement pour la demande qui l'a créée. */
  async creerFondationsSiAbsentes(userId: string, projectId: number): Promise<boolean> {
    const r = await db.insert(fondations).values({ userId, projectId }).onConflictDoNothing().returning({ id: fondations.id });
    return r.length > 0;
  }

  async upsertFondations(userId: string, projectId: number, patch: Partial<InsertFondations>): Promise<Fondations> {
    const { id: _i, userId: _u, projectId: _p, createdAt: _c, statuts, ...rest } = patch as any;
    // Motivations supprimées : leurs contenus repassent « à étiqueter » — sinon une nouvelle
    // motivation qui reprendrait la même clé hériterait de contenus qui ne la concernent pas.
    if ('motivations' in rest) {
      const [avant] = await db.select({ motivations: fondations.motivations }).from(fondations)
        .where(and(eq(fondations.userId, userId), eq(fondations.projectId, projectId)));
      const retirees = clesRetirees(avant?.motivations, rest.motivations);
      if (retirees.length) {
        await db.update(content).set({ angle: null, formatCreatif: null, etiquetage: null } as any)
          .where(and(eq(content.userId, userId), eq(content.projectId, projectId), inArray(content.angle, retirees)));
      }
    }
    const set: Record<string, unknown> = { ...rest, updatedAt: new Date() };
    if (statuts) set.statuts = sql`${fondations.statuts} || ${JSON.stringify(statuts)}::jsonb`;
    const [r] = await db.insert(fondations).values({ ...rest, ...(statuts ? { statuts } : {}), userId, projectId })
      .onConflictDoUpdate({ target: [fondations.userId, fondations.projectId], set })
      .returning();
    return r;
  }

  async getContenusAEtiqueter(userId: string, projectId: number, depuis: Date, limite: number): Promise<Array<{ id: number; title: string; body: string }>> {
    return db.select({ id: content.id, title: content.title, body: content.body }).from(content)
      .where(and(eq(content.userId, userId), eq(content.projectId, projectId), isNull(content.angle), isNull(content.etiquetage), gte(content.createdAt, depuis), isNull(content.supprimeLe)))
      .orderBy(desc(content.id)).limit(limite);
  }

  async etiqueterContenus(userId: string, rows: Array<{ id: number; angle: string; formatCreatif: string | null }>): Promise<number> {
    let n = 0;
    for (const r of rows) {
      // La condition est DANS la requête : une étiquette posée par l'utilisatrice entre la
      // lecture et l'écriture n'est jamais écrasée.
      const res = await db.update(content).set({ angle: r.angle, formatCreatif: r.formatCreatif, etiquetage: "naya" })
        .where(and(eq(content.id, r.id), eq(content.userId, userId), or(isNull(content.etiquetage), ne(content.etiquetage, "utilisatrice"))));
      n += res.rowCount ?? 0;
    }
    return n;
  }

  async getContenusEtiquetes(userId: string, projectId: number, depuis: Date): Promise<ContenuEtiquete[]> {
    return db.select({
      id: content.id, title: content.title, status: content.status, publishedAt: content.publishedAt,
      angle: content.angle, formatCreatif: content.formatCreatif, etiquetage: content.etiquetage, createdAt: content.createdAt,
    }).from(content)
      .where(and(eq(content.userId, userId), eq(content.projectId, projectId), gte(content.createdAt, depuis), isNull(content.supprimeLe)))
      .orderBy(desc(content.id)).limit(500);
  }

  async getScoresReception(contentIds: number[]): Promise<Array<{ contentId: number; score: number }>> {
    if (contentIds.length === 0) return [];
    const rows = await db.select({
      contentId: contentReception.contentId,
      score: sql<number>`avg(${contentReception.receivedVsIntentScore})`,
    }).from(contentReception)
      .where(and(inArray(contentReception.contentId, contentIds), isNotNull(contentReception.receivedVsIntentScore)))
      .groupBy(contentReception.contentId);
    return rows.map((r) => ({ contentId: r.contentId, score: Number(r.score) })).filter((r) => Number.isFinite(r.score));
  }

  async etiqueterContenuManuel(id: number, userId: string, e: { angle: string; formatCreatif: string | null }): Promise<Content | null> {
    const [r] = await db.update(content).set({ angle: e.angle, formatCreatif: e.formatCreatif, etiquetage: "utilisatrice" })
      .where(and(eq(content.id, id), eq(content.userId, userId))).returning();
    return r ?? null;
  }

  // ─── Mesure ──────────────────────────────────────────────────────────────────
  /** Les mois les plus récents d'abord. */
  async getMesures(userId: string, projectId: number, limite = 24): Promise<MesureMensuelle[]> {
    return db.select().from(mesuresMensuelles)
      .where(and(eq(mesuresMensuelles.userId, userId), eq(mesuresMensuelles.projectId, projectId)))
      .orderBy(desc(mesuresMensuelles.mois)).limit(limite);
  }

  /** Remplace les chiffres saisis du mois ; le bilan déjà écrit est gardé (il sera refait s'il est plus ancien). */
  async upsertMesure(userId: string, projectId: number, mois: string, data: Partial<InsertMesureMensuelle>): Promise<MesureMensuelle> {
    return this.ecrireMesure(db, userId, projectId, mois, data);
  }

  /** Tout un import en une transaction : un échec au milieu n'enregistre rien. */
  async importerMesures(userId: string, projectId: number, lignes: Array<{ mois: string; data: Partial<InsertMesureMensuelle> }>): Promise<number> {
    return await db.transaction(async (tx) => {
      for (const l of lignes) await this.ecrireMesure(tx, userId, projectId, l.mois, l.data);
      return lignes.length;
    });
  }

  private async ecrireMesure(ex: any, userId: string, projectId: number, mois: string, data: Partial<InsertMesureMensuelle>): Promise<MesureMensuelle> {
    const { id: _i, userId: _u, projectId: _p, mois: _m, bilan: _b, bilanLe: _bl, createdAt: _c, ...rest } = data as any;
    // Mêmes chiffres : rien n'est réécrit, `updatedAt` ne bouge pas, le bilan reste à jour
    // (sinon réenregistrer ou réimporter à l'identique ferait payer un nouveau bilan).
    const [existant] = await ex.select().from(mesuresMensuelles)
      .where(and(eq(mesuresMensuelles.userId, userId), eq(mesuresMensuelles.projectId, projectId), eq(mesuresMensuelles.mois, mois)));
    if (existant && memesChiffres(existant, rest)) return existant;
    const [r] = await ex.insert(mesuresMensuelles).values({ ...rest, userId, projectId, mois })
      .onConflictDoUpdate({
        target: [mesuresMensuelles.userId, mesuresMensuelles.projectId, mesuresMensuelles.mois],
        set: { ...rest, updatedAt: new Date() },
      }).returning();
    return r;
  }

  async deleteMesure(userId: string, projectId: number, mois: string): Promise<boolean> {
    const res = await db.delete(mesuresMensuelles)
      .where(and(eq(mesuresMensuelles.userId, userId), eq(mesuresMensuelles.projectId, projectId), eq(mesuresMensuelles.mois, mois)));
    return (res.rowCount ?? 0) > 0;
  }

  async setBilanMesure(userId: string, projectId: number, mois: string, bilan: string, lu?: Date | string | null): Promise<void> {
    const conds: SQL[] = [eq(mesuresMensuelles.userId, userId), eq(mesuresMensuelles.projectId, projectId), eq(mesuresMensuelles.mois, mois)];
    // Les chiffres ont changé pendant l'écriture du bilan : on ne l'enregistre pas (il sera refait).
    // Postgres garde les microsecondes, JavaScript les millisecondes : « inchangé » = dans la
    // milliseconde lue (une égalité stricte échouerait pour une ligne créée par `defaultNow()`).
    if (lu) conds.push(lt(mesuresMensuelles.updatedAt, new Date(new Date(lu).getTime() + 1)));
    await db.update(mesuresMensuelles).set({ bilan, bilanLe: new Date() }).where(and(...conds));
  }

  async getAllActiveProspectionCampaigns(): Promise<ProspectionCampaign[]> {
    return db.select().from(prospectionCampaigns).where(eq(prospectionCampaigns.status, "active"));
  }

  // Campagnes actives ou en pause (pas terminées) : la préparation automatique y passe.
  async getAllProspectionCampaignsEnCours(): Promise<ProspectionCampaign[]> {
    return db.select().from(prospectionCampaigns).where(inArray(prospectionCampaigns.status, ["active", "paused"]));
  }

  async markFeedbackExtracted(userId: string, ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    await db.update(prospectionMessageFeedback).set({ extraitLe: new Date() })
      .where(and(eq(prospectionMessageFeedback.userId, userId), inArray(prospectionMessageFeedback.id, ids)));
  }

  async getEnvoisAccroches(userId: string, projectId: number) {
    return db.select({
      accroche: outreachMessages.accroche, responseReceived: outreachMessages.responseReceived,
      reponseTonalite: outreachMessages.reponseTonalite,
    }).from(outreachMessages)
      .innerJoin(leads, eq(leads.id, outreachMessages.leadId))
      .innerJoin(prospectionCampaigns, eq(prospectionCampaigns.id, leads.prospectionCampaignId))
      .where(and(
        eq(outreachMessages.userId, userId), eq(prospectionCampaigns.projectId, projectId),
        isNotNull(outreachMessages.sentAt), isNotNull(outreachMessages.accroche),
      ))
      .orderBy(desc(outreachMessages.sentAt)).limit(2000);
  }

  async getLearnedRules(userId: string, projectId: number, statut?: string): Promise<ProspectionLearnedRule[]> {
    const conds = [eq(prospectionLearnedRules.userId, userId), eq(prospectionLearnedRules.projectId, projectId)];
    if (statut) conds.push(eq(prospectionLearnedRules.statut, statut));
    return db.select().from(prospectionLearnedRules).where(and(...conds)).orderBy(desc(prospectionLearnedRules.createdAt));
  }

  async createLearnedRule(row: InsertProspectionLearnedRule): Promise<ProspectionLearnedRule> {
    const [created] = await db.insert(prospectionLearnedRules).values(row).returning();
    return created;
  }

  async updateLearnedRule(id: number, userId: string, patch: Partial<InsertProspectionLearnedRule>): Promise<ProspectionLearnedRule | null> {
    const { id: _i, userId: _u, projectId: _p, createdAt: _c, ...rest } = patch as any;
    const [row] = await db.update(prospectionLearnedRules).set({ ...rest, updatedAt: new Date() })
      .where(and(eq(prospectionLearnedRules.id, id), eq(prospectionLearnedRules.userId, userId))).returning();
    return row ?? null;
  }

  // Purge le cache de messages générés (lead_step_messages) d'une campagne — même approche
  // inArray(stepId) que saveSequencePlan. Appelé quand les consignes de rédaction PAR CAMPAGNE
  // changent, pour que l'aperçu/l'envoi régénèrent avec les nouvelles règles.
  async purgeLeadStepMessagesForCampaign(campaignId: number): Promise<void> {
    const stepIds = (
      await db.select({ id: campaignSequenceSteps.id })
        .from(campaignSequenceSteps)
        .where(eq(campaignSequenceSteps.campaignId, campaignId))
    ).map((s) => s.id);
    if (stepIds.length > 0) {
      await db.delete(leadStepMessages).where(inArray(leadStepMessages.stepId, stepIds));
    }
  }

  // Purge le cache de messages générés pour TOUS les prospects de l'utilisateur (join via
  // leads.userId). Appelé quand les consignes de rédaction GLOBALES changent.
  async purgeLeadStepMessagesForUser(userId: string): Promise<void> {
    const leadIds = (
      await db.select({ id: leads.id })
        .from(leads)
        .where(eq(leads.userId, userId))
    ).map((l) => l.id);
    if (leadIds.length > 0) {
      await db.delete(leadStepMessages).where(inArray(leadStepMessages.leadId, leadIds));
    }
  }

  // Lead operations
  async getLeads(userId: string): Promise<Lead[]> {
    // Exclut les prospects archivés (soft-delete) des vues actives, comme les tâches.
    return await db.select().from(leads)
      .where(and(eq(leads.userId, userId), isNull(leads.archivedAt)))
      .orderBy(desc(leads.updatedAt));
  }

  async getLeadsListe(userId: string): Promise<Lead[]> {
    return await requeteListeProspects(userId);
  }

  async getEtatsProspects(userId: string, campagneId?: number) {
    return await requeteEtatsProspects(userId, campagneId);
  }

  async getLead(id: number, userId: string): Promise<Lead | undefined> {
    const [row] = await db.select().from(leads)
      .where(and(eq(leads.id, id), eq(leads.userId, userId)));
    return row;
  }

  async getLeadIdsOfProspectionCampaign(campaignId: number, userId: string): Promise<number[]> {
    // Sans filtre d'archivage : supprimer une campagne « avec ses prospects » n'en laisse aucun.
    const rows = await db.select({ id: leads.id }).from(leads)
      .where(and(eq(leads.prospectionCampaignId, campaignId), eq(leads.userId, userId)));
    return rows.map((r) => r.id);
  }

  async getLeadsByCampaign(campaignId: number, userId: string): Promise<Lead[]> {
    return await db.select().from(leads)
      .where(and(
        eq(leads.userId, userId),
        eq(leads.prospectionCampaignId, campaignId),
        isNull(leads.archivedAt),
      ))
      .orderBy(desc(leads.updatedAt));
  }

  // Archivage groupé (soft-delete) : renvoie le nombre de prospects archivés (scopé userId).
  async bulkArchiveLeads(ids: number[], userId: string): Promise<number> {
    if (ids.length === 0) return 0;
    const rows = await db.update(leads)
      .set({ archivedAt: new Date(), updatedAt: new Date() })
      .where(and(inArray(leads.id, ids), eq(leads.userId, userId), isNull(leads.archivedAt)))
      .returning({ id: leads.id });
    return rows.length;
  }

  async deleteLeads(ids: number[], userId: string) {
    const supprimes: number[] = [];
    const refuses: { id: number; raison: RaisonRefus }[] = [];
    let bloques = 0;
    // Purge paresseuse : pierres tombales expirées, envois de plus de 7 jours (jamais bloquante).
    await purgerSuppressionsExpirees(db).catch((e: any) => console.error("[Suppression] purge des expirés échouée :", e?.message));
    for (const id of Array.from(new Set(ids))) {
      // Une transaction PAR prospect : un envoi en cours sur l'un n'empêche pas les autres,
      // et une erreur annule tout ce prospect-là (jamais à moitié supprimé).
      let issue;
      try {
        issue = await db.transaction((tx) => supprimerLeadDansTransaction(tx, id, userId, {
          clearTaskReferences: (t, taskIds) => this.clearTaskReferences(t, taskIds),
        }));
      } catch (e: any) {
        // Transaction annulée : ce prospect reste intact, les autres continuent. Seule une clé
        // étrangère SUR LE PROSPECT (une réservation d'envoi arrivée entre-temps) signifie
        // « envoi en cours » ; toute autre erreur est une erreur.
        console.error(`[Suppression] prospect ${id} non supprimé (transaction annulée) :`, e?.message);
        refuses.push({ id, raison: estContrainteLead(e) ? "envoi_en_cours" : "erreur" });
        continue;
      }
      if (issue.ok) { supprimes.push(id); if (issue.bloque) bloques++; }
      else refuses.push({ id, raison: issue.raison });
    }
    return { supprimes, refuses, bloques };
  }

  async desinscrireProspect(leadId: number | null, opts: { userId?: string | null; email?: string | null } = {}): Promise<IssueDesinscription> {
    const issue = await db.transaction((tx) => desinscrireProspect(tx, leadId, opts));
    // Après coup, et jamais bloquant : le planning ne doit pas pouvoir annuler une désinscription.
    if (issue === "lead" && leadId) {
      await archiverTachesDuProspect(leadId)
        .catch((e: any) => console.error(`[Desinscription] tâches du prospect ${leadId} : ${String(e?.message ?? e).split(/\bparams:/)[0]}`));
    }
    return issue;
  }

  async estProspectBloque(userId: string, fiche: { email?: string | null; linkedinProviderId?: string | null; linkedinUrl?: string | null }): Promise<boolean> {
    const cond = conditionBlocage(userId, fiche);
    if (!cond) return false;
    const rows = await db.select({ id: prospectsBloques.id }).from(prospectsBloques).where(cond).limit(1);
    return rows.length > 0;
  }

  async getProspectsBloques(userId: string): Promise<{ emails: Set<string>; linkedinIds: Set<string> }> {
    const rows = await db.select({ e: prospectsBloques.emailNormalise, l: prospectsBloques.linkedinId })
      .from(prospectsBloques).where(eq(prospectsBloques.userId, userId));
    return {
      emails: new Set(rows.map((r) => r.e).filter((x): x is string => !!x)),
      linkedinIds: new Set(rows.map((r) => r.l).filter((x): x is string => !!x)),
    };
  }

  // Déplacement groupé vers une campagne : met à jour prospection_campaign_id (scopé userId).
  async bulkMoveLeads(ids: number[], userId: string, campaignId: number): Promise<number> {
    if (ids.length === 0) return 0;
    const rows = await db.update(leads)
      .set({ prospectionCampaignId: campaignId, updatedAt: new Date() })
      .where(and(inArray(leads.id, ids), eq(leads.userId, userId), isNull(leads.archivedAt)))
      .returning({ id: leads.id });
    return rows.length;
  }

  async marquerPremierContact(leadId: number, userId: string): Promise<void> {
    await db.update(leads)
      .set({ stage: ETAPE_PREMIER_CONTACT, updatedAt: new Date() })
      .where(and(eq(leads.id, leadId), eq(leads.userId, userId), eq(leads.stage, ETAPE_EN_ATTENTE_DE_VALIDATION)));
  }

  async suspendreSequence(leadId: number, raison: string): Promise<void> {
    await this.updateLeadSequenceState(leadId, { status: "paused", nextRunAt: null });
    await this.setLeadSequenceGuard(leadId, { tropProcheConsecutifs: 0, stepId: null, attention: raison });
  }

  async mettreEnPauseSiActive(leadId: number, raison: string): Promise<boolean> {
    const [pausee] = await db.update(leadSequenceState)
      .set({ status: "paused", nextRunAt: null, updatedAt: new Date() })
      .where(and(eq(leadSequenceState.leadId, leadId), eq(leadSequenceState.status, "active")))
      .returning({ id: leadSequenceState.id });
    if (!pausee) return false;
    await this.setLeadSequenceGuard(leadId, { tropProcheConsecutifs: 0, stepId: null, attention: raison });
    return true;
  }

  async tracesSequence(lead: Pick<Lead, "id" | "email" | "linkedinProviderId" | "linkedinUrl">, userId: string): Promise<TracesSequence> {
    const cle = clesPersonne({ email: lead.email, pid: lead.linkedinProviderId, url: lead.linkedinUrl });
    const ids = [...new Set([lead.id, ...await this.fichesDeLaPersonne(userId, cle)])];
    const [sequences, messages, envois] = await Promise.all([
      db.select({
        leadId: leadSequenceState.leadId, status: leadSequenceState.status, enrolledAt: leadSequenceState.enrolledAt, delayAnchorAt: leadSequenceState.delayAnchorAt,
      }).from(leadSequenceState).where(and(eq(leadSequenceState.userId, userId), inArray(leadSequenceState.leadId, ids))),
      db.select({
        leadId: outreachMessages.leadId, canal: outreachMessages.platform, messageType: outreachMessages.messageType, texte: outreachMessages.body,
        sentAt: outreachMessages.sentAt, providerMessageId: outreachMessages.providerMessageId,
      }).from(outreachMessages).where(and(eq(outreachMessages.userId, userId), inArray(outreachMessages.leadId, ids))),
      db.select({
        leadId: outreachStepSends.leadId, canal: outreachStepSends.channel, stepOrder: outreachStepSends.stepOrder, status: outreachStepSends.status,
        le: sql<Date | null>`coalesce(${outreachStepSends.sentAt}, ${outreachStepSends.claimedAt})`.mapWith(outreachStepSends.claimedAt),
      }).from(outreachStepSends).where(and(eq(outreachStepSends.userId, userId), inArray(outreachStepSends.leadId, ids))),
    ]);
    return { sequences, messages, envois };
  }

  async leadEnSequence(userId: string, qui: ClesPersonne): Promise<number | null> {
    const ids = await this.fichesDeLaPersonne(userId, {
      email: qui.email, providerId: qui.providerId, publicId: qui.publicId?.replace(/\/+$/, "").toLowerCase() ?? null,
    }, and(
      isNull(leads.archivedAt),
      sql`exists (select 1 from ${leadSequenceState} where ${leadSequenceState.leadId} = ${leads.id} and ${leadSequenceState.status} = 'active')`,
    ));
    return ids[0] ?? null;
  }

  async colleguesEnSequence(lead: Pick<Lead, "id" | "company" | "email" | "projectId">, userId: string): Promise<number[]> {
    const candidats = await db.select({ id: leads.id, company: leads.company, email: leads.email })
      .from(leads)
      .innerJoin(leadSequenceState, eq(leadSequenceState.leadId, leads.id))
      .where(and(
        eq(leads.userId, userId),
        ne(leads.id, lead.id),
        lead.projectId == null ? isNull(leads.projectId) : eq(leads.projectId, lead.projectId),
        inArray(leadSequenceState.status, ["active", "awaiting_linkedin"]),
      ));
    return candidats.filter((c) => memeEntreprise(lead, c)).map((c) => c.id);
  }

  async prospectsAyantRepondu(userId: string, projectId: number | null): Promise<{ company: string | null; email: string | null }[]> {
    return db.select({ company: leads.company, email: leads.email })
      .from(leads)
      .innerJoin(leadSequenceState, eq(leadSequenceState.leadId, leads.id))
      .where(and(
        eq(leads.userId, userId),
        projectId == null ? isNull(leads.projectId) : eq(leads.projectId, projectId),
        eq(leadSequenceState.status, "stopped_replied"),
      ));
  }

  async createLead(leadData: InsertLead): Promise<Lead> {
    const [newLead] = await db.insert(leads).values(leadData).returning();
    return newLead;
  }

  // ─── Rituels récurrents ───────────────────────────────────────────────────

  async createRitual(data: InsertRecurringRitual): Promise<RecurringRitual> {
    const [row] = await db.insert(recurringRituals).values(data).returning();
    return row;
  }

  async getRituals(userId: string, projectId?: number): Promise<RecurringRitual[]> {
    const conditions = [eq(recurringRituals.userId, userId)];
    if (projectId !== undefined) conditions.push(eq(recurringRituals.projectId, projectId));
    return db.select().from(recurringRituals)
      .where(and(...conditions))
      .orderBy(recurringRituals.startTime);
  }

  async getActiveRituals(userId: string): Promise<RecurringRitual[]> {
    return db.select().from(recurringRituals)
      .where(and(eq(recurringRituals.userId, userId), eq(recurringRituals.active, true)))
      .orderBy(recurringRituals.startTime);
  }

  async deactivateRitual(id: number, userId: string): Promise<boolean> {
    const result = await db.update(recurringRituals)
      .set({ active: false })
      .where(and(eq(recurringRituals.id, id), eq(recurringRituals.userId, userId)));
    return (result.rowCount ?? 0) > 0;
  }

  /** Une tâche existe-t-elle déjà pour ce rituel à cette date ? (idempotence) */
  async getDerniereTacheRituel(ritualId: number, depuis: string, avant: string) {
    const [row] = await db.select({ id: tasks.id, completed: tasks.completed, archivedAt: tasks.archivedAt }).from(tasks)
      .where(and(eq(tasks.ritualId, ritualId), gte(tasks.scheduledDate, depuis), lt(tasks.scheduledDate, avant)))
      .orderBy(desc(tasks.scheduledDate))
      .limit(1);
    return row;
  }

  async getRitualTaskForDate(ritualId: number, date: string): Promise<{ id: number } | undefined> {
    const [row] = await db.select({ id: tasks.id }).from(tasks)
      .where(and(eq(tasks.ritualId, ritualId), eq(tasks.scheduledDate, date)))
      .limit(1);
    return row;
  }

  // ─── Journal des invocations IA (Phase 1) ───────────────────────────────────
  async createAiInvocation(entry: InsertAiInvocation): Promise<AiInvocation> {
    const [row] = await db.insert(aiInvocations).values(entry).returning();
    return row;
  }

  async getAiInvocations(opts?: { userId?: string; limit?: number }): Promise<AiInvocation[]> {
    const limit = opts?.limit ?? 100;
    if (opts?.userId) {
      return db.select().from(aiInvocations)
        .where(eq(aiInvocations.userId, opts.userId))
        .orderBy(desc(aiInvocations.createdAt))
        .limit(limit);
    }
    return db.select().from(aiInvocations)
      .orderBy(desc(aiInvocations.createdAt))
      .limit(limit);
  }

  async updateLead(id: number, userId: string, updates: Partial<Lead>): Promise<Lead | null> {
    const [updatedLead] = await db.update(leads)
      .set({ ...updates, updatedAt: new Date() })
      .where(and(eq(leads.id, id), eq(leads.userId, userId)))
      .returning();
    return updatedLead || null;
  }

  async getLeadsByStatus(userId: string, status: string): Promise<Lead[]> {
    return await db.select().from(leads)
      .where(and(eq(leads.userId, userId), eq(leads.status, status), isNull(leads.archivedAt)))
      .orderBy(desc(leads.updatedAt));
  }

  // Stampe l'acceptation de l'invitation LinkedIn — signal lu par le moteur de décision
  // (branches if_invite_accepted / if_invite_not_accepted). Poller Unipile (Task 7).
  async setLeadLinkedinConnected(leadId: number, at: Date): Promise<void> {
    // Point d'entrée UNIQUE de l'acceptation : garde la date la plus ancienne et réveille la
    // séquence active (nextRunAt = now) pour que le moteur re-décide avant la limite de 14 j —
    // sauf report d'absence en cours, jamais avancé (planAcceptance).
    const now = new Date();
    const [row] = await db.select({ at: leads.linkedinConnectedAt }).from(leads).where(eq(leads.id, leadId));
    const state = await this.getLeadSequenceState(leadId);
    // Report d'absence : une réponse automatique reçue depuis le dernier envoi (M2).
    let reportAbsence = false;
    if (state?.status === "active" && state.nextRunAt && state.nextRunAt > now) {
      const depuis = state.lastStepSentAt ?? state.enrolledAt ?? new Date(0);
      const [abs] = await db.select({ id: inboxMessages.id }).from(inboxMessages)
        .innerJoin(inboxConversations, eq(inboxConversations.id, inboxMessages.conversationId))
        .where(and(
          eq(inboxConversations.leadId, leadId), eq(inboxMessages.sens, "entrant"),
          eq(inboxMessages.nature, "absence"), gte(inboxMessages.sentAt, depuis),
        ))
        .limit(1);
      reportAbsence = !!abs;
    }
    // Prospect programmé (salve) et pas encore contacté : sa date tient, comme un report d'absence.
    const pasEncoreContacte = !!state && !state.lastStepSentAt;
    const plan = planAcceptance(row?.at ?? null, at, state?.status ?? null, now, { nextRunAt: state?.nextRunAt ?? null, reportAbsence: reportAbsence || pasEncoreContacte });
    await db.update(leads).set({ linkedinConnectedAt: plan.linkedinConnectedAt, updatedAt: now }).where(eq(leads.id, leadId));
    if (plan.wakeSequenceAt) {
      await db.update(leadSequenceState)
        .set({ nextRunAt: plan.wakeSequenceAt, updatedAt: now })
        .where(and(eq(leadSequenceState.leadId, leadId), eq(leadSequenceState.status, "active")));
    }
  }

  async excludeLeadFromCampaign(leadId: number, raison: string): Promise<void> {
    const now = new Date();
    await db.update(leadSequenceState)
      .set({ status: "excluded_audience", nextRunAt: null, updatedAt: now })
      .where(eq(leadSequenceState.leadId, leadId));
    await db.update(leads).set({ exclusionRaison: raison, updatedAt: now }).where(eq(leads.id, leadId));
  }

  async markRelationVerifiee(leadId: number, enRelation: boolean, relations: boolean): Promise<void> {
    const now = new Date();
    await db.update(leads).set({ relationVerifieeAt: now, updatedAt: now }).where(eq(leads.id, leadId));
    if (relations && enRelation) await this.setLeadLinkedinConnected(leadId, now);
  }

  // Marque (ou efface, avec reason: null) la raison structurelle de non-joignabilité d'un
  // lead. Réservé aux raisons structurelles (country_unknown, no_common_window) — voir le
  // commentaire de la colonne dans shared/schema.ts.
  async setLeadSequenceGuard(leadId: number, guard: LeadSequenceGuard | null): Promise<void> {
    const expr = guard
      ? sql`coalesce(${leads.enrichedProfile}, '{}'::jsonb) || jsonb_build_object('nayaSequence', ${JSON.stringify(guard)}::jsonb)`
      : sql`coalesce(${leads.enrichedProfile}, '{}'::jsonb) - 'nayaSequence'`;
    await db.update(leads)
      .set({ enrichedProfile: expr as any, updatedAt: new Date() })
      .where(eq(leads.id, leadId));
  }

  async setLeadUnreachable(leadId: number, reason: string | null): Promise<void> {
    await db.update(leads)
      .set({ outreachUnreachableReason: reason, updatedAt: new Date() })
      .where(eq(leads.id, leadId));
  }

  // Leads enrôlés (séquence active) dont l'invitation LinkedIn n'a pas encore été confirmée
  // acceptée — candidats au poller Unipile.
  // `consulteAvant` : ceux qu'on a consultés ou contactés depuis cet instant ne reviennent pas, et le
  // plus anciennement consulté passe en premier. Sans cela, c'était toujours le même prospect qui
  // sortait en tête : relu tous les quarts d'heure, il mangeait le budget LinkedIn du jour.
  async getLeadsAwaitingInvite(limit: number, consulteAvant: Date): Promise<{ id: number; userId: string; linkedinUrl: string | null; campaignId: number | null }[]> {
    const derniereConsultation = sql`coalesce((select max(${linkedinSendAttempts.attemptedAt}) from ${linkedinSendAttempts} where ${linkedinSendAttempts.userId} = ${leads.userId} and ${linkedinSendAttempts.leadId} = ${leads.id}), ${leadSequenceState.lastStepSentAt})`;
    // `campaignId` : la campagne de la séquence, qui décide du compte LinkedIn (mode agence).
    return await db.select({ id: leads.id, userId: leads.userId, linkedinUrl: leads.linkedinUrl, campaignId: leadSequenceState.campaignId })
      .from(leads)
      .innerJoin(leadSequenceState, eq(leadSequenceState.leadId, leads.id))
      .where(and(
        eq(leadSequenceState.status, "active"),
        // Aucune invitation n'a pu partir avant le premier message : rien à vérifier, ni à compter
        // dans le budget LinkedIn.
        isNotNull(leadSequenceState.lastStepSentAt),
        isNull(leads.linkedinConnectedAt),
        isNull(leads.archivedAt),
        sql`${derniereConsultation} < ${sql.param(consulteAvant, linkedinSendAttempts.attemptedAt)}`,
      ))
      .orderBy(derniereConsultation)
      .limit(limit);
  }

  // Outreach operations
  async getOutreachMessages(userId: string, leadId?: number): Promise<OutreachMessage[]> {
    if (leadId) {
      return await db.select().from(outreachMessages).where(
        and(eq(outreachMessages.userId, userId), eq(outreachMessages.leadId, leadId))
      ).orderBy(desc(outreachMessages.createdAt));
    }
    return await db.select().from(outreachMessages)
      .where(eq(outreachMessages.userId, userId))
      .orderBy(desc(outreachMessages.createdAt));
  }

  // Signaux de réception agrégés pour un prospect (ouverture/clic/bounce/réponse/invite acceptée).
  async getLeadSignals(leadId: number): Promise<LeadSignals> {
    const [msgs, leadRow, state] = await Promise.all([
      db.select().from(outreachMessages).where(eq(outreachMessages.leadId, leadId)),
      db.select().from(leads).where(eq(leads.id, leadId)).then((r) => r[0]),
      this.getLeadSequenceState(leadId),
    ]);
    return deriveSignals(
      msgs.map((m) => ({ platform: m.platform, openedAt: m.openedAt, clickedAt: m.clickedAt, bouncedAt: m.bouncedAt })),
      { linkedinConnectedAt: leadRow?.linkedinConnectedAt ?? null },
      { repliedAt: state?.repliedAt ?? null, status: state?.status ?? "active", enrolledAt: state?.enrolledAt ?? null },
    );
  }

  // ─── Garde d'idempotence des envois de séquence ────────────────────────────
  // Le verrou est la contrainte d'unicité (lead_id, campaign_id, step_order) :
  // c'est Postgres qui arbitre, donc la garantie tient même avec deux instances.

  private stepSendWhere(key: StepSendKey) {
    return and(
      eq(outreachStepSends.leadId, key.leadId),
      eq(outreachStepSends.campaignId, key.campaignId),
      eq(outreachStepSends.stepOrder, key.stepOrder),
    );
  }

  async claimStepSend(key: StepSendKey): Promise<boolean> {
    const rows = await db.insert(outreachStepSends)
      .values({
        leadId: key.leadId,
        campaignId: key.campaignId,
        stepOrder: key.stepOrder,
        userId: key.userId,
        channel: key.channel,
        status: "claimed",
      })
      .onConflictDoNothing({
        target: [outreachStepSends.leadId, outreachStepSends.campaignId, outreachStepSends.stepOrder],
      })
      .returning({ id: outreachStepSends.id });
    return rows.length > 0; // 0 ligne = réservation déjà détenue
  }

  async markStepSendSent(key: StepSendKey, status: "sent" | "draft"): Promise<void> {
    // sentAt ne doit dater qu'un envoi RÉEL : un brouillon (status "draft") ne part
    // nulle part, il doit donc garder sentAt à null.
    await db.update(outreachStepSends)
      .set({ status, sentAt: status === "sent" ? new Date() : null })
      .where(this.stepSendWhere(key));
  }

  async releaseStepSend(key: StepSendKey): Promise<void> {
    await db.delete(outreachStepSends).where(this.stepSendWhere(key));
  }

  async getReservedStepOrders(leadId: number, campaignId: number): Promise<number[]> {
    // Sert au rattrapage : quand une campagne est relancée (currentStep remis à 0),
    // permet de dépasser d'un coup les étapes déjà réservées au lieu de les
    // reparcourir une par une, espacées du délai complet de chaque étape.
    const rows = await db.select({ stepOrder: outreachStepSends.stepOrder })
      .from(outreachStepSends)
      .where(and(eq(outreachStepSends.leadId, leadId), eq(outreachStepSends.campaignId, campaignId)));
    return rows.map((r) => r.stepOrder);
  }

  async createOutreachMessage(message: InsertOutreachMessage): Promise<OutreachMessage> {
    const [newMessage] = await db.insert(outreachMessages).values(message).returning();
    return newMessage;
  }

  async setOutreachProviderIds(outreachId: number, providerMessageId: string | null, providerThreadId: string | null): Promise<void> {
    await db.update(outreachMessages).set({ providerMessageId, providerThreadId })
      .where(eq(outreachMessages.id, outreachId));
  }

  async updateOutreachMessage(id: number, updates: Partial<OutreachMessage>): Promise<OutreachMessage> {
    const [updatedMessage] = await db.update(outreachMessages).set(updates)
      .where(eq(outreachMessages.id, id)).returning();
    return updatedMessage;
  }

  // Dernier message envoyé pour un lead (pour le webhook de tracking).
  // `platform` : le webhook SendGrid ne concerne que l'email — sans ce filtre, une
  // ouverture ou un rebond pouvait être rattaché à un message LinkedIn plus récent.
  async getLatestOutreachByLead(leadId: number, platform?: string): Promise<OutreachMessage | undefined> {
    const [m] = await db.select().from(outreachMessages)
      .where(and(
        eq(outreachMessages.leadId, leadId),
        isNotNull(outreachMessages.sentAt),
        ...(platform ? [eq(outreachMessages.platform, platform)] : []),
      ))
      .orderBy(desc(outreachMessages.sentAt))
      .limit(1);
    return m;
  }

  async getLastOutreachSentAt(userId: string, platform: string): Promise<Date | null> {
    const [m] = await db.select({ sentAt: outreachMessages.sentAt }).from(outreachMessages)
      .where(and(
        eq(outreachMessages.userId, userId),
        eq(outreachMessages.platform, platform),
        isNotNull(outreachMessages.sentAt),
      ))
      .orderBy(desc(outreachMessages.sentAt))
      .limit(1);
    // + le dernier envoi à un prospect SUPPRIMÉ (l'espacement entre deux envois en tient compte).
    const [s] = await db.select({ sentAt: envoisPlafond.sentAt }).from(envoisPlafond)
      .where(and(eq(envoisPlafond.userId, userId), eq(envoisPlafond.canal, platform)))
      .orderBy(desc(envoisPlafond.sentAt))
      .limit(1);
    const a = m?.sentAt ?? null;
    const b = s?.sentAt ?? null;
    if (!a) return b;
    if (!b) return a;
    return new Date(a).getTime() >= new Date(b).getTime() ? a : b;
  }

  async isLeadUnsubscribed(leadId: number, userId: string): Promise<boolean> {
    const [lead] = await db.select({ email: leads.email, linkedinProviderId: leads.linkedinProviderId, linkedinUrl: leads.linkedinUrl })
      .from(leads).where(eq(leads.id, leadId));
    // Un désinscrit supprimé depuis ne laisse que son identifiant dans « ne plus contacter » :
    // une fiche réimportée de la même personne est désinscrite elle aussi.
    if (lead && await this.estProspectBloque(userId, lead)) return true;
    const email = lead?.email?.trim().toLowerCase();
    const memeAdresse = email
      ? or(eq(leadSequenceState.leadId, leadId), sql`lower(trim(${leads.email})) = ${email}`)
      : eq(leadSequenceState.leadId, leadId);
    const rows = await db.select({ id: leadSequenceState.id }).from(leadSequenceState)
      .innerJoin(leads, eq(leads.id, leadSequenceState.leadId))
      .where(and(
        eq(leadSequenceState.userId, userId),
        eq(leadSequenceState.status, "unsubscribed"),
        memeAdresse,
      ))
      .limit(1);
    if (rows.length > 0) return true;
    // L'email est déjà comparé ci-dessus : reste une autre fiche au même profil LinkedIn.
    if (!lead) return false;
    return this.autreFicheDeLaPersonne(leadId, userId, { pid: lead.linkedinProviderId, url: lead.linkedinUrl },
      sql`exists (select 1 from ${leadSequenceState} where ${leadSequenceState.leadId} = ${leads.id} and ${leadSequenceState.status} = 'unsubscribed')`);
  }

  async memePersonneARepondu(leadId: number, userId: string): Promise<boolean> {
    const [lead] = await db.select({ email: leads.email, pid: leads.linkedinProviderId, url: leads.linkedinUrl })
      .from(leads).where(and(eq(leads.id, leadId), eq(leads.userId, userId)));
    if (!lead) return false;
    return this.autreFicheDeLaPersonne(leadId, userId, lead, or(
      sql`exists (select 1 from ${leadSequenceState} where ${leadSequenceState.leadId} = ${leads.id} and ${leadSequenceState.status} = 'stopped_replied')`,
      sql`exists (select 1 from ${inboxConversations} where ${inboxConversations.leadId} = ${leads.id} and ${inboxConversations.statut} = 'a_traiter')`,
    )!);
  }

  /** Une AUTRE fiche de la même personne (même email, même profil LinkedIn) remplit-elle `condition` ? */
  private async autreFicheDeLaPersonne(
    leadId: number, userId: string, lead: { email?: string | null; pid?: string | null; url?: string | null }, condition: SQL,
  ): Promise<boolean> {
    return (await this.fichesDeLaPersonne(userId, clesPersonne(lead), and(ne(leads.id, leadId), condition))).length > 0;
  }

  /** Les fiches de l'utilisatrice pour cette personne (même email, même profil LinkedIn). */
  private async fichesDeLaPersonne(userId: string, cle: ClesPersonne, condition?: SQL): Promise<number[]> {
    const conditions: SQL[] = [];
    if (cle.email) conditions.push(sql`lower(regexp_replace(${leads.email}, '\\s', '', 'g')) = ${cle.email}`);
    if (cle.providerId) conditions.push(eq(leads.linkedinProviderId, cle.providerId));
    if (cle.publicId) {
      const motif = (t: string) => "%" + t.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
      conditions.push(sql`${leads.linkedinUrl} ilike ${motif(cle.publicId)}`);
      conditions.push(sql`${leads.linkedinUrl} ilike ${motif(encodeURIComponent(cle.publicId))}`);
    }
    if (!conditions.length) return [];
    const candidats = await db.select({ id: leads.id, email: leads.email, pid: leads.linkedinProviderId, url: leads.linkedinUrl })
      .from(leads)
      .where(and(eq(leads.userId, userId), or(...conditions), condition))
      .limit(50);
    // Le filtre SQL sur l'URL est large (ilike) : la correspondance exacte se décide ici.
    return candidats.filter((c) => memePersonne(cle, clesPersonne(c))).map((c) => c.id);
  }

  async getLinkedInDraftsForCampaign(campaignId: number, userId: string) {
    const rows = await db.select({ message: outreachMessages, lead: leads, state: leadSequenceState })
      .from(outreachMessages)
      .innerJoin(leads, eq(leads.id, outreachMessages.leadId))
      .innerJoin(leadSequenceState, eq(leadSequenceState.leadId, outreachMessages.leadId))
      .where(and(
        eq(outreachMessages.userId, userId),
        eq(outreachMessages.platform, "linkedin"),
        isNull(outreachMessages.sentAt),
        eq(leadSequenceState.campaignId, campaignId),
        // Plus rien à envoyer à quelqu'un qui a répondu, s'est désinscrit ou dont l'adresse est morte.
        sql`${leadSequenceState.status} not in ('stopped_replied', 'unsubscribed', 'bounced')`,
        isNull(leads.archivedAt),
      ))
      .orderBy(outreachMessages.createdAt);
    return rows.map((r) => ({ message: r.message, lead: r.lead, sequenceStatus: r.state.status, currentStep: r.state.currentStep }));
  }

  async getOutreachMessageById(id: number): Promise<OutreachMessage | undefined> {
    const [m] = await db.select().from(outreachMessages).where(eq(outreachMessages.id, id));
    return m;
  }

  async deleteOutreachMessage(id: number): Promise<void> {
    await db.delete(outreachMessages).where(eq(outreachMessages.id, id));
  }

  // Tous les messages d'une liste de leads (pour l'analytics de campagne).
  async getOutreachForLeads(leadIds: number[]): Promise<OutreachMessage[]> {
    if (leadIds.length === 0) return [];
    return await db.select().from(outreachMessages).where(inArray(outreachMessages.leadId, leadIds));
  }

  // Nombre d'emails envoyés par un user depuis `since` (plafond anti-spam du worker).
  async countOutreachSentSince(userId: string, since: Date, platform?: string): Promise<number> {
    const rows = await db.select({ id: outreachMessages.id }).from(outreachMessages)
      .where(and(
        eq(outreachMessages.userId, userId),
        isNotNull(outreachMessages.sentAt),
        gte(outreachMessages.sentAt, since),
        ...(platform ? [eq(outreachMessages.platform, platform)] : []),
      ));
    // + les envois des prospects SUPPRIMÉS : une suppression ne rouvre pas de place dans le plafond.
    const [supprimes] = await db.select({ n: sql<number>`count(*)::int` }).from(envoisPlafond)
      .where(and(
        eq(envoisPlafond.userId, userId),
        gte(envoisPlafond.sentAt, since),
        ...(platform ? [eq(envoisPlafond.canal, platform)] : []),
      ));
    return rows.length + Number(supprimes?.n ?? 0);
  }

  // Journal de TOUTE tentative d'envoi LinkedIn (garde de risque) — voir la doc d'interface.
  // `projectId` : périmètre du compte LinkedIn (null = celui de l'utilisatrice).
  async recordLinkedInSendAttempt(userId: string, leadId: number | null, ok: boolean, error: string | null, projectId: number | null = null): Promise<void> {
    await db.insert(linkedinSendAttempts).values({ userId, leadId, ok, error, projectId });
  }

  async getLinkedInAttemptTimestampsSince(userId: string, since: Date, projectId: number | null = null): Promise<Date[]> {
    const rows = await db.select({ attemptedAt: linkedinSendAttempts.attemptedAt }).from(linkedinSendAttempts)
      .where(and(
        eq(linkedinSendAttempts.userId, userId),
        gte(linkedinSendAttempts.attemptedAt, since),
        projectId == null ? isNull(linkedinSendAttempts.projectId) : eq(linkedinSendAttempts.projectId, projectId),
      ));
    return rows.map((r) => r.attemptedAt as Date);
  }

  // Analytics de séquence par étape et par canal (Task 9). Agrégation faite côté TS
  // (helper pur testé) plutôt qu'en SQL — volumes faibles par campagne, code plus lisible.
  async getCampaignStepAnalytics(campaignId: number): Promise<{
    byStep: { stepOrder: number; channel: string; sent: number; opened: number; clicked: number; bounced: number }[];
    byChannel: { channel: string; sent: number; replied: number }[];
  }> {
    // Les prospects test (mode test) ne comptent jamais dans les statistiques.
    const campaignLeads = (await db.select().from(leads)
      .where(and(eq(leads.prospectionCampaignId, campaignId), isNull(leads.archivedAt))))
      .filter((l) => !estLeadTest(l));
    const leadIds = campaignLeads.map((l) => l.id);
    if (leadIds.length === 0) return { byStep: [], byChannel: [] };

    const messages = await this.getOutreachForLeads(leadIds);
    const states = await db.select().from(leadSequenceState).where(inArray(leadSequenceState.leadId, leadIds));
    const repliedLeadIds = new Set(
      states.filter((s) => s.status === "stopped_replied").map((s) => s.leadId),
    );

    return aggregateStepAnalytics(messages, repliedLeadIds);
  }

  // Metrics operations
  async getMetrics(userId: string, week?: string): Promise<Metrics | undefined> {
    if (week) {
      const [m] = await db.select().from(metrics).where(
        and(eq(metrics.userId, userId), eq(metrics.week, week))
      ).orderBy(desc(metrics.createdAt));
      return m;
    }
    const [m] = await db.select().from(metrics)
      .where(eq(metrics.userId, userId))
      .orderBy(desc(metrics.createdAt));
    return m;
  }

  async upsertMetrics(metricsData: InsertMetrics): Promise<Metrics> {
    const [metric] = await db.insert(metrics)
      .values(metricsData)
      .onConflictDoUpdate({
        target: [metrics.userId, metrics.week],
        set: { ...metricsData, createdAt: new Date() },
      })
      .returning();
    return metric;
  }

  // Strategy operations
  async getStrategyReport(userId: string, week?: string, projectId?: number | null): Promise<StrategyReport | undefined> {
    const conditions = [eq(strategyReports.userId, userId)];
    if (week) conditions.push(eq(strategyReports.week, week));
    if (projectId !== undefined) {
      if (projectId) conditions.push(eq(strategyReports.projectId, projectId));
      else conditions.push(isNull(strategyReports.projectId));
    }
    const [report] = await db.select().from(strategyReports)
      .where(and(...conditions))
      .orderBy(desc(strategyReports.createdAt))
      .limit(1);
    return report;
  }

  async createStrategyReport(report: InsertStrategyReport): Promise<StrategyReport> {
    const [newReport] = await db.insert(strategyReports).values(report).returning();
    return newReport;
  }

  async getWeeklyBriefing(userId: string, week: string): Promise<StrategyReport | undefined> {
    const [report] = await db.select().from(strategyReports)
      .where(and(
        eq(strategyReports.userId, userId),
        eq(strategyReports.week, week),
        isNull(strategyReports.projectId),
      ))
      .orderBy(desc(strategyReports.createdAt))
      .limit(1);
    return report;
  }

  async dismissWeeklyBriefing(userId: string, week: string): Promise<void> {
    await db.update(strategyReports)
      .set({ dismissed: true })
      .where(and(
        eq(strategyReports.userId, userId),
        eq(strategyReports.week, week),
        isNull(strategyReports.projectId),
      ));
  }

  // Saved articles
  async getSavedArticles(userId: string, category?: string): Promise<SavedArticle[]> {
    const conditions = [eq(savedArticles.userId, userId)];
    if (category && category !== 'all') conditions.push(eq(savedArticles.category, category));
    return await db.select().from(savedArticles)
      .where(and(...conditions))
      .orderBy(desc(savedArticles.createdAt));
  }

  async createSavedArticle(article: InsertSavedArticle): Promise<SavedArticle> {
    const [newArticle] = await db.insert(savedArticles).values(article).returning();
    return newArticle;
  }

  async updateSavedArticle(id: number, userId: string, updates: Partial<SavedArticle>): Promise<SavedArticle | null> {
    const [updated] = await db.update(savedArticles)
      .set({ ...updates, updatedAt: new Date() })
      .where(and(eq(savedArticles.id, id), eq(savedArticles.userId, userId)))
      .returning();
    return updated || null;
  }

  async deleteSavedArticle(id: number, userId: string): Promise<boolean> {
    const result = await db.delete(savedArticles)
      .where(and(eq(savedArticles.id, id), eq(savedArticles.userId, userId)));
    return (result.rowCount ?? 0) > 0;
  }

  async getSavedArticleById(id: number, userId: string): Promise<SavedArticle | undefined> {
    const [article] = await db.select().from(savedArticles)
      .where(and(eq(savedArticles.id, id), eq(savedArticles.userId, userId)));
    return article;
  }

  async markArticleAsRead(id: number, userId: string, isRead: boolean): Promise<SavedArticle | null> {
    const [updated] = await db.update(savedArticles)
      .set({ isRead, updatedAt: new Date() })
      .where(and(eq(savedArticles.id, id), eq(savedArticles.userId, userId)))
      .returning();
    return updated || null;
  }

  async toggleArticleFavorite(id: number, userId: string, isFavorite: boolean): Promise<SavedArticle | null> {
    const [updated] = await db.update(savedArticles)
      .set({ isFavorite, updatedAt: new Date() })
      .where(and(eq(savedArticles.id, id), eq(savedArticles.userId, userId)))
      .returning();
    return updated || null;
  }

  // Social account operations
  // Déchiffre les jetons d'un compte renvoyé par la DB (cf. token-crypto.ts).
  private decryptSocialAccount(account: SocialAccount): SocialAccount {
    return {
      ...account,
      accessToken: decryptToken(account.accessToken) as string,
      refreshToken: decryptToken(account.refreshToken),
    };
  }

  async getSocialAccounts(userId: string): Promise<SocialAccount[]> {
    const rows = await db.select().from(socialAccounts)
      .where(eq(socialAccounts.userId, userId))
      .orderBy(desc(socialAccounts.createdAt));
    return rows.map(r => this.decryptSocialAccount(r));
  }

  async createSocialAccount(account: InsertSocialAccount): Promise<SocialAccount> {
    const values = {
      ...account,
      accessToken: encryptToken(account.accessToken),
      refreshToken: encryptNullable(account.refreshToken),
    };
    const [newAccount] = await db.insert(socialAccounts).values(values).returning();
    return this.decryptSocialAccount(newAccount);
  }

  async updateSocialAccount(id: number, userId: string, updates: Partial<SocialAccount>): Promise<SocialAccount | null> {
    const enc: Partial<SocialAccount> = { ...updates };
    if (typeof updates.accessToken === "string") enc.accessToken = encryptToken(updates.accessToken);
    if (updates.refreshToken !== undefined) enc.refreshToken = encryptNullable(updates.refreshToken);
    const [updated] = await db.update(socialAccounts)
      .set({ ...enc, updatedAt: new Date() })
      .where(and(eq(socialAccounts.id, id), eq(socialAccounts.userId, userId)))
      .returning();
    return updated ? this.decryptSocialAccount(updated) : null;
  }

  /** Communauté (chantier 4) : pas de clé étrangère vers social_accounts depuis 0067, nettoyage explicite. */
  private async supprimerCommunauteDesComptes(ex: any, ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    await ex.delete(messagesCommunaute).where(inArray(messagesCommunaute.socialAccountId, ids));
    await ex.delete(reglagesCommunaute).where(inArray(reglagesCommunaute.socialAccountId, ids));
  }

  async deleteSocialAccount(id: number, userId: string): Promise<boolean> {
    return await db.transaction(async (tx) => {
      await this.detacherPostsDesComptes(tx, userId, [id]);
      const [compte] = await tx.select({ id: socialAccounts.id }).from(socialAccounts)
        .where(and(eq(socialAccounts.id, id), eq(socialAccounts.userId, userId)));
      if (compte) await this.supprimerCommunauteDesComptes(tx, [compte.id]);
      const result = await tx.delete(socialAccounts)
        .where(and(eq(socialAccounts.id, id), eq(socialAccounts.userId, userId)));
      return (result.rowCount ?? 0) > 0;
    });
  }

  // Suppression de tous les comptes liés à un identifiant utilisateur de plateforme
  // (utilisé par le callback Meta data deletion : signed_request.user_id).
  async deleteSocialAccountsByPlatformUserId(platformUserId: string): Promise<number> {
    return await db.transaction(async (tx) => {
      const vises = await tx.select({ id: socialAccounts.id }).from(socialAccounts)
        .where(eq(socialAccounts.platformUserId, platformUserId));
      await this.supprimerCommunauteDesComptes(tx, vises.map((v) => v.id));
      const result = await tx.delete(socialAccounts)
        .where(eq(socialAccounts.platformUserId, platformUserId));
      return result.rowCount ?? 0;
    });
  }

  // ─── Abonnement & accès (Stripe) ───────────────────────────────────────────

  async getSubscription(userId: string): Promise<Subscription | undefined> {
    const [s] = await db.select().from(subscriptions).where(eq(subscriptions.userId, userId));
    return s;
  }

  async upsertSubscription(sub: InsertSubscription): Promise<Subscription> {
    const existing = await this.getSubscription(sub.userId);
    if (existing) {
      const [updated] = await db.update(subscriptions)
        .set({ ...sub, updatedAt: new Date() })
        .where(eq(subscriptions.userId, sub.userId))
        .returning();
      return updated;
    }
    const [created] = await db.insert(subscriptions).values(sub).returning();
    return created;
  }

  // Fixe le plan prospection. Upsert : crée une ligne minimale si l'abonnement n'existe pas
  // encore (ex: utilisateur en essai sans objet Stripe complet).
  async setProspectionPlan(userId: string, plan: "base" | "enrichissement"): Promise<void> {
    await db.insert(subscriptions)
      .values({ userId, prospectionPlan: plan })
      .onConflictDoUpdate({
        target: subscriptions.userId,
        set: { prospectionPlan: plan, updatedAt: new Date() },
      });
  }

  async recordProspectionUsage(entry: InsertProspectionUsage): Promise<void> {
    await db.insert(prospectionUsage).values(entry);
  }

  async countProspectionOperationsSince(
    userId: string,
    operationTypes: string[],
    since: Date,
  ): Promise<number> {
    if (operationTypes.length === 0) return 0;
    const [row] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(prospectionUsage)
      .where(and(
        eq(prospectionUsage.userId, userId),
        inArray(prospectionUsage.operationType, operationTypes),
        gte(prospectionUsage.createdAt, since),
      ));
    return row?.n ?? 0;
  }

  async setUserRole(userId: string, role: string): Promise<void> {
    await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.id, userId));
  }

  async setUserRoleByEmail(email: string, role: string): Promise<boolean> {
    const res = await db.update(users).set({ role, updatedAt: new Date() }).where(eq(users.email, email));
    return (res.rowCount ?? 0) > 0;
  }

  async getAccessCodeByCode(code: string): Promise<AccessCode | undefined> {
    const [c] = await db.select().from(accessCodes).where(eq(accessCodes.code, code));
    return c;
  }

  async createAccessCode(input: { code: string; label?: string; maxRedemptions?: number | null; expiresAt?: Date | null }): Promise<AccessCode> {
    const [c] = await db.insert(accessCodes).values({
      code: input.code,
      label: input.label ?? null,
      maxRedemptions: input.maxRedemptions ?? null,
      expiresAt: input.expiresAt ?? null,
    }).returning();
    return c;
  }

  async hasRedeemed(codeId: number, userId: string): Promise<boolean> {
    const [r] = await db.select().from(accessCodeRedemptions)
      .where(and(eq(accessCodeRedemptions.codeId, codeId), eq(accessCodeRedemptions.userId, userId)));
    return !!r;
  }

  async recordRedemption(codeId: number, userId: string): Promise<void> {
    await db.insert(accessCodeRedemptions).values({ codeId, userId });
    await db.update(accessCodes)
      .set({ redemptionCount: sql`${accessCodes.redemptionCount} + 1` })
      .where(eq(accessCodes.id, codeId));
  }

  async isStripeEventProcessed(eventId: string): Promise<boolean> {
    const [e] = await db.select().from(processedStripeEvents).where(eq(processedStripeEvents.eventId, eventId));
    return !!e;
  }

  async markStripeEventProcessed(eventId: string): Promise<void> {
    await db.insert(processedStripeEvents).values({ eventId }).onConflictDoNothing();
  }

  async getSocialAccountById(id: number, userId: string): Promise<SocialAccount | undefined> {
    const [account] = await db.select().from(socialAccounts)
      .where(and(eq(socialAccounts.id, id), eq(socialAccounts.userId, userId)));
    return account ? this.decryptSocialAccount(account) : undefined;
  }

  async getSocialAccountByPlatform(userId: string, platform: string, projectId: number | null = null): Promise<SocialAccount | undefined> {
    const [account] = await db.select().from(socialAccounts)
      .where(and(
        eq(socialAccounts.userId, userId), eq(socialAccounts.platform, platform),
        projectId == null ? isNull(socialAccounts.projectId) : eq(socialAccounts.projectId, projectId),
      ));
    return account ? this.decryptSocialAccount(account) : undefined;
  }

  async getRapports(userId: string, projectId: number): Promise<RapportClient[]> {
    return db.select().from(rapportsClient)
      .where(and(eq(rapportsClient.userId, userId), eq(rapportsClient.projectId, projectId)))
      .orderBy(desc(rapportsClient.mois));
  }

  async getRapport(userId: string, projectId: number, mois: string): Promise<RapportClient | undefined> {
    const [r] = await db.select().from(rapportsClient)
      .where(and(eq(rapportsClient.userId, userId), eq(rapportsClient.projectId, projectId), eq(rapportsClient.mois, mois)));
    return r;
  }

  async enregistrerBrouillonRapport(userId: string, projectId: number, mois: string, v: { donnees: unknown; sections: unknown }): Promise<RapportClient | undefined> {
    const [r] = await db.insert(rapportsClient)
      .values({ userId, projectId, mois, statut: 'brouillon', donnees: v.donnees as any, sections: v.sections as any })
      .onConflictDoUpdate({
        target: [rapportsClient.userId, rapportsClient.projectId, rapportsClient.mois],
        set: { donnees: v.donnees as any, sections: v.sections as any, updatedAt: new Date() },
        // Condition dans la requête : un rapport publié (que le client a peut-être lu) ne bouge pas.
        setWhere: eq(rapportsClient.statut, 'brouillon'),
      })
      .returning();
    return r;
  }

  async updateRapport(userId: string, projectId: number, mois: string, patch: Partial<RapportClient>, opts: { siBrouillon?: boolean } = {}): Promise<RapportClient | undefined> {
    const { id: _i, userId: _u, projectId: _p, mois: _m, createdAt: _c, ...champs } = patch as any;
    const conds = [eq(rapportsClient.userId, userId), eq(rapportsClient.projectId, projectId), eq(rapportsClient.mois, mois)];
    if (opts.siBrouillon) conds.push(eq(rapportsClient.statut, 'brouillon'));
    const [r] = await db.update(rapportsClient).set({ ...champs, updatedAt: new Date() })
      .where(and(...conds))
      .returning();
    return r;
  }

  async deleteRapport(userId: string, projectId: number, mois: string): Promise<boolean> {
    const res = await db.delete(rapportsClient)
      .where(and(eq(rapportsClient.userId, userId), eq(rapportsClient.projectId, projectId), eq(rapportsClient.mois, mois)));
    return (res.rowCount ?? 0) > 0;
  }

  async getRapportParJeton(jeton: string): Promise<RapportClient | undefined> {
    const [r] = await db.select().from(rapportsClient).where(eq(rapportsClient.jeton, jeton));
    return r;
  }

  async getConnexionsProjetDe(userId: string): Promise<ConnexionProjet[]> {
    return db.select().from(connexionsProjet).where(eq(connexionsProjet.userId, userId));
  }

  async getConnexionProjet(userId: string, projectId: number): Promise<ConnexionProjet | undefined> {
    const [row] = await db.select().from(connexionsProjet)
      .where(and(eq(connexionsProjet.userId, userId), eq(connexionsProjet.projectId, projectId)));
    return row;
  }

  async upsertConnexionProjet(userId: string, projectId: number, patch: Partial<ConnexionProjet>): Promise<ConnexionProjet> {
    const { id: _id, userId: _u, projectId: _p, createdAt: _c, ...champs } = patch as any;
    const [row] = await db.insert(connexionsProjet)
      .values({ ...champs, userId, projectId })
      .onConflictDoUpdate({
        target: [connexionsProjet.userId, connexionsProjet.projectId],
        set: { ...champs, updatedAt: new Date() },
      })
      .returning();
    return row;
  }

  // ─── Réception des webhooks Unipile ─────────────────────────────────────────

  async trouverCompteUnipile(accountId: string) {
    const [p] = await db.select({ userId: userPreferences.userId, li: userPreferences.linkedinUnipileAccountId, em: userPreferences.emailUnipileAccountId })
      .from(userPreferences)
      .where(or(eq(userPreferences.linkedinUnipileAccountId, accountId), eq(userPreferences.emailUnipileAccountId, accountId)))
      .limit(1);
    if (p) return { userId: p.userId, projectId: null, canal: (p.li === accountId ? "linkedin" : "email") as "linkedin" | "email" };
    const [c] = await db.select({ userId: connexionsProjet.userId, projectId: connexionsProjet.projectId, li: connexionsProjet.linkedinUnipileAccountId })
      .from(connexionsProjet)
      .where(or(eq(connexionsProjet.linkedinUnipileAccountId, accountId), eq(connexionsProjet.emailUnipileAccountId, accountId)))
      .limit(1);
    if (c) return { userId: c.userId, projectId: c.projectId, canal: (c.li === accountId ? "linkedin" : "email") as "linkedin" | "email" };
    return null;
  }

  /** Lead non archivé de l'utilisatrice, déjà contacté pour de vrai ou déjà en conversation. */
  private leadContacte() {
    return and(
      isNull(leads.archivedAt),
      or(
        sql`exists (select 1 from ${outreachMessages} where ${outreachMessages.leadId} = ${leads.id} and ${outreachMessages.sentAt} is not null)`,
        sql`exists (select 1 from ${inboxConversations} where ${inboxConversations.leadId} = ${leads.id})`,
      ),
    );
  }

  async leadParFilReponse(userId: string, ids: string[]): Promise<number | null> {
    if (!ids.length) return null;
    const [o] = await db.select({ leadId: outreachMessages.leadId }).from(outreachMessages)
      .innerJoin(leads, eq(leads.id, outreachMessages.leadId))
      .where(and(
        eq(outreachMessages.userId, userId),
        isNull(leads.archivedAt),
        or(inArray(outreachMessages.providerThreadId, ids), inArray(outreachMessages.providerMessageId, ids)),
      ))
      .orderBy(desc(outreachMessages.sentAt))
      .limit(1);
    if (o) return o.leadId;
    const [c] = await db.select({ leadId: inboxConversations.leadId }).from(inboxConversations)
      .innerJoin(leads, eq(leads.id, inboxConversations.leadId))
      .where(and(eq(inboxConversations.userId, userId), isNull(leads.archivedAt), inArray(inboxConversations.providerChatId, ids)))
      .limit(1);
    return c?.leadId ?? null;
  }

  async leadContacteParLinkedinProviderId(userId: string, providerId: string): Promise<number | null> {
    const [l] = await db.select({ id: leads.id }).from(leads)
      .where(and(eq(leads.userId, userId), eq(leads.linkedinProviderId, providerId), this.leadContacte()))
      .orderBy(desc(leads.updatedAt)).limit(1);
    return l?.id ?? null;
  }

  async leadContacteParLinkedinPublicId(userId: string, publicId: string): Promise<number | null> {
    const cible = publicId.toLowerCase();
    // L'URL en base peut être encodée (« %C3%A9 ») ou non : on cherche les deux formes.
    const motif = (t: string) => "%" + t.replace(/[\\%_]/g, (c) => "\\" + c) + "%";
    const candidats = await db.select({ id: leads.id, url: leads.linkedinUrl }).from(leads)
      .where(and(
        eq(leads.userId, userId),
        or(sql`${leads.linkedinUrl} ilike ${motif(publicId)}`, sql`${leads.linkedinUrl} ilike ${motif(encodeURIComponent(publicId))}`),
        this.leadContacte(),
      ))
      .orderBy(desc(leads.updatedAt)).limit(20);
    const l = candidats.find((c) => publicIdFromUrl(c.url)?.replace(/\/+$/, "").toLowerCase() === cible);
    return l?.id ?? null;
  }

  async leadContacteParEmail(userId: string, email: string): Promise<number | null> {
    const [l] = await db.select({ id: leads.id }).from(leads)
      .where(and(eq(leads.userId, userId), sql`lower(regexp_replace(${leads.email}, '\\s', '', 'g')) = ${email}`, this.leadContacte()))
      .orderBy(desc(leads.updatedAt)).limit(1);
    return l?.id ?? null;
  }

  async inboxMessageExiste(providerMessageId: string): Promise<boolean> {
    const [m] = await db.select({ id: inboxMessages.id }).from(inboxMessages)
      .where(eq(inboxMessages.providerMessageId, providerMessageId)).limit(1);
    return !!m;
  }

  async getInboxConversation(leadId: number, channel: string): Promise<InboxConversation | undefined> {
    const [c] = await db.select().from(inboxConversations)
      .where(and(eq(inboxConversations.leadId, leadId), eq(inboxConversations.channel, channel)));
    return c;
  }

  async enregistrerEntrantInbox(
    convRow: InsertInboxConversation, msg: Omit<InsertInboxMessage, "conversationId">, plan: PlanEntrant,
  ): Promise<InboxConversation | null> {
    return db.transaction(async (tx) => {
      await tx.insert(inboxConversations).values(convRow).onConflictDoNothing();
      const [conv] = await tx.select().from(inboxConversations)
        .where(and(eq(inboxConversations.leadId, convRow.leadId), eq(inboxConversations.channel, convRow.channel)))
        .for("update");
      if (!conv) throw new Error("conversation introuvable après insertion");
      const ins = await tx.insert(inboxMessages).values({ ...msg, conversationId: conv.id })
        .onConflictDoNothing().returning({ id: inboxMessages.id });
      if (!ins.length) return null; // déjà traité par une autre livraison du webhook
      const [state] = await tx.select().from(leadSequenceState)
        .where(eq(leadSequenceState.leadId, convRow.leadId)).for("update");
      const p = plan(state, conv);
      if (p.state && state) {
        await tx.update(leadSequenceState).set({ ...p.state, updatedAt: new Date() })
          .where(and(
            eq(leadSequenceState.leadId, convRow.leadId),
            notInArray(leadSequenceState.status, statutsNonEcrasables(p.state.status)),
          ));
      }
      const { id: _id, userId: _u, leadId: _l, channel: _c, createdAt: _cr, ...champs } = p.conv as any;
      if (!Object.keys(champs).length) return conv;
      const [maj] = await tx.update(inboxConversations).set(champs).where(eq(inboxConversations.id, conv.id)).returning();
      return maj ?? conv;
    });
  }

  async attacherTacheInbox(conversationId: number, ancien: number | null, nouveau: number): Promise<boolean> {
    const res = await db.update(inboxConversations).set({ taskId: nouveau })
      .where(and(
        eq(inboxConversations.id, conversationId),
        ancien == null ? isNull(inboxConversations.taskId) : eq(inboxConversations.taskId, ancien),
      ))
      .returning({ id: inboxConversations.id });
    return res.length > 0;
  }

  async updateInboxConversation(id: number, patch: Partial<InboxConversation>): Promise<void> {
    const { id: _id, userId: _u, leadId: _l, channel: _c, createdAt: _cr, ...champs } = patch as any;
    if (!Object.keys(champs).length) return;
    await db.update(inboxConversations).set(champs).where(eq(inboxConversations.id, id));
  }

  async ajouterInboxMessage(row: InsertInboxMessage): Promise<boolean> {
    const ins = await db.insert(inboxMessages).values(row).onConflictDoNothing().returning({ id: inboxMessages.id });
    return ins.length > 0;
  }

  async dernierEntrantInboxAt(conversationId: number): Promise<Date | null> {
    const [m] = await db.select({ at: inboxMessages.sentAt }).from(inboxMessages)
      .where(and(eq(inboxMessages.conversationId, conversationId), eq(inboxMessages.sens, "entrant")))
      .orderBy(desc(inboxMessages.sentAt)).limit(1);
    return m?.at ?? null;
  }

  async getInboxConversationParId(id: number, userId: string): Promise<InboxConversation | undefined> {
    const [c] = await db.select().from(inboxConversations)
      .where(and(eq(inboxConversations.id, id), eq(inboxConversations.userId, userId)));
    return c;
  }

  async getInboxMessages(conversationId: number): Promise<InboxMessage[]> {
    return db.select().from(inboxMessages)
      .where(eq(inboxMessages.conversationId, conversationId))
      .orderBy(inboxMessages.sentAt, inboxMessages.id);
  }

  async listerConversationsInbox(userId: string, filtre: { projectId?: number; statut?: string } = {}): Promise<ConversationInboxListe[]> {
    // Corps assez long pour retrouver le texte nouveau sous la citation ; l'extrait (160) est
    // calculé ensuite par extraitDe (sans l'historique cité).
    const corps = sql<string | null>`(select left(${inboxMessages.body}, 4000) from ${inboxMessages}
      where ${inboxMessages.conversationId} = ${inboxConversations.id}
      order by ${inboxMessages.sentAt} desc, ${inboxMessages.id} desc limit 1)`;
    const lignes = await db.select({
      id: inboxConversations.id, leadId: inboxConversations.leadId, leadName: leads.name, company: leads.company,
      channel: inboxConversations.channel, statut: inboxConversations.statut, nonLu: inboxConversations.nonLu,
      corps, lastMessageAt: inboxConversations.lastMessageAt, projectId: inboxConversations.projectId,
      campaignId: prospectionCampaigns.id, campaignName: prospectionCampaigns.name,
    }).from(inboxConversations)
      .innerJoin(leads, eq(leads.id, inboxConversations.leadId))
      .leftJoin(prospectionCampaigns, and(
        eq(prospectionCampaigns.id, leads.prospectionCampaignId),
        eq(prospectionCampaigns.userId, userId),
      ))
      .where(and(
        eq(inboxConversations.userId, userId),
        ...(filtre.projectId != null ? [eq(inboxConversations.projectId, filtre.projectId)] : []),
        ...(filtre.statut ? [eq(inboxConversations.statut, filtre.statut)] : []),
      ))
      .orderBy(
        sql`case when ${inboxConversations.statut} = 'a_traiter' then 0 else 1 end`,
        sql`${inboxConversations.lastMessageAt} desc nulls last`,
        desc(inboxConversations.id),
      );
    return lignes.map(({ corps: c, ...l }) => ({ ...l, extrait: extraitDe(c) }));
  }

  async compterInboxATraiter(userId: string): Promise<number> {
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(inboxConversations)
      .where(and(eq(inboxConversations.userId, userId), eq(inboxConversations.statut, "a_traiter")));
    return Number(r?.n ?? 0);
  }

  async requalifierDernierEntrantInbox(conversationId: number, nature: string): Promise<boolean> {
    const [dernier] = await db.select({ id: inboxMessages.id }).from(inboxMessages)
      .where(and(eq(inboxMessages.conversationId, conversationId), eq(inboxMessages.sens, "entrant")))
      .orderBy(desc(inboxMessages.sentAt), desc(inboxMessages.id)).limit(1);
    if (!dernier) return false;
    await db.update(inboxMessages).set({ nature }).where(eq(inboxMessages.id, dernier.id));
    return true;
  }

  async finaliserEnvoiInbox(cleAttente: string, providerId: string | null, sentAt: Date): Promise<void> {
    await db.transaction(async (tx) => {
      if (providerId) {
        const [echo] = await tx.select({ id: inboxMessages.id }).from(inboxMessages)
          .where(eq(inboxMessages.providerMessageId, providerId)).limit(1);
        if (echo) {
          // L'écho du webhook est arrivé avant : il tient lieu de message envoyé.
          await tx.delete(inboxMessages).where(eq(inboxMessages.providerMessageId, cleAttente));
          return;
        }
      }
      await tx.update(inboxMessages)
        .set({ providerMessageId: providerId ?? cleAttente, nature: "nous", sentAt })
        .where(eq(inboxMessages.providerMessageId, cleAttente));
    });
  }

  async supprimerInboxMessage(providerMessageId: string): Promise<void> {
    await db.delete(inboxMessages).where(eq(inboxMessages.providerMessageId, providerMessageId));
  }

  /** `etat_avant_reponse` avec la décision `k` remplacée par `valeur` (jsonb) ou retirée (null). */
  private fusionRelance(k: string, valeur: string | null) {
    const col = inboxConversations.etatAvantReponse;
    const relances = valeur == null
      ? sql`coalesce(${col}->'relances', '{}'::jsonb) - ${k}::text`
      : sql`coalesce(${col}->'relances', '{}'::jsonb) || jsonb_build_object(${k}::text, ${valeur}::jsonb)`;
    return sql`coalesce(${col}, '{}'::jsonb) || jsonb_build_object('relances', ${relances})`;
  }

  async reserverRelanceInbox(conversationId: number, messageId: number, now: Date): Promise<boolean> {
    const k = String(messageId);
    const col = inboxConversations.etatAvantReponse;
    const abandon = new Date(now.getTime() - RESERVATION_RELANCE_MS).toISOString();
    const res = await db.update(inboxConversations)
      .set({ etatAvantReponse: this.fusionRelance(k, JSON.stringify({ statut: "en_cours", le: now.toISOString() })) as any })
      .where(and(
        eq(inboxConversations.id, conversationId),
        sql`(${col}->'relances'->${k}::text is null
          or (${col}->'relances'->${k}::text->>'statut' = 'en_cours' and ${col}->'relances'->${k}::text->>'le' < ${abandon}))`,
      ))
      .returning({ id: inboxConversations.id });
    return res.length > 0;
  }

  async ecrireRelanceInbox(conversationId: number, messageId: number, decision: DecisionRelance | null, siEnCoursLe?: string): Promise<void> {
    const k = String(messageId);
    const col = inboxConversations.etatAvantReponse;
    await db.update(inboxConversations)
      .set({ etatAvantReponse: this.fusionRelance(k, decision ? JSON.stringify(decision) : null) as any })
      .where(and(
        eq(inboxConversations.id, conversationId),
        ...(siEnCoursLe != null ? [sql`${col}->'relances'->${k}::text->>'statut' = 'en_cours' and ${col}->'relances'->${k}::text->>'le' = ${siEnCoursLe}`] : []),
      ));
  }

  async refuserRelanceInbox(conversationId: number, messageId: number, now: Date): Promise<boolean> {
    const k = String(messageId);
    const col = inboxConversations.etatAvantReponse;
    const res = await db.update(inboxConversations)
      .set({ etatAvantReponse: this.fusionRelance(k, JSON.stringify({ statut: "refusee", le: now.toISOString() })) as any })
      .where(and(
        eq(inboxConversations.id, conversationId),
        sql`coalesce(${col}->'relances'->${k}::text->>'statut', '') not in ('validee', 'en_cours')`,
      ))
      .returning({ id: inboxConversations.id });
    return res.length > 0;
  }

  async ecrireSuiteInbox(conversationId: number, suite: SuiteReponse): Promise<void> {
    await this.poserSuiteInbox(conversationId, suite);
  }

  async noterTonaliteSuiteInbox(conversationId: number, suite: SuiteReponse): Promise<void> {
    const col = inboxConversations.etatAvantReponse;
    await this.poserSuiteInbox(conversationId, suite, sql`(${col}->'suite'->>'le' is null or ${col}->'suite'->>'le' < ${suite.le}
      or (${col}->'suite'->>'le' = ${suite.le} and ${col}->'suite'->>'choix' is null and ${col}->'suite'->>'statut' is null))`);
  }

  async conclureSuiteInbox(conversationId: number, suite: SuiteReponse): Promise<boolean> {
    const col = inboxConversations.etatAvantReponse;
    return this.poserSuiteInbox(conversationId, suite,
      sql`not coalesce(${col}->'suite'->>'le' = ${suite.le} and ${col}->'suite'->>'statut' is not null, false)`);
  }

  /** Remplace la clé `suite` du jsonb, sans toucher à l'état d'avant ni aux relances. */
  private async poserSuiteInbox(conversationId: number, suite: SuiteReponse, condition?: SQL): Promise<boolean> {
    const col = inboxConversations.etatAvantReponse;
    const res = await db.update(inboxConversations)
      .set({ etatAvantReponse: sql`coalesce(${col}, '{}'::jsonb) || jsonb_build_object('suite', ${JSON.stringify(suite)}::jsonb)` as any })
      .where(and(eq(inboxConversations.id, conversationId), condition))
      .returning({ id: inboxConversations.id });
    return res.length > 0;
  }

  async garderBrouillonSuiteInbox(conversationId: number, le: string, brouillon: NonNullable<SuiteReponse["brouillon"]>): Promise<void> {
    const col = inboxConversations.etatAvantReponse;
    await db.update(inboxConversations)
      .set({ etatAvantReponse: sql`jsonb_set(${col}, '{suite,brouillon}', ${JSON.stringify(brouillon)}::jsonb)` as any })
      .where(and(eq(inboxConversations.id, conversationId), sql`${col}->'suite'->>'le' = ${le}`));
  }

  async effacerEtatAvantReponse(conversationId: number): Promise<void> {
    const col = inboxConversations.etatAvantReponse;
    await db.update(inboxConversations)
      .set({ etatAvantReponse: sql`case when (${col}->'relances') is not null then jsonb_build_object('relances', ${col}->'relances') else null end` as any })
      .where(eq(inboxConversations.id, conversationId));
  }

  async autreReponseEnAttente(leadId: number, conversationId: number): Promise<boolean> {
    const [autreConv] = await db.select({ id: inboxConversations.id }).from(inboxConversations)
      .where(and(
        eq(inboxConversations.leadId, leadId),
        ne(inboxConversations.id, conversationId),
        eq(inboxConversations.statut, "a_traiter"),
      )).limit(1);
    if (autreConv) return true;
    const [reponse] = await db.select({ id: inboxMessages.id }).from(inboxMessages)
      .innerJoin(inboxConversations, eq(inboxConversations.id, inboxMessages.conversationId))
      .where(and(
        eq(inboxConversations.leadId, leadId),
        eq(inboxMessages.sens, "entrant"),
        eq(inboxMessages.nature, "reponse"),
      )).limit(1);
    return !!reponse;
  }

  async deleteLinkedInDraftsForLead(leadId: number, userId: string): Promise<number> {
    const res = await db.delete(outreachMessages).where(and(
      eq(outreachMessages.leadId, leadId),
      eq(outreachMessages.userId, userId),
      eq(outreachMessages.platform, "linkedin"),
      isNull(outreachMessages.sentAt),
    ));
    return res.rowCount ?? 0;
  }

  async marquerSuiviEmail(userId: string, leadId: number, step: number, champ: "openedAt" | "clickedAt", at: Date): Promise<void> {
    const col = champ === "openedAt" ? outreachMessages.openedAt : outreachMessages.clickedAt;
    // Première ouverture / premier clic seulement : jamais d'écrasement.
    await db.update(outreachMessages).set({ [champ]: at } as Partial<OutreachMessage>).where(and(
      eq(outreachMessages.userId, userId),
      eq(outreachMessages.leadId, leadId),
      eq(outreachMessages.platform, "email"),
      eq(outreachMessages.messageType, `step_${step}`),
      isNotNull(outreachMessages.sentAt),
      isNull(col),
    ));
  }

  async deconnecterCompteUnipile(userId: string, projectId: number | null, canal: "email" | "linkedin", at: Date): Promise<void> {
    if (projectId == null) {
      const prefs = await this.getUserPreferences(userId);
      const avant = (prefs?.comptesDeconnectes ?? {}) as Record<string, string>;
      if (avant[canal]) return; // garde la date de la première déconnexion
      await this.upsertUserPreferences(userId, { comptesDeconnectes: { ...avant, [canal]: at.toISOString() } } as any);
    } else {
      const c = await this.getConnexionProjet(userId, projectId);
      const avant = (c?.comptesDeconnectes ?? {}) as Record<string, string>;
      if (avant[canal]) return;
      await this.upsertConnexionProjet(userId, projectId, { comptesDeconnectes: { ...avant, [canal]: at.toISOString() } } as any);
    }
  }

  async reconnecterCompteUnipile(userId: string, projectId: number | null, canal: "email" | "linkedin"): Promise<void> {
    if (projectId == null) {
      const prefs = await this.getUserPreferences(userId);
      if (!(prefs?.comptesDeconnectes as any)?.[canal]) return;
      await this.upsertUserPreferences(userId, { comptesDeconnectes: sansDeconnexion(prefs!.comptesDeconnectes, canal) } as any);
    } else {
      const c = await this.getConnexionProjet(userId, projectId);
      if (!(c?.comptesDeconnectes as any)?.[canal]) return;
      await this.upsertConnexionProjet(userId, projectId, { comptesDeconnectes: sansDeconnexion(c!.comptesDeconnectes, canal) } as any);
    }
  }

  private toSafeSocialAccount(account: SocialAccount): SafeSocialAccount {
    const { accessToken, refreshToken, ...safeAccount } = account;
    return safeAccount;
  }

  async getSafeSocialAccounts(userId: string): Promise<SafeSocialAccount[]> {
    const accounts = await this.getSocialAccounts(userId);
    return accounts.map(a => this.toSafeSocialAccount(a));
  }

  async createSafeSocialAccount(account: InsertSocialAccount): Promise<SafeSocialAccount> {
    const newAccount = await this.createSocialAccount(account);
    return this.toSafeSocialAccount(newAccount);
  }

  async updateSafeSocialAccount(id: number, userId: string, updates: Partial<SocialAccount>): Promise<SafeSocialAccount | null> {
    const updated = await this.updateSocialAccount(id, userId, updates);
    return updated ? this.toSafeSocialAccount(updated) : null;
  }

  async getSafeSocialAccountById(id: number, userId: string): Promise<SafeSocialAccount | undefined> {
    const account = await this.getSocialAccountById(id, userId);
    return account ? this.toSafeSocialAccount(account) : undefined;
  }

  // Media library operations
  async getMediaLibrary(userId: string): Promise<MediaLibrary[]> {
    return await db.select().from(mediaLibrary)
      .where(eq(mediaLibrary.userId, userId))
      .orderBy(desc(mediaLibrary.createdAt));
  }

  async createMediaItem(media: InsertMediaLibrary): Promise<MediaLibrary> {
    const [newMedia] = await db.insert(mediaLibrary).values(media).returning();
    return newMedia;
  }

  async updateMediaItem(id: number, userId: string, updates: Partial<MediaLibrary>): Promise<MediaLibrary | null> {
    const [updated] = await db.update(mediaLibrary)
      .set({ ...updates, updatedAt: new Date() })
      .where(and(eq(mediaLibrary.id, id), eq(mediaLibrary.userId, userId)))
      .returning();
    return updated || null;
  }

  async deleteMediaItem(id: number, userId: string): Promise<boolean> {
    const result = await db.delete(mediaLibrary)
      .where(and(eq(mediaLibrary.id, id), eq(mediaLibrary.userId, userId)));
    return (result.rowCount ?? 0) > 0;
  }

  async getMediaItemById(id: number, userId: string): Promise<MediaLibrary | undefined> {
    const [media] = await db.select().from(mediaLibrary)
      .where(and(eq(mediaLibrary.id, id), eq(mediaLibrary.userId, userId)));
    return media;
  }

  // User Operating Profile operations
  async getUserOperatingProfile(userId: string): Promise<UserOperatingProfile | undefined> {
    const [profile] = await db.select().from(userOperatingProfiles)
      .where(eq(userOperatingProfiles.userId, userId));
    return profile;
  }

  async upsertUserOperatingProfile(userId: string, data: Partial<InsertUserOperatingProfile>): Promise<UserOperatingProfile> {
    const existing = await this.getUserOperatingProfile(userId);
    if (existing) {
      const [updated] = await db.update(userOperatingProfiles)
        .set({ ...data, updatedAt: new Date() })
        .where(eq(userOperatingProfiles.userId, userId))
        .returning();
      return updated;
    } else {
      const [created] = await db.insert(userOperatingProfiles)
        .values({ userId, ...data })
        .returning();
      return created;
    }
  }

  async deleteBrandDna(userId: string): Promise<boolean> {
    const result = await db.delete(brandDna).where(eq(brandDna.userId, userId));
    return (result.rowCount ?? 0) > 0;
  }

  async resetUserOnboardingState(userId: string): Promise<void> {
    console.log(`[reset] Starting full onboarding reset for user ${userId}`);

    await db.transaction(async (tx) => {
      // Ordre FK-safe : on supprime TOUJOURS les enfants avant les parents.
      // (Beaucoup de FK sont en ON DELETE NO ACTION → une seule table enfant oubliée
      //  faisait échouer tout le reset. Liste dérivée du graphe de FK réel.)
      //
      // ⚠️ Cet ordre est décrit dans `server/services/account-reset-plan.ts`
      //    (ACCOUNT_RESET_PLAN). Toute modification ici doit y être reportée :
      //    le test `account-reset-plan.test.ts` confronte le plan au graphe de FK
      //    du schéma et échoue si une table enfant n'est pas couverte.

      // IDs nécessaires pour les tables sans user_id.
      const projRows = await tx.select({ id: projects.id }).from(projects).where(eq(projects.userId, userId));
      const projectIds = projRows.map((p) => p.id);
      const mileRows = await tx.select({ id: projectMilestones.id }).from(projectMilestones).where(eq(projectMilestones.userId, userId));
      const milestoneIds = mileRows.map((m) => m.id);
      const listRows = await tx.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.userId, userId));
      const listIds = listRows.map((l) => l.id);
      const personaRows = await tx.select({ id: targetPersonas.id }).from(targetPersonas).where(eq(targetPersonas.userId, userId));
      const personaIds = personaRows.map((p) => p.id);
      const leadRows = await tx.select({ id: leads.id }).from(leads).where(eq(leads.userId, userId));
      const leadIds = leadRows.map((l) => l.id);

      // ── Phase 1 : libérer les FK des enregistrements qu'on GARDE ──────────────
      // Seuls survivent : le compte, l'abonnement, les réglages et les connexions
      // (comptes sociaux, Google Calendar). Tout le contenu part.
      console.log(`[reset] phase 1: clearing kept references (preferences)`);
      await tx.update(userPreferences)
        .set({ activeProjectId: null })
        .where(eq(userPreferences.userId, userId));

      // ── Phase 2 : mémoire, captures et contenus transverses ───────────────────
      // behavioral_signals et business_memory référencent quick_capture_entries,
      // qui référence tasks et projects → ce bloc passe en premier.
      console.log(`[reset] phase 2: memory, captures, cross-cutting content`);
      await tx.delete(behavioralSignals).where(eq(behavioralSignals.userId, userId));   // capture_entry_id
      await tx.delete(businessMemory).where(eq(businessMemory.userId, userId));         // source_entry_id
      await tx.delete(quickCaptureEntries).where(eq(quickCaptureEntries.userId, userId)); // task_id/project_id
      await tx.delete(companionConversations).where(eq(companionConversations.userId, userId));
      await tx.delete(savedArticles).where(eq(savedArticles.userId, userId));
      await tx.delete(metrics).where(eq(metrics.userId, userId));
      await tx.delete(weekends).where(eq(weekends.userId, userId)); // choix, prénom, réponses
      await tx.delete(dayAvailability).where(eq(dayAvailability.userId, userId));
      // ⚠️ les objets R2 correspondants ne sont pas supprimés (seules les lignes le sont)
      await tx.delete(evenementsAgendaFaits).where(eq(evenementsAgendaFaits.userId, userId)); // état « fait » d'événements d'agenda
      await tx.delete(livrables).where(eq(livrables.userId, userId));                   // task_id/project_id/media_id
      await tx.delete(reelsEdito).where(eq(reelsEdito.userId, userId));                 // media_id
      await tx.delete(mediaLibrary).where(eq(mediaLibrary.userId, userId));
      // Ledger de coûts prospection : remet aussi le compteur LinkedIn hebdo à zéro.
      await tx.delete(prospectionUsage).where(eq(prospectionUsage.userId, userId));

      // ── Phase 3 : enfants de TASKS, puis tasks ────────────────────────────────
      console.log(`[reset] phase 3: task children + tasks`);
      await tx.delete(companionPendingMessages).where(eq(companionPendingMessages.userId, userId)); // related_task_id → tasks
      await tx.delete(taskWorkspaceEntries).where(eq(taskWorkspaceEntries.userId, userId));         // task_id/project_id
      await tx.delete(taskFeedback).where(eq(taskFeedback.userId, userId));                         // project_id
      await tx.delete(taskScheduleEvents).where(eq(taskScheduleEvents.userId, userId));             // task_id (NOT NULL)
      // task_dependencies → tasks en CASCADE (auto)
      await tx.delete(tasks).where(eq(tasks.userId, userId));

      // ── Phase 4 : enfants de LEADS, puis leads ────────────────────────────────
      console.log(`[reset] phase 4: lead children + leads`);
      if (leadIds.length > 0) {
        await tx.delete(leadStepMessages).where(inArray(leadStepMessages.leadId, leadIds)); // lead_id (NOT NULL, pas de user_id)
      }
      await tx.delete(outreachStepSends).where(eq(outreachStepSends.userId, userId)); // réservations d'envoi
      // Désinscrits → « ne plus contacter » (survit à la remise à zéro) avant d'effacer leur trace.
      await bloquerDesinscritsAvantSuppression(tx, eq(leadSequenceState.userId, userId));
      await tx.delete(leadSequenceState).where(eq(leadSequenceState.userId, userId)); // lead_id (NOT NULL)
      await tx.delete(outreachMessages).where(eq(outreachMessages.userId, userId));   // lead_id (NOT NULL)
      await tx.delete(leads).where(eq(leads.userId, userId));

      // ── Phase 5 : content, puis campagnes (content/tasks les référencent) ─────
      console.log(`[reset] phase 5: content + campaigns`);
      // content_reception.content_id est en ON DELETE CASCADE, mais project_id ne l'est
      // pas → suppression explicite avant projects (Phase 10).
      if (projectIds.length > 0) {
        await tx.delete(contentReception).where(inArray(contentReception.projectId, projectIds));
      }
      await tx.delete(content).where(eq(content.userId, userId));                 // campaign_id, project_id
      await tx.delete(campaigns).where(eq(campaigns.userId, userId));             // project_id
      await tx.delete(campaignSequenceSteps).where(eq(campaignSequenceSteps.userId, userId)); // campaign_id (NOT NULL)
      await tx.delete(prospectionCampaigns).where(eq(prospectionCampaigns.userId, userId)); // project_id

      // ── Phase 6 : jalons (conditions avant milestones) + triggers ─────────────
      console.log(`[reset] phase 6: milestones`);
      if (milestoneIds.length > 0) {
        await tx.delete(milestoneConditions).where(inArray(milestoneConditions.milestoneId, milestoneIds));
      }
      await tx.delete(projectMilestones).where(eq(projectMilestones.userId, userId)); // project_id
      await tx.delete(milestoneTriggers).where(eq(milestoneTriggers.userId, userId)); // project_id

      // ── Phase 7 : task lists (items avant lists) ──────────────────────────────
      console.log(`[reset] phase 7: task lists`);
      if (listIds.length > 0) {
        await tx.delete(taskListItems).where(inArray(taskListItems.listId, listIds));
      }
      await tx.delete(taskLists).where(eq(taskLists.userId, userId)); // project_id

      // ── Phase 8 : personas ────────────────────────────────────────────────────
      console.log(`[reset] phase 8: personas`);
      if (personaIds.length > 0) {
        await tx.delete(personaStrategyMapping).where(inArray(personaStrategyMapping.targetPersonaId, personaIds));
      }
      await tx.delete(personaAnalysisResults).where(eq(personaAnalysisResults.userId, userId));
      await tx.delete(targetPersonas).where(eq(targetPersonas.userId, userId)); // project_id

      // ── Phase 9 : autres enfants de PROJECTS ──────────────────────────────────
      console.log(`[reset] phase 9: remaining project children`);
      if (projectIds.length > 0) {
        await tx.delete(projectGoals).where(inArray(projectGoals.projectId, projectIds));
        await tx.delete(projectStrategyProfiles).where(inArray(projectStrategyProfiles.projectId, projectIds));
      }
      await tx.delete(clients).where(eq(clients.userId, userId));                 // parent_project_id
      await tx.delete(recurringRituals).where(eq(recurringRituals.userId, userId)); // tasks déjà supprimées (phase 3)
      // competitor_reception.competitor_id est en ON DELETE CASCADE (géré par Postgres).
      if (projectIds.length > 0) {
        await tx.delete(competitors).where(inArray(competitors.projectId, projectIds));
      }
      await tx.delete(strategyReports).where(eq(strategyReports.userId, userId)); // project_id
      await tx.delete(brandDna).where(eq(brandDna.userId, userId));               // project_id (AVANT projects!)
      await tx.delete(memoryEntries).where(eq(memoryEntries.userId, userId));     // mémoire Naya (reset all data)
      // conversion_attributions.conversion_id est en ON DELETE CASCADE (géré par Postgres),
      // mais brand_conversions.project_id ne l'est pas → suppression explicite avant projects.
      if (projectIds.length > 0) {
        await tx.delete(brandConversions).where(inArray(brandConversions.projectId, projectIds));
      }
      // Preuves (project_id sans cascade) et apprentissage de rédaction, propres au compte.
      await tx.delete(projectProofs).where(eq(projectProofs.userId, userId));
      await tx.delete(prospectionMessageFeedback).where(eq(prospectionMessageFeedback.userId, userId));
      await tx.delete(prospectionLearnedRules).where(eq(prospectionLearnedRules.userId, userId));
      await tx.delete(routineRuns).where(eq(routineRuns.userId, userId));
      await tx.delete(veilleConstats).where(eq(veilleConstats.userId, userId));
      await tx.delete(veilleReleves).where(eq(veilleReleves.userId, userId));
      await tx.delete(veilleItems).where(eq(veilleItems.userId, userId));
      await tx.delete(fondations).where(eq(fondations.userId, userId));
      await tx.delete(mesuresMensuelles).where(eq(mesuresMensuelles.userId, userId));
      // Connexions des projets client : elles partent avec leurs projets. Les comptes
      // sociaux de l'utilisatrice elle-même (project_id nul) restent, comme avant.
      await tx.delete(connexionsProjet).where(eq(connexionsProjet.userId, userId));
      await tx.delete(rapportsClient).where(eq(rapportsClient.userId, userId));
      await tx.delete(socialAccounts).where(and(eq(socialAccounts.userId, userId), isNotNull(socialAccounts.projectId)));
      await tx.delete(routines).where(eq(routines.userId, userId));

      // ── Phase 10 : projects ────────────────────────────────────────────────────
      console.log(`[reset] phase 10: projects`);
      await tx.delete(projects).where(eq(projects.userId, userId));

      // ── Phase 11 : profil opératoire ──────────────────────────────────────────
      console.log(`[reset] phase 11: operating profile`);
      await tx.delete(userOperatingProfiles).where(eq(userOperatingProfiles.userId, userId));
    });

    console.log(`[reset] Onboarding reset complete for user ${userId}`);
  }

  async deleteUser(userId: string): Promise<boolean> {
    // Cascade: delete all user data first, then the user record
    await db.delete(behavioralSignals).where(eq(behavioralSignals.userId, userId));
    await db.delete(userOperatingProfiles).where(eq(userOperatingProfiles.userId, userId));
    await db.delete(quickCaptureEntries).where(eq(quickCaptureEntries.userId, userId));
    await db.delete(taskScheduleEvents).where(eq(taskScheduleEvents.userId, userId));
    await db.delete(tasks).where(eq(tasks.userId, userId));
    await db.delete(brandDna).where(eq(brandDna.userId, userId));
    await db.delete(userPreferences).where(eq(userPreferences.userId, userId));
    // Delete project goals via projects
    const userProjects = await db.select().from(projects).where(eq(projects.userId, userId));
    for (const p of userProjects) {
      await db.delete(projectGoals).where(eq(projectGoals.projectId, p.id));
      await db.delete(projectStrategyProfiles).where(eq(projectStrategyProfiles.projectId, p.id));
    }
    await db.delete(projects).where(eq(projects.userId, userId));
    await db.delete(personaAnalysisResults).where(eq(personaAnalysisResults.userId, userId));
    await db.delete(targetPersonas).where(eq(targetPersonas.userId, userId));
    // Mode agence : connexions et rapports des projets client (leurs clés pointent sur users).
    await db.delete(connexionsProjet).where(eq(connexionsProjet.userId, userId));
    await db.delete(rapportsClient).where(eq(rapportsClient.userId, userId));
    const result = await db.delete(users).where(eq(users.id, userId));
    return (result.rowCount ?? 0) > 0;
  }

  // Behavioral Signal operations
  async createBehavioralSignal(data: InsertBehavioralSignal): Promise<BehavioralSignal> {
    const [signal] = await db.insert(behavioralSignals).values(data).returning();
    return signal;
  }

  async getBehavioralSignals(userId: string, limit = 20): Promise<BehavioralSignal[]> {
    return await db.select().from(behavioralSignals)
      .where(eq(behavioralSignals.userId, userId))
      .orderBy(desc(behavioralSignals.createdAt))
      .limit(limit);
  }

  /** La tâche a-t-elle au moins un livrable de cette utilisatrice ? */
  async tacheALivrables(taskId: number, userId: string): Promise<boolean> {
    const [l] = await db.select({ id: livrables.id }).from(livrables)
      .where(and(eq(livrables.taskId, taskId), eq(livrables.userId, userId)))
      .limit(1);
    return !!l;
  }

  async getWorkspaceEntries(taskId: number): Promise<TaskWorkspaceEntry[]> {
    return await db.select().from(taskWorkspaceEntries)
      .where(eq(taskWorkspaceEntries.taskId, taskId))
      .orderBy(desc(taskWorkspaceEntries.createdAt));
  }

  async createWorkspaceEntry(data: InsertTaskWorkspaceEntry): Promise<TaskWorkspaceEntry> {
    const [entry] = await db.insert(taskWorkspaceEntries).values(data).returning();
    return entry;
  }

  async updateWorkspaceEntry(id: number, updates: { content?: string; title?: string }): Promise<TaskWorkspaceEntry> {
    const [entry] = await db.update(taskWorkspaceEntries)
      .set({ ...updates, updatedAt: new Date() })
      .where(eq(taskWorkspaceEntries.id, id))
      .returning();
    return entry;
  }

  async getWorkspaceEntry(id: number, userId: string): Promise<TaskWorkspaceEntry | undefined> {
    const [e] = await db.select().from(taskWorkspaceEntries)
      .where(and(eq(taskWorkspaceEntries.id, id), eq(taskWorkspaceEntries.userId, userId)));
    return e;
  }

  async deleteWorkspaceEntry(id: number, userId: string): Promise<boolean> {
    const r = await db.delete(taskWorkspaceEntries)
      .where(and(eq(taskWorkspaceEntries.id, id), eq(taskWorkspaceEntries.userId, userId)));
    return (r.rowCount ?? 0) > 0;
  }

  async getRecentWorkspaceEntries(userId: string, projectId?: number, limit = 20): Promise<TaskWorkspaceEntry[]> {
    // Lues par les prompts : jamais ce qu'elle écrit dans un moment perso.
    const conditions = and(
      eq(taskWorkspaceEntries.userId, userId),
      projectId ? eq(taskWorkspaceEntries.projectId, projectId) : undefined,
      sql`not exists (select 1 from ${tasks} where ${tasks.id} = ${taskWorkspaceEntries.taskId} and ${tasks.source} = ${SOURCE_VIE_PERSO})`,
    );
    return await db.select().from(taskWorkspaceEntries)
      .where(conditions)
      .orderBy(desc(taskWorkspaceEntries.createdAt))
      .limit(limit);
  }

  async createTaskFeedback(data: InsertTaskFeedback): Promise<TaskFeedback> {
    const [row] = await db.insert(taskFeedback).values(data).returning();
    return row;
  }

  async getRecentTaskFeedback(userId: string, projectId?: number, limit = 30): Promise<TaskFeedback[]> {
    // Filtré avant la limite : les retours perso n'y prennent la place d'aucun retour de travail.
    const conditions = and(
      eq(taskFeedback.userId, userId),
      projectId ? eq(taskFeedback.projectId, projectId) : undefined,
      or(isNull(taskFeedback.taskSource), ne(taskFeedback.taskSource, SOURCE_VIE_PERSO)),
    );
    return await db.select().from(taskFeedback)
      .where(conditions)
      .orderBy(desc(taskFeedback.createdAt))
      .limit(limit);
  }

  async updateTaskFeedback(id: number, userId: string, data: Partial<InsertTaskFeedback>): Promise<TaskFeedback | undefined> {
    const [row] = await db.update(taskFeedback).set(data)
      .where(and(eq(taskFeedback.id, id), eq(taskFeedback.userId, userId))).returning();
    return row;
  }

  /** Un seul retour par jour : un second envoi corrige le premier. */
  async recordDailyRhythmFeedback(entry: {
    userId: string; feedbackDate: string; signal: string;
    taskCount: number; plannedMinutes: number; bufferMin: number;
  }): Promise<void> {
    await db.insert(dailyRhythmFeedback).values(entry)
      .onConflictDoUpdate({
        target: [dailyRhythmFeedback.userId, dailyRhythmFeedback.feedbackDate],
        set: {
          signal: entry.signal,
          taskCount: entry.taskCount,
          plannedMinutes: entry.plannedMinutes,
          bufferMin: entry.bufferMin,
        },
      });
  }

  async getRecentRhythmFeedback(userId: string, days: number): Promise<DailyRhythmFeedback[]> {
    const since = new Date();
    since.setDate(since.getDate() - days);
    return await db.select().from(dailyRhythmFeedback)
      .where(and(
        eq(dailyRhythmFeedback.userId, userId),
        gte(dailyRhythmFeedback.createdAt, since),
      ));
  }

  /**
   * Libère TOUTES les FK enfants de `tasks` avant une suppression.
   *
   * Aucune de ces FK n'est en ON DELETE CASCADE (seule `task_dependencies` l'est).
   * En oublier une = erreur 23503 et échec de la suppression. Tout chemin qui
   * supprime des tâches DOIT passer par ici, dans une transaction.
   */
  async clearTaskReferences(tx: DbExecutor, taskIds: number[]): Promise<void> {
    if (taskIds.length === 0) return;
    // Références qu'on GARDE en détachant (captures et messages du Companion survivent)
    await tx.update(quickCaptureEntries)
      .set({ convertedToTaskId: null })
      .where(inArray(quickCaptureEntries.convertedToTaskId, taskIds));
    await tx.update(companionPendingMessages)
      .set({ relatedTaskId: null })
      .where(inArray(companionPendingMessages.relatedTaskId, taskIds));
    // Enfants purs, supprimés avec la tâche
    await tx.delete(taskScheduleEvents).where(inArray(taskScheduleEvents.taskId, taskIds));
    await tx.delete(taskWorkspaceEntries).where(inArray(taskWorkspaceEntries.taskId, taskIds));
  }

  /** Supprime un lot de tâches de façon atomique (tout ou rien). */
  private async deleteTasksByIds(taskIds: number[]): Promise<number> {
    if (taskIds.length === 0) return 0;
    await db.transaction(async (tx) => {
      await this.clearTaskReferences(tx, taskIds);
      await tx.delete(tasks).where(inArray(tasks.id, taskIds)); // taskDependencies en CASCADE
    });
    return taskIds.length;
  }

  async deleteTask(taskId: number): Promise<void> {
    await this.deleteTasksByIds([taskId]);
  }

  async checkSlotAvailability(
    userId: string,
    date: string,
    startTime: string,
    durationMinutes: number,
    excludeTaskId?: number,
    /** Un geste à la main : seul ce que le re-tassage ne déplace pas occupe la place. */
    fixesSeulement = false,
  ): Promise<{ available: boolean; nextAvailableTime?: string }> {
    // Le garde de collision doit voir ce que la grille affiche : les tâches TERMINÉES
    // occupent toujours leur créneau à l'écran, donc elles bloquent (avant, cocher une
    // tâche rendait son créneau « libre » et la suivante s'empilait dessus). Les tâches
    // ARCHIVÉES, elles, ne sont plus affichées : elles ne doivent plus rien bloquer.
    const conditions = [
      eq(tasks.userId, userId),
      eq(tasks.scheduledDate, date),
      isNull(tasks.archivedAt),
    ];
    if (excludeTaskId) conditions.push(ne(tasks.id, excludeTaskId) as any);

    const dayTasks = await db.select().from(tasks).where(and(...conditions as any[]));

    const parseMin = (hhmm: string): number => {
      const [h, m] = hhmm.split(':').map(Number);
      return h * 60 + (m || 0);
    };
    const formatMin = (min: number): string =>
      `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

    const newStart = parseMin(startTime);
    const newEnd = newStart + durationMinutes;

    const deplacable = (t: typeof dayTasks[number]) => !t.completed && t.schedulingMode !== 'fixed' && !estTachePerso(t)
      && !(t.contentId != null && estTachePublier(t.title)) && !gardeSonHeurePassee(t, maintenantParis());

    // Build occupied intervals from tasks that have a scheduled time…
    const occupied = dayTasks
      .filter(t => !fixesSeulement || !deplacable(t))
      .filter(t => t.scheduledTime && /^\d{2}:\d{2}$/.test(t.scheduledTime))
      .map(t => ({
        start: parseMin(t.scheduledTime!),
        end: parseMin(t.scheduledTime!) + (t.estimatedDuration || 30),
      }));

    // …ET des événements Google Calendar (rendez-vous). Une tâche ne doit jamais
    // se poser par-dessus un rendez-vous. Import dynamique pour éviter une
    // dépendance circulaire ; si GCal est indisponible, on continue sans bloquer.
    try {
      const { getCalendarBlockedRanges } = await import('./services/google-calendar');
      const calRanges = await getCalendarBlockedRanges(userId, date);
      for (const r of calRanges) occupied.push({ start: r.start, end: r.end });
    } catch { /* GCal optionnel — ne bloque pas la création de tâche */ }

    occupied.sort((a, b) => a.start - b.start);

    // Check if proposed slot is free
    const hasOverlap = occupied.some(r => newStart < r.end && newEnd > r.start);
    if (!hasOverlap) return { available: true };

    // Scan forward to find next free slot
    let candidate = newStart;
    for (let tries = 0; tries < 96; tries++) { // max 48h forward scan
      const candidateEnd = candidate + durationMinutes;
      const blocking = occupied.find(r => candidate < r.end && candidateEnd > r.start);
      if (!blocking) return { available: false, nextAvailableTime: formatMin(candidate) };
      candidate = blocking.end; // jump past blocking task
    }

    return { available: false, nextAvailableTime: formatMin(candidate) };
  }

  async findFirstFreeSlot(userId: string, fromDate: string, durationMinutes: number): Promise<{ date: string; time: string }> {
    const prefs = await this.getUserPreferences(userId);
    const parseMin = (hhmm: string): number => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + (m || 0); };
    const formatMin = (min: number): string => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

    const horaires = horairesDe(prefs);
    const LUNCH_START = parseMin(prefs?.lunchBreakStart || '12:00');
    const LUNCH_END = parseMin(prefs?.lunchBreakEnd || '13:00');
    const lunchEnabled = prefs?.lunchBreakEnabled !== false;

    const workDaysCsv = prefs?.workDays || 'mon,tue,wed,thu,fri';
    const DAY_ABBRS_LOCAL = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const workDaySet = new Set(workDaysCsv.split(',').map((d: string) => d.trim().toLowerCase()));
    // Use UTC to avoid timezone-shift bugs with toISOString()
    const parseDateUTC = (ds: string) => { const [y,m,d] = ds.split('-').map(Number); return new Date(Date.UTC(y,m-1,d)); };
    const regles = await this.joursRegles(userId, fromDate);
    const off = joursVacancesDe(regles), demi = demiJourneesDe(regles);
    const isWorkDay = (ds: string) => workDaySet.has(DAY_ABBRS_LOCAL[parseDateUTC(ds).getUTCDay()]) && !off.has(ds);
    const nextDay = (ds: string): string => {
      const d = parseDateUTC(ds);
      d.setUTCDate(d.getUTCDate() + 1);
      return d.toISOString().slice(0, 10);
    };

    const { aujourdhui, maintenantMin } = maintenantParis();
    let currentDate = fromDate;
    let premierOuvre: string | null = null; // plus longue que tout créneau : ce jour-là, jamais pendant des vacances
    for (let guard = 0; guard < 14 + off.size + demi.size; guard++) {
      if (!isWorkDay(currentDate)) { currentDate = nextDay(currentDate); continue; }
      premierOuvre ??= currentDate;
      const { debut: DAY_START, fin: DAY_END } = journeeDe(demi.get(currentDate), horaires);

      // Mêmes règles que checkSlotAvailability : une tâche TERMINÉE occupe toujours son
      // créneau (elle reste affichée), une tâche ARCHIVÉE n'occupe plus rien.
      const dayTasks = await db.select({ scheduledTime: tasks.scheduledTime, estimatedDuration: tasks.estimatedDuration })
        .from(tasks).where(and(eq(tasks.userId, userId), eq(tasks.scheduledDate, currentDate), isNull(tasks.archivedAt)));

      const occupied = dayTasks
        .filter(t => t.scheduledTime && /^\d{2}:\d{2}$/.test(t.scheduledTime))
        .map(t => ({ start: parseMin(t.scheduledTime!), end: parseMin(t.scheduledTime!) + (t.estimatedDuration || 30) }));

      // Inclure les rendez-vous Google Calendar comme créneaux occupés.
      try {
        const { getCalendarBlockedRanges } = await import('./services/google-calendar');
        const calRanges = await getCalendarBlockedRanges(userId, currentDate);
        for (const r of calRanges) occupied.push({ start: r.start, end: r.end });
      } catch { /* GCal optionnel */ }

      occupied.sort((a, b) => a.start - b.start);

      // Aujourd'hui : jamais une heure déjà passée.
      let candidate = currentDate === aujourdhui ? Math.max(DAY_START, maintenantMin) : DAY_START;
      while (candidate + durationMinutes <= DAY_END) {
        const candidateEnd = candidate + durationMinutes;
        if (lunchEnabled && candidate < LUNCH_END && candidateEnd > LUNCH_START) { candidate = LUNCH_END; continue; }
        const blocking = occupied.find(r => candidate < r.end && candidateEnd > r.start);
        if (!blocking) return { date: currentDate, time: formatMin(candidate) };
        candidate = blocking.end;
      }
      currentDate = nextDay(currentDate);
    }

    return { date: premierOuvre ?? fromDate, time: formatMin(journeeDe(demi.get(premierOuvre ?? fromDate), horaires).debut) };
  }

  /**
   * Re-tassage commun, désormais « précédences puis re-tassage » en boucle bornée (≤ 5 tours,
   * cf. services/stabiliser-planning.ts) : une tâche ne commence plus avant la fin (+ tampon)
   * de ses prérequis non terminés. Sans aucune dépendance, le comportement est exactement
   * celui d'avant (un seul re-tassage). Renvoie le nombre de tâches touchées
   * (re-tassées + déplacées par la règle).
   */
  async fixOverlappingTasks(userId: string, fromDate: string, geste?: GesteRetassage): Promise<number> {
    // Étapes de production : remises dans l'ordre de leur post et avant sa publication AVANT
    // le re-tassage, qui respecte ensuite cet ordre dans chaque journée. Ne fait jamais
    // échouer l'appelant.
    const { n: ordonnees, plusTot } = await this.ordonnerEtapesPosts(userId).catch((e: any) => {
      console.error('[ordre-etapes] non appliqué:', e?.message ?? e);
      return { n: 0, plusTot: null as string | null };
    });
    // Une étape remise à un jour plus tôt que `fromDate` y a perdu son heure : le re-tassage
    // doit couvrir ce jour-là aussi (jamais avant aujourd'hui, le passé n'est pas re-tassé).
    const { aujourdhui: jourCourant } = maintenantParis();
    const demande = plusTot && plusTot < fromDate ? plusTot : fromDate;
    const depart = demande > jourCourant ? demande : jourCourant;

    // Durées des tâches du dernier calcul, pour recalculer l'heure de fin à l'application.
    let durees = new Map<number, number>();
    const connues = new Map<number, { titre: string; jour: string | null }>();
    // Optimisation : une fois qu'un calcul a constaté qu'aucune tâche chargée n'a de dépendance,
    // les calculs suivants (vérifications après re-tassage) n'interrogent plus la base —
    // le re-tassage ne crée ni tâche ni dépendance, la situation ne peut pas changer.
    let sansDependance = false;

    const { retasses, deplaces, stable, tours } = await stabiliserPlanning({
      calculerDeplacements: async () => {
        if (sansDependance) return [];
        // Même périmètre que le re-tassage : tâches visibles (non archivées) à partir de
        // depart. Une tâche archivée n'est pas chargée, donc ne contraint jamais.
        const [visibles, prefs] = await Promise.all([
          db.select().from(tasks).where(and(
            eq(tasks.userId, userId),
            isNull(tasks.archivedAt),
            gte(tasks.scheduledDate, depart),
          )),
          this.getUserPreferences(userId),
        ]);
        if (visibles.length === 0) { sansDependance = true; return []; }
        const ids = visibles.map((t) => t.id);
        const idsSet = new Set(ids);
        // Les deux bouts doivent appartenir à ces tâches (donc au même compte).
        const dependances = (await db.select({
          taskId: taskDependencies.taskId,
          dependsOnTaskId: taskDependencies.dependsOnTaskId,
        }).from(taskDependencies).where(inArray(taskDependencies.taskId, ids)))
          .filter((d) => idsSet.has(d.dependsOnTaskId));
        if (dependances.length === 0) { sansDependance = true; return []; }

        durees = new Map(visibles.map((t) => [t.id, t.estimatedDuration || 30]));
        for (const t of visibles) connues.set(t.id, { titre: t.title, jour: t.scheduledDate });
        const demi = await this.demiJournees(userId, maintenantParis().aujourdhui);
        const proposes = respecterPrecedences({
          taches: visibles.map((t) => ({
            id: t.id,
            scheduledDate: t.scheduledDate,
            scheduledTime: t.scheduledTime,
            estimatedDuration: t.estimatedDuration,
            completed: t.completed,
          })),
          dependances,
          calendrier: {
            ...calendrierDepuisPreferences(prefs, BUFFER_MIN_CEILING),
            ...(demi.size > 0 ? { fenetre: (date: string) => journeeDe(demi.get(date), horairesDe(prefs)) } : {}),
          },
        });
        const { aujourdhui, maintenantMin } = maintenantParis();
        return deplacementsAdmissibles(proposes, {
          aujourdhui,
          maintenantMin,
          idsFixes: new Set(visibles
            .filter((t) => t.schedulingMode === 'fixed' || gardeSonHeurePassee(t, { aujourdhui, maintenantMin }))
            .map((t) => t.id)),
        });
      },
      appliquerDeplacements: async (d) => {
        for (const mv of d) {
          const [h, m] = mv.scheduledTime.split(':').map(Number);
          const fin = Math.min(24 * 60 - 1, h * 60 + m + (durees.get(mv.id) ?? 30));
          await db.update(tasks)
            .set({
              scheduledDate: mv.scheduledDate,
              scheduledTime: mv.scheduledTime,
              scheduledEndTime: `${String(Math.floor(fin / 60)).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}`,
            })
            .where(and(eq(tasks.id, mv.id), eq(tasks.userId, userId)));
          geste?.changes.set(mv.id, {
            id: mv.id, titre: connues.get(mv.id)?.titre ?? "",
            jourAvant: geste.changes.get(mv.id)?.jourAvant ?? connues.get(mv.id)?.jour ?? null,
            jour: mv.scheduledDate, heure: mv.scheduledTime, fin: `${String(Math.floor(fin / 60)).padStart(2, '0')}:${String(fin % 60).padStart(2, '0')}`,
          });
        }
      },
      retasser: () => this.retasserJours(userId, depart, geste),
    });

    if (deplaces > 0) {
      console.log(`[precedence] ${deplaces} déplacement(s), stable=${stable} (${tours} tour(s)) user=${userId}`);
    }
    // Surveillance : ce qui se recouvrirait encore (deux tâches terminées, une publication
    // non déplaçable…) est journalisé avec les identifiants, pour trouver toute cause restante.
    try {
      const apres = await db.select({
        id: tasks.id, scheduledDate: tasks.scheduledDate, scheduledTime: tasks.scheduledTime, estimatedDuration: tasks.estimatedDuration,
      }).from(tasks).where(and(eq(tasks.userId, userId), isNull(tasks.archivedAt), gte(tasks.scheduledDate, depart)));
      const restants = chevauchements(apres);
      if (restants.length > 0) {
        console.error(`[fixOverlappingTasks] ${restants.length} chevauchement(s) restant(s) user=${userId} : ${restants.slice(0, 10).map((c) => `${c.jour} ${c.a}×${c.b}`).join(', ')}`);
      }
    } catch { /* surveillance seulement */ }
    return retasses + deplaces + ordonnees;
  }

  /**
   * Invariant des étapes de production (voir `joursEtapesEnOrdre`) : pour chaque post à
   * venir, ses étapes non faites se suivent dans l'ordre, la préparation est finie la veille
   * et « Publier » est le jour du post, à l'heure du post (heure de Paris). Toutes les étapes
   * sont lues, quelle que soit leur date : une étape en retard est ramenée elle aussi.
   * Renvoie le nombre de tâches déplacées.
   */
  private async ordonnerEtapesPosts(userId: string): Promise<{ n: number; plusTot: string | null }> {
    const etapes = await db.select().from(tasks).where(and(
      eq(tasks.userId, userId),
      isNull(tasks.archivedAt),
      eq(tasks.completed, false),
      isNotNull(tasks.contentId),
    ));
    if (etapes.length === 0) return { n: 0, plusTot: null };
    const idsPosts = Array.from(new Set(etapes.map((t) => t.contentId!)));
    const posts = await db.select().from(content).where(and(eq(content.userId, userId), inArray(content.id, idsPosts)));
    const prefs = await this.getUserPreferences(userId);
    const travailles = new Set(((prefs as any)?.workDays || 'mon,tue,wed,thu,fri').split(',').map((d: string) => d.trim().toLowerCase()));
    const JOURS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const { aujourdhui } = maintenantParis();
    const off = await this.joursVacances(userId, aujourdhui);
    const estTravaille = (ds: string) => {
      const [y, m, d] = ds.split('-').map(Number);
      return travailles.has(JOURS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]) && !off.has(ds);
    };
    const hhmm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

    let deplacees = 0;
    let plusTot: string | null = null;
    // Deux posts à la même heure : leurs « Publier » s'enchaînent au lieu de se superposer.
    const finPublication = new Map<string, number>();
    const parHeure = [...posts].sort((a, b) =>
      new Date(a.scheduledFor ?? 0).getTime() - new Date(b.scheduledFor ?? 0).getTime() || a.id - b.id);
    for (const post of parHeure) {
      if (!post.scheduledFor || !postAProduire(post as any, aujourdhui)) continue;
      const jourPost = jourDuPost(post.scheduledFor);
      const siennes = etapes.filter((t) => t.contentId === post.id);
      const jours = joursEtapesEnOrdre({ post: post as any, etapes: siennes, jourPost, aujourdhui, estTravaille });
      const heurePost = localWallClock('Europe/Paris', new Date(post.scheduledFor)).minuteOfDay;

      for (const t of siennes) {
        const jour = jours.get(t.id) ?? t.scheduledDate;
        let publier: { debut: string; fin: string } | null = null;
        if (estTachePublier(t.title)) {
          // Publier : à l'heure du post, jamais ailleurs.
          const duree = t.estimatedDuration || 15;
          const debutMin = Math.max(heurePost, finPublication.get(jourPost) ?? 0);
          finPublication.set(jourPost, debutMin + duree);
          publier = { debut: hhmm(debutMin), fin: hhmm(Math.min(24 * 60 - 1, debutMin + duree)) };
        }
        // Une étape qui change de jour perd son heure (jamais l'heure d'un autre jour).
        const maj = majEtape(t as any, jour as string, publier);
        if (Object.keys(maj).length === 0) continue;
        await db.update(tasks).set(maj as any).where(and(eq(tasks.id, t.id), eq(tasks.userId, userId)));
        deplacees++;
        const jourEcrit = (maj.scheduledDate as string | undefined) ?? t.scheduledDate;
        if (jourEcrit && (plusTot === null || jourEcrit < plusTot)) plusTot = jourEcrit;
      }
    }
    if (deplacees > 0) console.log(`[ordre-etapes] ${deplacees} étape(s) remise(s) en ordre user=${userId}`);
    return { n: deplacees, plusTot };
  }

  /** Re-tassage jour par jour (corps historique de fixOverlappingTasks, inchangé). */
  private async retasserJours(userId: string, fromDate: string, geste?: GesteRetassage): Promise<number> {
    // Le re-tassage doit voir EXACTEMENT ce que la grille affiche, sinon il réattribue
    // des créneaux qui semblent occupés à l'utilisateur :
    //  - les tâches ARCHIVÉES sont exclues (la grille ne les montre pas — cf. getTasksInRange) ;
    //  - les tâches TERMINÉES sont chargées mais jamais déplacées : elles deviennent des
    //    plages bloquées (leur créneau est de l'histoire, pas du stock libre).
    const [visibleTasks, prefs] = await Promise.all([
      db.select().from(tasks).where(and(
        eq(tasks.userId, userId),
        isNull(tasks.archivedAt),
        gte(tasks.scheduledDate, fromDate),
      )),
      this.getUserPreferences(userId),
    ]);

    // Vie perso : jamais re-tassée (posée hors heures de travail par sa propre logique) ; son
    // créneau est bloqué par blockedRangesByDate ci-dessous.
    const toFix = visibleTasks.filter((t) => !t.completed && !estTachePerso(t));

    const parseTime = (hhmm: string): number => {
      const [h, m] = hhmm.split(':').map(Number);
      return h * 60 + (m || 0);
    };
    const formatTime = (min: number): string => {
      const h = Math.floor(min / 60);
      const m = min % 60;
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    };

    const dayStartMin   = parseTime(prefs?.workDayStart || '09:00');
    const dayEndMin     = parseTime(prefs?.workDayEnd   || '18:00');
    const lunchStartMin = parseTime(prefs?.lunchBreakStart || '12:00');
    const lunchEndMin   = parseTime(prefs?.lunchBreakEnd   || '13:00');
    const lunchEnabled  = prefs?.lunchBreakEnabled !== false;
    const bufferMin = Math.min(BUFFER_MIN_CEILING, Math.max(0, prefs?.bufferMin ?? 10));

    // « Maintenant » et « aujourd'hui » en heure de Paris — pour ne JAMAIS
    // replanifier une tâche du jour courant dans le passé.
    const { aujourdhui: parisToday, maintenantMin: parisNowMin } = maintenantParis();

    // Jours ouvrés, pour reporter le débordement au bon jour.
    const workDaySet = new Set(
      (prefs?.workDays || 'mon,tue,wed,thu,fri').split(',').map((d: string) => d.trim().toLowerCase()),
    );
    const DAY_ABBRS_FIX = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
    const regles = await this.joursRegles(userId, parisToday);
    const off = joursVacancesDe(regles), demi = demiJourneesDe(regles);
    const horaires = horairesDe(prefs);
    const journee = (ds: string) => journeeDe(demi.get(ds), horaires);
    const estOuvre = (ds: string) => workDaySet.has(DAY_ABBRS_FIX[new Date(`${ds}T12:00:00Z`).getUTCDay()]) && !off.has(ds);
    const nextWorkDay = (ds: string): string => {
      const [y, m, d] = ds.split('-').map(Number);
      const cur = new Date(Date.UTC(y, m - 1, d));
      for (let i = 0; i < 14 + off.size; i++) {
        cur.setUTCDate(cur.getUTCDate() + 1);
        if (estOuvre(cur.toISOString().slice(0, 10))) break;
      }
      return cur.toISOString().slice(0, 10);
    };

    // Chef d'orchestre (spec 2026-11-19) : une tâche partie après son échéance revient aujourd'hui ;
    // le rangement par rang ci-dessous décide ensuite si elle garde sa place.
    // Sa place d'avant est retenue, rien n'est écrit ici : elle n'est réécrite que si sa place finale
    // change, et son rang garde sa date. Sans ça, deux tâches en retard échangeaient leurs jours à
    // chaque passage dès que les journées étaient pleines (relecture du 28 déc. 2026).
    const venueDe = new Map<number, { jour: string; heure: string | null; fin: string | null }>();
    // Partie à plus d'un an parce qu'aucune journée ne peut l'accueillir (débordement sans fin
    // corrigé le 16 déc. 2026) : elle revient aussi, « à caser ».
    const plage = plusLonguePlage({ dayStartMin, dayEndMin, lunchStartMin, lunchEndMin, lunchEnabled });
    const dansUnAn = `${Number(parisToday.slice(0, 4)) + 1}${parisToday.slice(4)}`;
    const egaree = (t: typeof toFix[number]) => (t.estimatedDuration || 30) > plage && (t.scheduledDate ?? '') > dansUnAn;
    const jourRamenee = jourDeRamenee(parisToday, fromDate, estOuvre, nextWorkDay);
    for (const t of toFix) {
      if (!jourRamenee || t.schedulingMode === 'fixed' || t.ritualId != null) continue;
      // Au-delà du prochain jour ouvré seulement : une tâche ramenée qui déborde à demain ne
      // repart pas en boucle à chaque tour du re-tassage.
      if (!egaree(t) && (!aRamener(t, parisToday) || (t.scheduledDate ?? '') <= nextWorkDay(jourRamenee))) continue;
      venueDe.set(t.id, { jour: t.scheduledDate!, heure: t.scheduledTime, fin: t.scheduledEndTime });
      t.scheduledDate = jourRamenee; t.scheduledTime = null; t.scheduledEndTime = null;
    }
    // Sans heure, elles se placent dans l'ordre reçu : toujours le même, celui où elles étaient.
    const ordreDe = (id: number) => { const p = venueDe.get(id); return p ? `${p.jour} ${p.heure ?? "99:99"}` : ""; };
    if (venueDe.size > 0) toFix.sort((a, b) => ordreDe(a.id).localeCompare(ordreDe(b.id)) || (venueDe.has(a.id) && venueDe.has(b.id) ? a.id - b.id : 0));

    // Grouper par date. Les tâches SANS créneau sont incluses (marquées `unplaced`) :
    // exigence produit — aucune tâche ne doit rester « non planifiée ».
    // Les tâches « rituel » (schedulingMode === 'fixed') sont marquées `anchored` :
    // repackDay garde alors leur créneau tel quel (promesse UI « rien ne sera
    // planifié par-dessus »). Une tâche fixed sans heure n'a pas de sens à ancrer
    // (rien à préserver) : seul le cas horodaté est marqué.
    // Échéances : une tâche de production liée à un post ne doit jamais être reportée
    // après le jour de publication de ce post.
    const idsPosts = Array.from(new Set(toFix.map((t) => t.contentId).filter((id): id is number => id != null)));
    const jourParPost = new Map<number, string>();
    const postParId = new Map<number, any>();
    if (idsPosts.length > 0) {
      const posts = await db.select({
        id: content.id, scheduledFor: content.scheduledFor, title: content.title,
        postFormat: content.postFormat, contentType: content.contentType,
        publishedAt: content.publishedAt, postStatus: content.postStatus,
      }).from(content).where(inArray(content.id, idsPosts));
      for (const p of posts) {
        postParId.set(p.id, p);
        if (p.scheduledFor) jourParPost.set(p.id, jourDuPost(p.scheduledFor));
      }
    }
    // Vacances : rien n'y reste. Tout passe au retour, ou avant le départ si l'échéance
    // tombe entre les deux. Un créneau régulier n'est jamais reporté ; « Publier » suit son post.
    for (const t of toFix) {
      if (!t.scheduledDate || !off.has(t.scheduledDate) || t.ritualId != null || (t.contentId != null && estTachePublier(t.title))) continue;
      const avant = t.scheduledDate;
      const echeance = echeanceFixe(t, { aujourdhui: parisToday, jourPost: t.contentId != null ? jourParPost.get(t.contentId) : null });
      const jour = jourHorsVacances({ date: avant, echeance, plancher: fromDate > parisToday ? fromDate : parisToday, estTravaille: estOuvre, suivant: nextWorkDay });
      await db.update(tasks).set({ scheduledDate: jour, scheduledTime: null, scheduledEndTime: null })
        .where(and(eq(tasks.id, t.id), eq(tasks.userId, userId)));
      t.scheduledDate = jour; t.scheduledTime = null; t.scheduledEndTime = null;
      geste?.changes.set(t.id, { id: t.id, titre: t.title, jourAvant: geste.changes.get(t.id)?.jourAvant ?? avant, jour, heure: null, fin: null });
    }

    // « Publier » est tenue par l'heure du post (posée par ordonnerEtapesPosts) : le
    // re-tassage ne la déplace pas, son créneau est simplement occupé.
    const estPublierFixe = (t: typeof toFix[number]) =>
      t.contentId != null && estTachePublier(t.title) && !!t.scheduledTime && /^\d{2}:\d{2}$/.test(t.scheduledTime);

    // Aujourd'hui, ce dont l'heure est passée reste à son heure jusqu'à la reprise du soir.
    const passees = new Set(toFix
      .filter((t) => !estPublierFixe(t) && gardeSonHeurePassee(t, { aujourdhui: parisToday, maintenantMin: parisNowMin }))
      .map((t) => t.id));

    // Demi-journée : une heure fixe choisie dans la moitié fermée reste un choix, comme un rendez-vous.
    const tenueDansLaMoitieFermee = (t: typeof toFix[number]) => {
      const j = t.schedulingMode === 'fixed' && t.ritualId == null && t.scheduledDate ? journee(t.scheduledDate) : null;
      return !!j?.fermee && /^\d{2}:\d{2}$/.test(t.scheduledTime ?? '') && !dansLaFenetre(parseTime(t.scheduledTime!), t.estimatedDuration || 30, j);
    };

    const byDate = new Map<string, Array<{ id: number; startMin: number; durationMin: number; unplaced?: boolean; anchored?: boolean; echeance?: string | null; apres?: number[]; depend?: number[]; auPlusTot?: boolean; rang?: number; epinglee?: boolean; posee?: boolean }>>();
    for (const t of toFix) {
      if (!t.scheduledDate) continue;
      if (estPublierFixe(t)) continue;
      if (passees.has(t.id)) continue;
      if (tenueDansLaMoitieFermee(t)) continue;
      const hasTime = t.scheduledTime && /^\d{2}:\d{2}$/.test(t.scheduledTime);
      if (!byDate.has(t.scheduledDate)) byDate.set(t.scheduledDate, []);
      byDate.get(t.scheduledDate)!.push({
        id: t.id,
        startMin: hasTime ? parseTime(t.scheduledTime!) : 0,
        durationMin: t.estimatedDuration || 30,
        ...(hasTime ? {} : { unplaced: true as const }),
        ...(hasTime && geste?.posee === t.id ? { posee: true as const } : {}),
        ...(hasTime && t.schedulingMode === 'fixed' ? { anchored: true as const } : {}),
        ...(hasTime && t.schedulingMode === 'fixed' && t.ritualId != null ? { rituel: true as const } : {}),
        // Une occurrence par rituel et par jour (tasks_ritual_date_uq) : jamais reportée au lendemain.
        ...(t.ritualId != null ? { epinglee: true as const } : {}),
        // Chef d'orchestre (spec 2026-11-19 §2) : seule une échéance DURE retient une tâche dans
        // une journée pleine ; une échéance souple passe devant par son rang (calculé par jour).
        echeance: (() => {
          const c = contrainteDe(t, { aujourdhui: parisToday, jourPost: t.contentId != null ? jourParPost.get(t.contentId) : null });
          return c.durete === "dure" ? c.echeance : null;
        })(),
      });
    }

    // Plages que le re-tassage ne possède pas et ne doit jamais réattribuer.
    // 1) Les tâches TERMINÉES : leur créneau reste occupé à l'écran, donc il reste occupé
    //    pour le planificateur. Sans ça, cocher une tâche « libère » son créneau et la
    //    suivante vient s'empiler dessus — chevauchement que rien ne corrige ensuite.
    const blockedByDate = blockedRangesByDate(visibleTasks);
    const addBlocked = (date: string, start: number, end: number) => {
      if (end <= start) return;
      if (!blockedByDate.has(date)) blockedByDate.set(date, []);
      blockedByDate.get(date)!.push({ start, end });
    };
    for (const t of toFix) {
      if (!passees.has(t.id) && !tenueDansLaMoitieFermee(t)) continue;
      const debut = parseTime(t.scheduledTime!);
      addBlocked(t.scheduledDate!, debut, debut + (t.estimatedDuration || 30));
    }
    // 0) Les publications : leur créneau est celui du post. Elles sont posées APRÈS la
    //    lecture de l'agenda (plus bas), pour vérifier qu'elles ne tombent sur rien.

    // Ordre dans chaque journée : les étapes de production passent par échéance (le post
    // publié le plus tôt d'abord), puis dans l'ordre de leur post. Une étape DÉPEND de la
    // précédente du même post : si celle-ci déborde au jour suivant, elle la suit.
    const parId = new Map(toFix.map((t) => [t.id, t] as const));
    // Une étape dont elle a choisi l'heure (`heureChoisie`, taches/ecrire-tache.ts) y reste : elle ne
    // repart pas « au plus tôt », et les étapes des AUTRES posts ne l'attendent pas.
    const heureChoisie = (x: { id: number; unplaced?: boolean }) => {
      const t = parId.get(x.id)!;
      return !x.unplaced && (t.actionData as { heureChoisie?: unknown } | null)?.heureChoisie === t.scheduledDate;
    };
    const ordonnerJour = (jour: Array<{ id: number; unplaced?: boolean; echeance?: string | null; apres?: number[]; depend?: number[]; auPlusTot?: boolean }>) => {
      for (const x of jour) { delete x.apres; delete x.depend; delete x.auPlusTot; }
      const prod = jour
        .filter((x) => parId.get(x.id)?.contentId != null)
        .map((x) => {
          const t = parId.get(x.id)!;
          const post = postParId.get(t.contentId!);
          return { x, cid: t.contentId!, jourPost: jourParPost.get(t.contentId!) ?? '9999-12-31', rang: post ? rangEtape(post, t.title) : 99 };
        })
        .sort((a, b) => (a.x.echeance ?? '9999').localeCompare(b.x.echeance ?? '9999')
          || a.jourPost.localeCompare(b.jourPost) || a.cid - b.cid || a.rang - b.rang || a.x.id - b.x.id);
      const choisies = new Set(prod.filter((p) => heureChoisie(p.x)));
      for (const p of prod) if (!choisies.has(p)) p.x.auPlusTot = true;
      for (let i = 1; i < prod.length; i++) {
        const avant = prod.slice(0, i);
        const memePost = avant.filter((p) => p.cid === prod[i].cid).pop();
        const precedente = choisies.has(prod[i]) ? undefined : avant.filter((p) => !choisies.has(p)).pop();
        const apres = [precedente, memePost].filter((p) => !!p).map((p) => p!.x.id);
        if (apres.length > 0) prod[i].x.apres = Array.from(new Set(apres));
        if (memePost) prod[i].x.depend = [memePost.x.id];
      }
    };

    // 2) Les rendez-vous Google Agenda. UN SEUL appel réseau pour toute la plage (le
    //    service renvoie [] sans jeton et n'échoue jamais bruyamment) ; en cas de
    //    problème on dégrade proprement : on re-tasse sans le calendrier plutôt que
    //    de faire échouer l'écriture appelante.
    const datesWithTasks = Array.from(byDate.keys()).sort();
    // L'agenda est lu aussi pour les jours qui n'ont qu'une publication.
    const joursAgenda = Array.from(new Set([...datesWithTasks, ...toFix.filter(estPublierFixe).map((t) => t.scheduledDate!)])).sort();
    if (joursAgenda.length > 0) {
      try {
        const { getCalendarEvents } = await import('./services/google-calendar');
        // La borne haute déborde de 14 jours : une tâche qui déborde d'un jour est
        // reportée au jour ouvré suivant, qui peut sortir de la plage des tâches
        // actuelles — sans ça ce jour-là serait re-tassé en ignorant l'agenda.
        const lastDate = joursAgenda[joursAgenda.length - 1];
        const [ly, lm, ld] = lastDate.split('-').map(Number);
        const horizon = new Date(Date.UTC(ly, lm - 1, ld));
        horizon.setUTCDate(horizon.getUTCDate() + 14);

        const events = await getCalendarEvents(
          userId,
          joursAgenda[0],
          horizon.toISOString().slice(0, 10),
        );
        for (const ev of events) {
          if (ev.allDay) continue;
          if (!/^\d{2}:\d{2}$/.test(ev.startTime) || !/^\d{2}:\d{2}$/.test(ev.endTime)) continue;
          addBlocked(ev.date, parseTime(ev.startTime), parseTime(ev.endTime));
        }
      } catch (e: any) {
        console.error('[fixOverlappingTasks] GCal indisponible, re-tassage sans agenda:', e?.message);
      }
    }

    // Les publications, maintenant que les rendez-vous et les tâches terminées sont connus.
    // Une « Publier » qui tombe sur l'un d'eux (13 oct. : Publier 11:00 sur « serrure »
    // 10:00–11:30) glisse, AVEC SON POST, au premier créneau libre du même jour — tant que
    // le post n'est pas parti et que le créneau n'est pas passé. Sinon elle reste (journalisé).
    const publications = toFix
      .filter(estPublierFixe)
      .sort((a, b) => (a.scheduledDate! + a.scheduledTime!).localeCompare(b.scheduledDate! + b.scheduledTime!));
    for (const t of publications) {
      const jour = t.scheduledDate!;
      const duree = t.estimatedDuration || 15;
      let debut = parseTime(t.scheduledTime!);
      const occupes = blockedByDate.get(jour) ?? [];
      if (occupes.some((r) => debut < r.end && debut + duree > r.start)) {
        const libre = heurePublicationLibre({ debut, duree, occupes });
        const post = postParId.get(t.contentId!);
        if (libre != null && peutDeplacerPublication(post, jour, debut, { jour: parisToday, minute: parisNowMin })) {
          await db.update(tasks)
            .set({ scheduledTime: formatTime(libre), scheduledEndTime: formatTime(libre + duree) })
            .where(eq(tasks.id, t.id));
          await db.update(content)
            .set({ scheduledFor: wallClockToInstant('Europe/Paris', jour, formatTime(libre)) } as any)
            .where(and(eq(content.id, t.contentId!), eq(content.userId, userId)));
          console.log(`[fixOverlappingTasks] publication ${t.id} (post ${t.contentId}) ${formatTime(debut)} → ${formatTime(libre)} le ${jour} : créneau occupé`);
          debut = libre;
        } else {
          console.warn(`[fixOverlappingTasks] publication ${t.id} le ${jour} à ${formatTime(debut)} sur un créneau occupé, non déplaçable user=${userId}`);
        }
      }
      addBlocked(jour, debut, debut + duree);
    }

    // Ordre chronologique STRICT : le débordement d'un jour alimente le suivant,
    // en cascade (« tout redécaler »), au lieu d'être déplanifié.
    const { positions, forcees, sansPlace } = repackEnCascade({
      parJour: byDate,
      jourSuivant: nextWorkDay,
      options: (date) => ({
        dayStartMin: journee(date).debut, dayEndMin: journee(date).fin, lunchStartMin, lunchEndMin, lunchEnabled,
        ...(journee(date).fermee ? { partieFermee: journee(date).fermee, plageOrdinaire: plage } : {}),
        floorMin: date === parisToday ? parisNowMin : undefined,
        blockedRanges: blockedByDate.get(date) ?? [],
        bufferMin,
      }),
      preparer: (dayTasks) => {
        // Calculé ici, pas avant la cascade : le débordement de la veille vient d'y arriver.
        ordonnerJour(dayTasks);
        // Rang commun : qui garde sa place si la journée déborde (échéance, priorité, ancienneté).
        const rangs = dayTasks
          .map((x) => {
            const t = parId.get(x.id)!;
            return { id: x.id, priority: t.priority, scheduledDate: venueDe.get(t.id)?.jour ?? t.scheduledDate, critique: (t as any).critique === true,
              contrainte: contrainteDe(t, { aujourdhui: parisToday, jourPost: t.contentId != null ? jourParPost.get(t.contentId) : null }) };
          })
          .sort(comparerRang);
        rangs.forEach((r, i) => { const x = dayTasks.find((d) => d.id === r.id); if (x) x.rang = x.posee ? -1 : i; });
      },
    });
    for (const f of forcees) {
      console.warn(`[fixOverlappingTasks] ${f.n} tâche(s) à échéance gardée(s) le ${f.jour} malgré une journée pleine user=${userId}`);
    }
    if (sansPlace.length > 0) {
      console.warn(`[fixOverlappingTasks] sans place, gardée(s) à leur jour sans heure : ${sansPlace.slice(0, 10).join(', ')} user=${userId}`);
    }
    // Une tâche ramenée que rien n'a pu accueillir : à son nouveau jour, « à caser ».
    for (const id of Array.from(venueDe.keys())) if (!positions.has(id)) positions.set(id, { jour: parId.get(id)!.scheduledDate!, debut: null, fin: null });
    // Une écriture par tâche, à sa place finale.
    let ecrites = 0, ramenees = 0;
    for (const [id, pos] of Array.from(positions)) {
      const avant = venueDe.get(id);
      const jourAvant = avant?.jour ?? parId.get(id)!.scheduledDate;
      const heure = pos.debut == null ? null : formatTime(pos.debut), fin = pos.fin == null ? null : formatTime(pos.fin);
      if (avant && avant.jour === pos.jour && avant.heure === heure && avant.fin === fin) continue;
      await db.update(tasks)
        .set({ ...(pos.jour !== jourAvant ? { scheduledDate: pos.jour } : {}), scheduledTime: heure, scheduledEndTime: fin })
        .where(eq(tasks.id, id));
      ecrites++;
      if (avant && pos.jour < avant.jour) ramenees++;
      geste?.changes.set(id, { id, titre: parId.get(id)!.title, jourAvant: geste.changes.get(id)?.jourAvant ?? jourAvant, jour: pos.jour, heure, fin });
    }
    if (ramenees > 0) console.log(`[orchestre] ${ramenees} tâche(s) partie(s) après leur échéance ramenée(s) plus tôt user=${userId}`);
    return ecrites;
  }

  async archiveIncompleteFutureTasks(userId: string, fromDate: string): Promise<number> {
    const toArchive = await db.select({ id: tasks.id })
      .from(tasks)
      .where(and(
        eq(tasks.userId, userId),
        eq(tasks.completed, false),
        gte(tasks.scheduledDate, fromDate),
        // La vie perso a sa propre logique : ni « repartir » ni « réinitialiser » le planning n'y touche.
        or(isNull(tasks.source), ne(tasks.source, SOURCE_VIE_PERSO)),
      ));
    for (const { id } of toArchive) {
      await db.update(tasks).set({
        source: 'archived',
        scheduledDate: null,
        scheduledTime: null,
        scheduledEndTime: null,
      }).where(eq(tasks.id, id));
    }
    return toArchive.length;
  }

  // Task Prompts — voir IStorage pour la doc.
  async replaceTaskPromptsForDay(
    userId: string,
    day: string,
    prompts: Array<{ taskId: number; scheduledFor: Date }>,
    now: Date,
  ): Promise<TaskPrompt[]> {
    // Bornage en heure MURALE DE PARIS, converti en instants UTC — jamais
    // `new Date(`${day}T00:00:00`)`, qui interprète la borne dans le fuseau du PROCESS
    // (UTC en prod), pas celui de Paris (décalage de 1h ou 2h selon la saison, voir
    // server/utils/timezone.ts). `end` est le début du jour suivant, borne EXCLUSIVE
    // (d'où `lt` et non `lte`).
    const { start: startOfDay, end: endOfDay } = parisDayBoundsUTC(day);
    return await db.transaction(async (tx) => {
      // Ne remplace QUE les alarmes FUTURES du jour (scheduled_for > now). Une alarme déjà
      // répondue n'est jamais effacée (elle est la trace qu'on garde), et une alarme ÉCHUE
      // sans réponse non plus : elle EST une notification ignorée, le signal que la soupape
      // (unansweredStreak) doit voir. Sans le `gt(scheduledFor, now)` ci-dessous, une
      // reprogrammation en cours de journée (repack, drag-and-drop, replanification 15 min)
      // effacerait silencieusement cet historique et la soupape ne se déclencherait jamais.
      //
      // `gt` et non `gte` : une alarme tombant PILE sur `now` est déjà échue. C'est la
      // définition que `unansweredStreak` applique de son côté (`scheduledFor <= now`,
      // bornes inclusives) ; les deux extrémités de la couture doivent trancher le cas
      // limite pareil, sinon une alarme est à la fois « ignorée » pour la soupape et
      // « future » pour le remplacement — et elle disparaît avant d'avoir été comptée.
      await tx.delete(taskPrompts).where(and(
        eq(taskPrompts.userId, userId),
        gte(taskPrompts.scheduledFor, startOfDay),
        lt(taskPrompts.scheduledFor, endOfDay),
        gt(taskPrompts.scheduledFor, now),
      ));
      if (prompts.length === 0) return [];
      return await tx.insert(taskPrompts)
        .values(prompts.map((p) => ({ taskId: p.taskId, userId, scheduledFor: p.scheduledFor })))
        .onConflictDoNothing({ target: [taskPrompts.taskId, taskPrompts.scheduledFor] })
        .returning();
    });
  }

  async answerTaskPrompt(id: number, userId: string, answer: "done" | "not_done", answeredAt: Date): Promise<TaskPrompt | undefined> {
    const [updated] = await db.update(taskPrompts)
      .set({ answer, answeredAt })
      .where(and(eq(taskPrompts.id, id), eq(taskPrompts.userId, userId)))
      .returning();
    return updated;
  }

  async getRecentTaskPrompts(userId: string, limit: number): Promise<TaskPrompt[]> {
    return await db.select().from(taskPrompts)
      .where(eq(taskPrompts.userId, userId))
      .orderBy(desc(taskPrompts.scheduledFor))
      .limit(limit);
  }

  async getTaskDependencies(taskId: number): Promise<TaskDependency[]> {
    return await db.select().from(taskDependencies)
      .where(eq(taskDependencies.taskId, taskId))
      .orderBy(desc(taskDependencies.createdAt));
  }

  async createTaskDependency(data: InsertTaskDependency): Promise<TaskDependency> {
    const [row] = await db.insert(taskDependencies).values(data).returning();
    return row;
  }

  /** Supprime une dépendance si la tâche qui la porte est à userId. false : rien supprimé. */
  async deleteTaskDependency(id: number, userId: string): Promise<boolean> {
    const lignes = await db.delete(taskDependencies)
      .where(and(
        eq(taskDependencies.id, id),
        inArray(taskDependencies.taskId, db.select({ id: tasks.id }).from(tasks).where(eq(tasks.userId, userId))),
      ))
      .returning({ id: taskDependencies.id });
    return lignes.length > 0;
  }

  async getTaskDependenciesForUser(userId: string, projectId?: number): Promise<TaskDependency[]> {
    const userTasks = await db.select({ id: tasks.id }).from(tasks)
      .where(projectId
        ? and(eq(tasks.userId, userId), eq(tasks.projectId, projectId))
        : eq(tasks.userId, userId)
      );
    if (userTasks.length === 0) return [];
    const taskIds = userTasks.map(t => t.id);
    return await db.select().from(taskDependencies)
      .where(inArray(taskDependencies.taskId, taskIds))
      .orderBy(desc(taskDependencies.createdAt));
  }

  async getTasksInRange(userId: string, startDate: string, endDate: string, projectId?: number): Promise<Task[]> {
    // Archivées exclues globalement (cf. getTasks). Aucune surface active (Planning/Today) ne
    // doit afficher une tâche archivée. Récupération explicite via getArchivedTasks().
    const conditions = projectId
      ? and(eq(tasks.userId, userId), isNull(tasks.archivedAt), eq(tasks.projectId, projectId), gte(tasks.scheduledDate, startDate), lte(tasks.scheduledDate, endDate))
      : and(eq(tasks.userId, userId), isNull(tasks.archivedAt), gte(tasks.scheduledDate, startDate), lte(tasks.scheduledDate, endDate));
    return await db.select().from(tasks)
      .where(conditions)
      .orderBy(tasks.scheduledDate);
  }

  // Tâches ARCHIVÉES uniquement (archivedAt non nul) — surface explicite pour les retrouver.
  // N'est jamais utilisée par les widgets actifs.
  async getArchivedTasks(userId: string, projectId?: number): Promise<Task[]> {
    const conditions = [eq(tasks.userId, userId), isNotNull(tasks.archivedAt)];
    if (projectId) conditions.push(eq(tasks.projectId, projectId));
    return await db.select().from(tasks)
      .where(and(...conditions))
      .orderBy(desc(tasks.archivedAt));
  }

  async getRecentScheduleEvents(userId: string, limit = 40): Promise<TaskScheduleEvent[]> {
    return await db.select().from(taskScheduleEvents)
      .where(eq(taskScheduleEvents.userId, userId))
      .orderBy(desc(taskScheduleEvents.createdAt))
      .limit(limit);
  }

  // Client operations
  async createClient(data: InsertClient): Promise<Client> {
    const [client] = await db.insert(clients).values(data).returning();
    return client;
  }

  async getClients(userId: string, projectId: number): Promise<Client[]> {
    return await db.select().from(clients)
      .where(and(eq(clients.userId, userId), eq(clients.parentProjectId, projectId), eq(clients.isActive, true)))
      .orderBy(desc(clients.createdAt));
  }

  async getClient(id: number): Promise<Client | undefined> {
    const [client] = await db.select().from(clients).where(eq(clients.id, id));
    return client;
  }

  async getClientsTous(userId: string): Promise<Client[]> {
    return await db.select().from(clients).where(eq(clients.userId, userId)).orderBy(desc(clients.createdAt));
  }

  async updateClient(id: number, data: Partial<InsertClient>): Promise<Client> {
    const [updated] = await db.update(clients).set(data).where(eq(clients.id, id)).returning();
    return updated;
  }

  async deleteClient(id: number): Promise<void> {
    await db.update(clients).set({ isActive: false }).where(eq(clients.id, id));
  }

  async getClientTasks(clientId: number): Promise<Task[]> {
    return await db.select().from(tasks).where(eq(tasks.clientId, clientId)).orderBy(desc(tasks.priority), tasks.createdAt);
  }

  // Milestone Trigger operations
  async createMilestoneTrigger(data: InsertMilestoneTrigger): Promise<MilestoneTrigger> {
    const [trigger] = await db.insert(milestoneTriggers).values(data).returning();
    return trigger;
  }

  async getMilestoneTriggers(userId: string, status?: string): Promise<MilestoneTrigger[]> {
    const conditions = [eq(milestoneTriggers.userId, userId)];
    if (status) conditions.push(eq(milestoneTriggers.status, status));
    return await db.select().from(milestoneTriggers)
      .where(and(...conditions))
      .orderBy(desc(milestoneTriggers.createdAt));
  }

  async getMilestoneTrigger(id: number): Promise<MilestoneTrigger | undefined> {
    const [trigger] = await db.select().from(milestoneTriggers).where(eq(milestoneTriggers.id, id));
    return trigger;
  }

  async updateMilestoneTrigger(id: number, data: Partial<MilestoneTrigger>): Promise<MilestoneTrigger | null> {
    const [updated] = await db.update(milestoneTriggers)
      .set(data)
      .where(eq(milestoneTriggers.id, id))
      .returning();
    return updated || null;
  }

  async deleteMilestoneTrigger(id: number, userId: string): Promise<boolean> {
    const result = await db.delete(milestoneTriggers)
      .where(and(eq(milestoneTriggers.id, id), eq(milestoneTriggers.userId, userId)));
    return (result.rowCount ?? 0) > 0;
  }

  async getCampaigns(userId: string, projectId?: number): Promise<Campaign[]> {
    const conditions = [eq(campaigns.userId, userId)];
    if (projectId !== undefined) {
      conditions.push(eq(campaigns.projectId, projectId));
    }
    return await db.select().from(campaigns)
      .where(and(...conditions))
      .orderBy(desc(campaigns.createdAt));
  }

  async getCampaign(id: number, userId: string): Promise<Campaign | undefined> {
    const [campaign] = await db.select().from(campaigns)
      .where(and(eq(campaigns.id, id), eq(campaigns.userId, userId)));
    return campaign;
  }

  async createCampaign(data: InsertCampaign): Promise<Campaign> {
    const [campaign] = await db.insert(campaigns).values(data).returning();
    return campaign;
  }

  async updateCampaign(id: number, userId: string, data: Partial<Campaign>): Promise<Campaign> {
    const [campaign] = await db.update(campaigns)
      .set({ ...data, updatedAt: new Date() })
      .where(and(eq(campaigns.id, id), eq(campaigns.userId, userId)))
      .returning();
    return campaign;
  }

  async deleteCampaign(id: number, userId: string): Promise<void> {
    // Cascade : supprimer d'abord la/les campagne(s) de prospection liée(s) à cette campagne
    // marketing (lien dans les deux sens : campaigns.linkedProspectionCampaignId ET
    // prospectionCampaigns.linkedCampaignId), avec leur propre cascade (prospects, séquences…).
    const linkedIds = new Set<number>();
    const [camp] = await db.select({ linked: (campaigns as any).linkedProspectionCampaignId })
      .from(campaigns).where(and(eq(campaigns.id, id), eq(campaigns.userId, userId)));
    if (camp?.linked) linkedIds.add(camp.linked as number);
    const backrefs = await db.select({ id: prospectionCampaigns.id }).from(prospectionCampaigns)
      .where(and(eq((prospectionCampaigns as any).linkedCampaignId, id), eq(prospectionCampaigns.userId, userId)));
    for (const b of backrefs) linkedIds.add(b.id);
    for (const pcId of Array.from(linkedIds)) {
      await this.deleteProspectionCampaign(pcId, userId);
    }
    await db.transaction(async (tx) => {
      // Ses posts non publiés vont à la corbeille (récupérables 30 jours) avec leurs tâches
      // non faites ; puis posts et tâches sont détachés : sans cela la suppression était
      // refusée par la base dès qu'une campagne avait des posts.
      await this.corbeilleDesCampagnes(tx, userId, [id], new Date());
      await tx.update(content).set({ campaignId: null } as any).where(and(eq(content.userId, userId), eq(content.campaignId, id)));
      await tx.update(tasks).set({ campaignId: null } as any).where(and(eq(tasks.userId, userId), eq(tasks.campaignId, id)));
      await tx.delete(campaigns).where(and(eq(campaigns.id, id), eq(campaigns.userId, userId)));
    });
  }

  /**
   * Corbeille des posts non publiés de ces campagnes, et archivage de leurs tâches non faites
   * (celles des posts et celles de la campagne) AU MÊME INSTANT, comme `mettreALaCorbeille` :
   * restaurer un post ramène ses tâches. Jamais un post publié ou en train de partir.
   */
  private async corbeilleDesCampagnes(tx: any, userId: string, ids: number[], maintenant: Date): Promise<number> {
    const posts: Array<{ id: number }> = await tx.update(content)
      .set({ supprimeLe: maintenant, autoPost: false, contentStatus: statutALaCorbeille(), updatedAt: maintenant } as any)
      .where(and(eq(content.userId, userId), inArray(content.campaignId, ids), isNull(content.supprimeLe), contenuSupprimable()))
      .returning({ id: content.id });
    const idsPosts = posts.map((x) => x.id);
    await tx.update(tasks).set({ archivedAt: maintenant } as any)
      .where(and(eq(tasks.userId, userId), eq(tasks.completed, false), isNull(tasks.archivedAt),
        idsPosts.length ? or(inArray(tasks.contentId, idsPosts), inArray(tasks.campaignId, ids)) : inArray(tasks.campaignId, ids)));
    return idsPosts.length;
  }

  /** Les posts de la campagne encore à venir dans le calendrier (pour dire l'état réel après une action). */
  async compterPostsAVenir(userId: string, campaignId: number): Promise<number> {
    const debutDuJour = new Date(); debutDuJour.setHours(0, 0, 0, 0);
    const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(content).where(and(
      eq(content.userId, userId), eq(content.campaignId, campaignId), isNull(content.supprimeLe),
      isNull(content.publishedAt), gte(content.scheduledFor, debutDuJour)));
    return Number(r?.n ?? 0);
  }

  /**
   * Une nouvelle campagne lancée sur un projet remplace celles qui y tournaient encore
   * (active ou en pause) : elles passent « remplacee », sortent de l'écriture de la semaine,
   * et leurs posts non publiés quittent le calendrier (corbeille).
   */
  async remplacerCampagnesDuProjet(userId: string, projectId: number, nouvelleId: number) {
    return db.transaction(async (tx) => {
      const anciennes: Array<{ id: number; name: string }> = await tx.select({ id: campaigns.id, name: campaigns.name }).from(campaigns)
        .where(and(eq(campaigns.userId, userId), eq(campaigns.projectId, projectId), ne(campaigns.id, nouvelleId), inArray(campaigns.status, ["active", "paused"])));
      if (anciennes.length === 0) return { remplacees: [], posts: 0 };
      const maintenant = new Date();
      const ids = anciennes.map((c) => c.id);
      await tx.update(campaigns).set({ status: "remplacee", updatedAt: maintenant } as any).where(and(eq(campaigns.userId, userId), inArray(campaigns.id, ids)));
      const posts = await this.corbeilleDesCampagnes(tx, userId, ids, maintenant);
      return { remplacees: anciennes, posts };
    });
  }

  async getBusinessMemories(userId: string, opts?: { archived?: boolean; limit?: number }): Promise<BusinessMemory[]> {
    const conditions = [eq(businessMemory.userId, userId)];
    if (opts?.archived !== undefined) {
      conditions.push(eq(businessMemory.archived, opts.archived));
    }
    const rows = await db.select().from(businessMemory)
      .where(and(...conditions))
      .orderBy(desc(businessMemory.createdAt))
      .limit(opts?.limit || 100);
    return rows;
  }

  async createBusinessMemory(data: InsertBusinessMemory): Promise<BusinessMemory> {
    const [row] = await db.insert(businessMemory).values(data).returning();
    return row;
  }

  async updateBusinessMemory(id: number, userId: string, data: Partial<BusinessMemory>): Promise<BusinessMemory | null> {
    const [row] = await db.update(businessMemory)
      .set(data)
      .where(and(eq(businessMemory.id, id), eq(businessMemory.userId, userId)))
      .returning();
    return row || null;
  }

  async archiveBusinessMemory(id: number, userId: string): Promise<BusinessMemory | null> {
    return this.updateBusinessMemory(id, userId, { archived: true });
  }

  // ─── Task Lists ──────────────────────────────────────────────────────────────

  async createTaskList(data: { userId: string; projectId?: number | null; title: string; linkedTaskId?: number | null; linkedDate?: string | null; listType?: string; createdByCompanion?: boolean }): Promise<TaskList> {
    const [row] = await db.insert(taskLists).values(data).returning();
    return row;
  }

  async createTaskListItem(data: { listId: number; title: string; order?: number }): Promise<TaskListItem> {
    const [row] = await db.insert(taskListItems).values(data).returning();
    return row;
  }

  async getTaskList(id: number, userId: string): Promise<(TaskList & { items: TaskListItem[] }) | null> {
    const [list] = await db.select().from(taskLists).where(and(eq(taskLists.id, id), eq(taskLists.userId, userId)));
    if (!list) return null;
    const items = await db.select().from(taskListItems).where(eq(taskListItems.listId, id)).orderBy(taskListItems.order);
    return { ...list, items };
  }

  /** Supprime une liste ET ses éléments (tout ou rien), seulement si elle appartient à userId. */
  async deleteTaskList(id: number, userId: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const [list] = await tx.select({ id: taskLists.id }).from(taskLists)
        .where(and(eq(taskLists.id, id), eq(taskLists.userId, userId)));
      if (!list) return false;
      await tx.delete(taskListItems).where(eq(taskListItems.listId, id));
      await tx.delete(taskLists).where(eq(taskLists.id, id));
      return true;
    });
  }

  /** Ses listes, la plus récente d'abord (gestes de Claude : lecture). */
  async getTaskLists(userId: string, projectId?: number): Promise<TaskList[]> {
    const conditions = [eq(taskLists.userId, userId)];
    if (projectId !== undefined) conditions.push(eq(taskLists.projectId, projectId));
    return db.select().from(taskLists).where(and(...conditions)).orderBy(desc(taskLists.createdAt), desc(taskLists.id));
  }

  /** Un élément de liste, seulement si sa liste appartient à userId. */
  async getTaskListItem(id: number, userId: string): Promise<TaskListItem | null> {
    const [row] = await db.select().from(taskListItems).where(and(
      eq(taskListItems.id, id),
      inArray(taskListItems.listId, db.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.userId, userId))),
    ));
    return row || null;
  }

  /** Retire un élément de liste (annulation d'un ajout), seulement si sa liste appartient à userId. */
  async deleteTaskListItem(id: number, userId: string): Promise<boolean> {
    const lignes = await db.delete(taskListItems).where(and(
      eq(taskListItems.id, id),
      inArray(taskListItems.listId, db.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.userId, userId))),
    )).returning({ id: taskListItems.id });
    return lignes.length > 0;
  }

  async updateTaskListItem(id: number, userId: string, data: { completed?: boolean; title?: string; order?: number }): Promise<TaskListItem | null> {
    const [row] = await db.update(taskListItems).set(data)
      .where(and(
        eq(taskListItems.id, id),
        inArray(taskListItems.listId, db.select({ id: taskLists.id }).from(taskLists).where(eq(taskLists.userId, userId))),
      ))
      .returning();
    return row || null;
  }

  // ─── Companion Conversations ─────────────────────────────────────────────────

  async saveCompanionMessage(data: { userId: string; role: string; content: string; actions?: any; platform?: string }): Promise<CompanionConversation> {
    const [row] = await db.insert(companionConversations).values(data).returning();
    return row;
  }

  async getCompanionHistory(userId: string, limit = 20): Promise<CompanionConversation[]> {
    return db.select().from(companionConversations)
      .where(eq(companionConversations.userId, userId))
      .orderBy(desc(companionConversations.createdAt))
      .limit(limit)
      .then(rows => rows.reverse()); // Retourner dans l'ordre chronologique
  }

  // ─── Companion Pending Messages ───────────────────────────────────────────

  async createPendingMessage(data: {
    userId: string;
    message: string;
    triggerType: string;
    relatedTaskId?: number | null;
    lien?: string | null;
  }) {
    const [row] = await db
      .insert(companionPendingMessages)
      .values(data)
      .returning();
    return row;
  }

  async getPendingMessages(userId: string) {
    return db
      .select()
      .from(companionPendingMessages)
      .where(
        and(
          eq(companionPendingMessages.userId, userId),
          eq(companionPendingMessages.isRead, false)
        )
      )
      .orderBy(desc(companionPendingMessages.createdAt));
  }

  async markPendingMessageRead(id: number, userId: string): Promise<boolean> {
    const lignes = await db
      .update(companionPendingMessages)
      .set({ isRead: true })
      .where(and(eq(companionPendingMessages.id, id), eq(companionPendingMessages.userId, userId)))
      .returning({ id: companionPendingMessages.id });
    return lignes.length > 0;
  }

  async getPendingMessageByTaskAndType(taskId: number, triggerType: string) {
    const [row] = await db
      .select({ id: companionPendingMessages.id })
      .from(companionPendingMessages)
      .where(
        and(
          eq(companionPendingMessages.relatedTaskId, taskId),
          eq(companionPendingMessages.triggerType, triggerType),
          eq(companionPendingMessages.isRead, false)
        )
      )
      .limit(1);
    return row;
  }

  async getStuckTasks(userId: string) {
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
    const sevenDaysAgoStr = sevenDaysAgo.toISOString().slice(0, 10);

    return db
      .select({
        id: tasks.id,
        title: tasks.title,
        learnedAdjustmentCount: tasks.learnedAdjustmentCount,
        scheduledDate: tasks.scheduledDate,
      })
      .from(tasks)
      .where(
        and(
          eq(tasks.userId, userId),
          eq(tasks.completed, false),
          // Une tache ARCHIVEE ne revient pas : c'est le sens meme d'une remise a zero.
          // Elle etait deja exclue, mais PAR ACCIDENT — archiveIncompleteFutureTasks vide
          // aussi scheduledDate, et le filtre de date ci-dessous rejette les NULL. Rendre
          // l'intention explicite : si un jour on archive sans vider la date, la carte
          // « Naya a remarque » ressusciterait des taches que l'utilisatrice a effacees.
          ne(tasks.source, 'archived'),
          gte(tasks.scheduledDate, sevenDaysAgoStr),
          gte(tasks.learnedAdjustmentCount, 2)
        )
      )
      .orderBy(desc(tasks.learnedAdjustmentCount))
      .limit(10);
  }

  // ─── Project Milestones ───────────────────────────────────────────────────

  async getMilestones(projectId: number, userId: string): Promise<ProjectMilestone[]> {
    return db.select().from(projectMilestones)
      .where(and(eq(projectMilestones.projectId, projectId), eq(projectMilestones.userId, userId)))
      .orderBy(projectMilestones.order);
  }

  /** Les jalons de plusieurs projets en UNE lecture (le planning en chargeait un projet à la fois). */
  async getMilestonesDeProjets(projectIds: number[], userId: string): Promise<ProjectMilestone[]> {
    if (projectIds.length === 0) return [];
    return db.select().from(projectMilestones)
      .where(and(inArray(projectMilestones.projectId, projectIds), eq(projectMilestones.userId, userId)))
      .orderBy(projectMilestones.order);
  }

  async getMilestone(id: number): Promise<ProjectMilestone | undefined> {
    const [m] = await db.select().from(projectMilestones).where(eq(projectMilestones.id, id));
    return m;
  }

  async createMilestone(data: InsertProjectMilestone): Promise<ProjectMilestone> {
    const [m] = await db.insert(projectMilestones).values(data).returning();
    return m;
  }

  async updateMilestone(id: number, data: Partial<ProjectMilestone>): Promise<ProjectMilestone | null> {
    const [m] = await db.update(projectMilestones).set(data).where(eq(projectMilestones.id, id)).returning();
    return m || null;
  }

  async deleteMilestone(id: number, userId: string): Promise<boolean> {
    const result = await db.delete(projectMilestones)
      .where(and(eq(projectMilestones.id, id), eq(projectMilestones.userId, userId)));
    return (result.rowCount ?? 0) > 0;
  }

  /**
   * Fil conducteur : avancement de chaque étape (jalon), en tâches faites sur tâches prévues.
   * Seulement les tâches de `userId`, non archivées, créées à partir de `depuis` (mise en route
   * du fil ; null = tout l'historique). Chaque id demandé a une entrée, à 0/0 s'il n'a rien.
   */
  async getAvancementEtapes(
    userId: string,
    milestoneIds: number[],
    depuis: Date | null,
  ): Promise<Map<number, { faites: number; prevues: number }>> {
    if (milestoneIds.length === 0) return new Map();
    const filtres: SQL[] = [
      eq(tasks.userId, userId),
      inArray(tasks.milestoneId, milestoneIds),
      isNull(tasks.archivedAt),
    ];
    if (depuis) filtres.push(gte(tasks.createdAt, depuis));
    const lignes = await db.select({
      milestoneId: tasks.milestoneId,
      completed: tasks.completed,
      createdAt: tasks.createdAt,
      archivedAt: tasks.archivedAt,
    }).from(tasks).where(and(...filtres));
    return agregerAvancement(lignes, milestoneIds, depuis);
  }

  /**
   * Fil conducteur, objectifs oubliés : date de la dernière tâche FAITE de chaque objectif
   * (tasks.goal_id, completed_at). Chaque id demandé a une entrée, null s'il n'en a aucune.
   */
  async getDerniereTacheFaiteParObjectif(userId: string, goalIds: number[]): Promise<Map<number, Date | null>> {
    const res = new Map<number, Date | null>(goalIds.map((id) => [id, null]));
    if (goalIds.length === 0) return res;
    const lignes = await db.select({
      goalId: tasks.goalId,
      derniere: sql<string | Date | null>`max(${tasks.completedAt})`,
    }).from(tasks)
      .where(and(eq(tasks.userId, userId), inArray(tasks.goalId, goalIds), eq(tasks.completed, true), isNotNull(tasks.completedAt)))
      .groupBy(tasks.goalId);
    for (const l of lignes) {
      if (l.goalId != null && l.derniere) res.set(l.goalId, new Date(l.derniere));
    }
    return res;
  }

  // ─── Milestone Conditions ────────────────────────────────────────────────

  async getMilestoneConditions(milestoneId: number): Promise<MilestoneCondition[]> {
    return db.select().from(milestoneConditions)
      .where(eq(milestoneConditions.milestoneId, milestoneId));
  }

  /** Les conditions de plusieurs jalons en UNE lecture, rangées par jalon. */
  async getConditionsDeJalons(milestoneIds: number[]): Promise<Map<number, MilestoneCondition[]>> {
    const res = new Map<number, MilestoneCondition[]>();
    if (milestoneIds.length === 0) return res;
    const lignes = await db.select().from(milestoneConditions)
      .where(inArray(milestoneConditions.milestoneId, milestoneIds));
    for (const c of lignes) {
      const deja = res.get(c.milestoneId);
      if (deja) deja.push(c); else res.set(c.milestoneId, [c]);
    }
    return res;
  }

  async createMilestoneCondition(data: InsertMilestoneCondition): Promise<MilestoneCondition> {
    const [c] = await db.insert(milestoneConditions).values(data).returning();
    return c;
  }

  async getMilestoneCondition(id: number): Promise<MilestoneCondition | undefined> {
    const [c] = await db.select().from(milestoneConditions).where(eq(milestoneConditions.id, id));
    return c;
  }

  async fulfillCondition(id: number): Promise<MilestoneCondition | null> {
    const [c] = await db.update(milestoneConditions)
      .set({ isFulfilled: true, fulfilledAt: new Date() })
      .where(eq(milestoneConditions.id, id))
      .returning();
    return c || null;
  }

  async getPendingDurationConditions(): Promise<MilestoneCondition[]> {
    return db.select().from(milestoneConditions)
      .where(and(
        eq(milestoneConditions.conditionType, 'duration_elapsed'),
        eq(milestoneConditions.isFulfilled, false),
      ));
  }

  // ─── Tâches bloquées par jalon ───────────────────────────────────────────

  async unblockTasksForMilestone(milestoneId: number): Promise<void> {
    await db.update(tasks)
      .set({ isBlockedByMilestone: false })
      .where(and(eq(tasks.milestoneId, milestoneId), eq(tasks.isBlockedByMilestone, true)));
  }

  /**
   * Stats des tâches RÉELLES liées à des jalons (pour la date logique + la progression).
   * Renvoie, par milestoneId : les dates planifiées des tâches + le nb total/terminées.
   * Exclut les anciennes tâches-jalons (type='milestone').
   */
  async getMilestoneTaskStats(
    userId: string,
    milestoneIds: number[],
  ): Promise<Record<number, { dates: string[]; done: number; total: number }>> {
    if (milestoneIds.length === 0) return {};
    const rows = await db
      .select({ milestoneId: tasks.milestoneId, scheduledDate: tasks.scheduledDate, completed: tasks.completed })
      .from(tasks)
      .where(and(
        eq(tasks.userId, userId),
        inArray(tasks.milestoneId, milestoneIds),
        ne(tasks.type, "milestone"),
        isNull(tasks.archivedAt), // rangée : ni à faire, ni faite
      ));
    const out: Record<number, { dates: string[]; done: number; total: number }> = {};
    for (const r of rows) {
      const id = r.milestoneId;
      if (id == null) continue;
      (out[id] ||= { dates: [], done: 0, total: 0 });
      out[id].total++;
      if (r.completed) out[id].done++;
      if (r.scheduledDate) out[id].dates.push(r.scheduledDate);
    }
    return out;
  }

  /** Complète la tâche-jalon (🏁) associée à un jalon confirmé/complété. */
  /**
   * Coche l'ancienne tâche-jalon (type « milestone ») d'une étape confirmée, elle seule. Les vraies
   * tâches rattachées restent à faire : Naya ne coche pas ce que personne n'a fait (24 déc. 2026).
   */
  async completeMilestoneTask(milestoneId: number): Promise<void> {
    await db.update(tasks)
      .set(cochee() as any)
      .where(and(eq(tasks.milestoneId, milestoneId), eq(tasks.type, "milestone"), eq(tasks.completed, false)));
  }

  // ─── Google Calendar Token operations ────────────────────────────────────────

  async getGoogleCalendarToken(userId: string): Promise<GoogleCalendarToken | undefined> {
    const [token] = await db.select().from(googleCalendarTokens).where(eq(googleCalendarTokens.userId, userId));
    return token;
  }

  async upsertGoogleCalendarToken(data: InsertGoogleCalendarToken): Promise<GoogleCalendarToken> {
    const [row] = await db
      .insert(googleCalendarTokens)
      .values(data)
      .onConflictDoUpdate({
        target: googleCalendarTokens.userId,
        set: {
          accessToken: data.accessToken,
          refreshToken: data.refreshToken,
          expiresAt: data.expiresAt,
          updatedAt: new Date(),
        },
      })
      .returning();
    return row;
  }

  async deleteGoogleCalendarToken(userId: string): Promise<void> {
    await db.delete(googleCalendarTokens).where(eq(googleCalendarTokens.userId, userId));
  }

  async hasGoogleCalendarToken(userId: string): Promise<boolean> {
    const [row] = await db
      .select({ id: googleCalendarTokens.id })
      .from(googleCalendarTokens)
      .where(eq(googleCalendarTokens.userId, userId));
    return !!row;
  }

  // ─── Intelligence analytics ───────────────────────────────────────────────────

  /** Alias pour upsertUserPreferences — utilisé par les services d'intelligence */
  async updateUserPreferences(userId: string, data: Record<string, any>): Promise<void> {
    await this.upsertUserPreferences(userId, data as any);
  }

  /** Tâches complétées avec actualDuration renseigné (pour calibrage durées) */
  async getCompletedTasksWithDuration(userId: string, limit = 60): Promise<Task[]> {
    return await db.select().from(tasks)
      .where(and(
        eq(tasks.userId, userId),
        eq(tasks.completed, true),
        isNotNull(tasks.actualDuration),
        isNotNull(tasks.estimatedDuration),
      ))
      .orderBy(desc(tasks.completedAt))
      .limit(limit);
  }

  /** Historique des tâches sur N jours (complètes et incomplètes, pour analyse comportementale) */
  async getTaskHistory(userId: string, days = 90): Promise<Task[]> {
    const since = new Date();
    since.setDate(since.getDate() - days);
    const sinceStr = since.toISOString().slice(0, 10);
    return await db.select().from(tasks)
      .where(and(
        eq(tasks.userId, userId),
        gte(tasks.scheduledDate, sinceStr),
      ))
      .orderBy(desc(tasks.scheduledDate));
  }

  /** Dépendances pour un ensemble de tâches (version multi-IDs pour dependency-sort) */
  async getTaskDependenciesForIds(taskIds: number[]): Promise<TaskDependency[]> {
    if (taskIds.length === 0) return [];
    return await db.select().from(taskDependencies)
      .where(inArray(taskDependencies.taskId, taskIds));
  }
}

export const storage = new DatabaseStorage();
