import {
  pgTable,
  text,
  varchar,
  timestamp,
  jsonb,
  index,
  serial,
  boolean,
  integer,
  unique,
  uniqueIndex,
  doublePrecision,
  vector,
  pgEnum,
  numeric,
  date,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";
import { relations, sql } from "drizzle-orm";
import { APPARENCE_DEFAUT, type Apparence } from "./saisons";
import type { ProfilJournee } from "./profil-journee";
import type { EnvoiMetricool } from "./envoi-metricool";
import type { Annulation, Bilan, Brouillon, Changement, Facon, ItemPhoto, Mesure, Rattrapage, Releve, StatutStrategie, Verdict } from "./strategie/types";
import { lireOptionsReseau, type OptionsReseau } from "./options-reseau";
import type { CompteReel, DemandeReel, DossierReel, EtatReel, ImageRendue, TexteReel } from "./edition";
import type { ChangementSalon, GenreSalon, SignalSalon, StatutSalon, Suite } from "./salons";
import type { Brouillon as MessageSuite, CanalSuite } from "./suites";
import type { Choix, Detail, Raison, Reponse, Statut } from "./weekend";

// Session storage table.
// (IMPORTANT) This table is mandatory for Replit Auth, don't drop it.
export const sessions = pgTable(
  "sessions",
  {
    sid: varchar("sid").primaryKey(),
    sess: jsonb("sess").notNull(),
    expire: timestamp("expire").notNull(),
  },
  (table) => [index("IDX_session_expire").on(table.expire)],
);

// User storage table.
export const users = pgTable("users", {
  id: varchar("id").primaryKey().notNull(),
  email: varchar("email").unique().notNull(),
  hashedPassword: varchar("hashed_password"),
  emailVerified: boolean("email_verified").default(false),
  role: text("role").notNull().default("user"), // 'user' | 'owner' | 'comped'
  firstName: varchar("first_name"),
  lastName: varchar("last_name"),
  profileImageUrl: varchar("profile_image_url"),
  expoPushToken: varchar("expo_push_token"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ─── Multi-Project System ───────────────────────────────────────────────────

// Nature du projet : perso (pour soi) vs client (travail réalisé POUR un client externe).
// Axe ORTHOGONAL à `type`, `category` (revenue/passion) et `monetizationIntent`. NE PAS confondre
// avec la table `clients` (mini-CRM de contacts rattachés à un projet).
export const projectKindEnum = pgEnum("project_kind", ["personal", "client"]);

export const projects = pgTable("projects", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  name: text("name").notNull(),
  slug: text("slug"),
  icon: text("icon").default("📁"),
  color: text("color").default("#6366f1"),
  type: text("type").notNull().default("Business"), // Business | Personal Brand | Passion Project | Client Project | Agency | Internal | Lifestyle
  // Perso vs client — NOT NULL DEFAULT 'personal' (les projets existants deviennent 'personal').
  projectKind: projectKindEnum("project_kind").notNull().default("personal"),
  // Métadonnées pertinentes UNIQUEMENT pour kind='client' (nullable côté perso).
  clientName: text("client_name"),
  clientContact: text("client_contact"),
  clientBrief: text("client_brief"),
  description: text("description"),
  monetizationIntent: text("monetization_intent").default("exploratory"), // revenue-now | authority-building | exploratory | none
  priorityLevel: text("priority_level").default("secondary"), // primary | secondary | background
  projectStatus: text("project_status").default("active"), // active | paused | incubating
  category: text("category"), // revenue | passion — catégorie éditable pilotant la priorité
  dailyTimeBudgetHours: integer("daily_time_budget_hours"), // budget temps/jour → pondère la répartition des tâches
  statusNote: text("status_note"), // « Dis à Naya où tu en es » — contexte NON tracké par l'app
  isPrimary: boolean("is_primary").default(false),
  // Fenêtre d'attribution PAR MARQUE (décision actée). Créée ici, consommée par le LOT 3B :
  // une conversion est créditée à la fenêtre de contenus qui l'a précédée, jamais au dernier.
  attributionWindowDays: integer("attribution_window_days").default(30),
  // Budget de production (spec 2026-12-04) : contenus SOURCES à produire par semaine, au plus.
  // `habituel` en temps normal, `max` pendant un lancement ou un essai. null = pas de budget.
  budgetProduction: jsonb("budget_production").$type<{ habituel: number; max: number } | null>(),
  // Ce projet répond à des appels d'offres : il porte l'onglet (spec 2026-12-27).
  appelsOffres: boolean("appels_offres").notNull().default(false),
  // Projet en pause : ce que Naya a rangé et arrêté, pour le remettre exactement.
  pause: jsonb("pause").$type<{ depuis: string; taches: number[]; campagnes: number[] } | null>(),
  // Ce projet se fait le week-end (spec 2026-12-29), et ce qui a été rangé pour le remettre.
  seFaitLeWeekend: boolean("se_fait_le_weekend").notNull().default(false),
  weekendMemoire: jsonb("weekend_memoire").$type<{ propose: boolean; taches: number[]; rituels: number[]; le: string | null } | null>(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ════════════════════════════════════════════════════════════════════════════════
// LES LIENS ENTRE MARQUES.
// Voir docs/superpowers/specs/2026-09-30-naya-liens-entre-marques-design.md
// ════════════════════════════════════════════════════════════════════════════════

/**
 * Un lien ORIENTÉ entre deux marques : `from` nourrit `to`.
 *
 * L'ABSENCE de ligne est une INTERDICTION, pas un vide. Sans lien déclaré, Naya ne
 * rapproche jamais deux marques — elle ne mentionne pas l'une dans le travail de
 * l'autre et ne s'appuie sur rien de l'autre, même quand le rapprochement lui paraît
 * évident. C'est la règle que l'utilisatrice a posée deux fois : certaines de ses
 * marques n'ont aucun rapport, et ça compte autant que celles qui en ont.
 *
 * Le sens et le recoupement d'audiences sont STRUCTURÉS parce qu'ils font agir le
 * code. Les rôles et la nature sont du TEXTE LIBRE, dans les mots de l'utilisatrice :
 * ce projet dérive ses critères du contexte de chaque utilisateur, il n'universalise
 * pas une taxonomie de types de liens.
 */
export const projectLinks = pgTable("project_links", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  fromProjectId: integer("from_project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  toProjectId: integer("to_project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  roleAmont: text("role_amont"),   // ce que fait la marque qui nourrit
  roleAval: text("role_aval"),     // ce que fait la marque nourrie
  nature: text("nature"),          // pourquoi elles sont liées, et les interdits
  // Conditionne l'alerte de collision : sans recoupement, pas de contrôle.
  audiencesRecoupent: boolean("audiences_recoupent").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  sensIdx: uniqueIndex("project_link_sens_idx").on(t.userId, t.fromProjectId, t.toProjectId),
  versIdx: index("project_link_vers_idx").on(t.userId, t.toProjectId),
}));

export type ProjectLink = typeof projectLinks.$inferSelect;

export const projectGoals = pgTable("project_goals", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id),
  title: text("title").notNull(),
  description: text("description"),
  goalType: text("goal_type").notNull().default("monthly"), // monthly | quarterly | milestone | revenue | visibility | consistency
  successMode: text("success_mode").notNull().default("visibility"), // revenue | visibility | consistency | exploration | learning | wellbeing
  targetValue: text("target_value"),
  currentValue: text("current_value"),
  timeframe: text("timeframe"),
  dueDate: timestamp("due_date"),
  status: text("status").notNull().default("active"), // active | completed | paused
  createdAt: timestamp("created_at").defaultNow(),
});

export const projectStrategyProfiles = pgTable("project_strategy_profiles", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().unique().references(() => projects.id),
  // Broader strategic fields
  projectIntent: text("project_intent"),
  successDefinition: text("success_definition"),
  operatingMode: text("operating_mode"), // create | build | grow | explore | maintain
  mainConstraint: text("main_constraint"), // time | money | audience | clarity
  currentStage: text("current_stage"), // ideation | early | growth | mature
  // Communication fields (nullable — not all projects have audience/positioning)
  targetAudience: text("target_audience"),
  corePainPoint: text("core_pain_point"),
  audienceAspiration: text("audience_aspiration"),
  communicationStyle: text("communication_style"),
  uniquePositioning: text("unique_positioning"),
  contentPillars: text("content_pillars").array(),
  platformPriority: text("platform_priority"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Waitlist — emails collectés en mode WAITLIST_MODE
export const waitlist = pgTable("waitlist", {
  id: serial("id").primaryKey(),
  email: text("email").notNull().unique(),
  language: text("language").default("fr"),
  source: text("source").default("landing"),
  description: text("description"),
  createdAt: timestamp("created_at").defaultNow(),
});

// User preferences — server-side source of truth for active project
export const userPreferences = pgTable("user_preferences", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().unique().references(() => users.id),
  activeProjectId: integer("active_project_id").references(() => projects.id), // null = All Projects mode
  defaultView: text("default_view").default("list"),
  timezone: text("timezone").default("UTC"),
  workDayStart: text("work_day_start").default("09:00"), // HH:MM default working hours start
  workDayEnd: text("work_day_end").default("18:00"),     // HH:MM default working hours end
  workDays: text("work_days").default("mon,tue,wed,thu,fri"), // comma-separated day abbreviations
  lunchBreakEnabled: boolean("lunch_break_enabled").default(true),
  lunchBreakStart: text("lunch_break_start").default("12:00"), // HH:MM
  lunchBreakEnd: text("lunch_break_end").default("13:00"),     // HH:MM
  // Respiration entre deux tâches, en minutes. Ajustée automatiquement chaque semaine
  // d'après les retours de fin de journée (cf. rhythm-buffer.ts), modifiable à la main.
  bufferMin: integer("buffer_min").notNull().default(10),
  bufferAdjustedAt: timestamp("buffer_adjusted_at"),
  currentEnergyLevel: text("current_energy_level").default("high"), // high | medium | low | depleted
  currentEmotionalContext: text("current_emotional_context"),       // optional free text
  energyUpdatedDate: text("energy_updated_date"),                   // YYYY-MM-DD local date
  dailyBriefDate: text("daily_brief_date"),                         // YYYY-MM-DD — date of last generated brief
  dailyBriefContent: jsonb("daily_brief_content"),                  // stored brief JSON
  dailyBriefDismissed: boolean("daily_brief_dismissed").default(false),
  planningStartDate: text("planning_start_date"), // YYYY-MM-DD — Naya ne planifie rien avant cette date
  planningStatus: text("planning_status").default("active"), // active | paused
  planningPausedAt: timestamp("planning_paused_at"),
  language: text("language").default("fr"), // fr | en — langue de génération IA
  apparence: jsonb("apparence").$type<Apparence>().notNull().default(APPARENCE_DEFAUT), // saison + décor

  durationCalibration: jsonb("duration_calibration"), // { "content": 0.7, "admin": 1.2, ... } ratio réel/estimé par catégorie
  behaviorPatterns: jsonb("behavior_patterns"),
  // Profil de journée (spec 2026-12-02 §4) : null = jamais demandé, {} = tout « peu importe ».
  profilJournee: jsonb("profil_journee").$type<ProfilJournee>(),       // { bestTaskTypeByHour, worstCompletionByDayOfWeek, averageCompletionRateByCategory }
  // Accueil v2 : les trois cartes de chiffres choisies et la plateforme favorite (null = défauts).
  accueil: jsonb("accueil").$type<import("./accueil").ChoixAccueil | null>(),
  // Atelier v2 : constats « Pas maintenant » de « Ce qui marche » (clé → date YYYY-MM-DD de fin).
  constatsMasques: jsonb("constats_masques").$type<Record<string, string> | null>(),

  // Réglages d'envoi de prospection PROPRES À L'UTILISATEUR (jamais l'adresse de l'app).
  // Chaque utilisateur envoie depuis SA propre adresse.
  prospectionSenderEmail: text("prospection_sender_email"),     // ex: jeanne@agence-jmd.com
  prospectionSenderName: text("prospection_sender_name"),       // ex: Jeanne Mejean
  prospectionSendgridApiKey: text("prospection_sendgrid_api_key"), // optionnel, CHIFFRÉ — clé SendGrid de l'utilisateur
  // Adresse postale (requise par SendGrid / CAN-SPAM pour vérifier un expéditeur)
  prospectionSenderAddress: text("prospection_sender_address"),
  prospectionSenderCity: text("prospection_sender_city"),
  prospectionSenderCountry: text("prospection_sender_country"),
  // Dépense IA (Claude + Bright Data) en EUR sur le mois en cours — reset mensuel auto.
  aiSpendEur: doublePrecision("ai_spend_eur").notNull().default(0),
  aiSpendPeriod: text("ai_spend_period"), // "YYYY-MM" du compteur courant
  // Compte LinkedIn connecté via Unipile (pour l'envoi automatique de messages LinkedIn).
  linkedinUnipileAccountId: text("linkedin_unipile_account_id"),
  // Compte Gmail connecté via Unipile (réception des réponses des prospects).
  emailUnipileAccountId: text("email_unipile_account_id"),
  emailAccountConnectedAt: timestamp("email_account_connected_at"), // posé au premier sync, jamais recalculé
  // Comptes Unipile déconnectés et depuis quand : { email?: string; linkedin?: string } (dates ISO).
  comptesDeconnectes: jsonb("comptes_deconnectes"),
  // Instant de connexion du compte LinkedIn Unipile — point de départ de la montée en
  // charge (cf. prospection-linkedin-guard.ts). Posé au moment du sync (routes.ts),
  // jamais recalculé ensuite : reconnecter le même compte ne doit pas réinitialiser
  // le ramp-up (mais un NOUVEAU compte, si jamais reconnecté à un id différent, si).
  linkedinAccountConnectedAt: timestamp("linkedin_account_connected_at"),
  // État de restriction LinkedIn (garde de risque). Non-null → le worker de prospection
  // arrête TOUT envoi LinkedIn pour cet utilisateur, sans retentative automatique.
  // Levée UNIQUEMENT par une action humaine (endpoint dédié) — jamais automatiquement.
  linkedinRestrictedAt: timestamp("linkedin_restricted_at"),
  linkedinRestrictedReason: text("linkedin_restricted_reason"),
  // Consignes de rédaction GLOBALES pour la génération de messages de prospection (toutes campagnes).
  messageInstructions: text("message_instructions"),
  // Fil conducteur : date de mise en route (posée une seule fois, jamais recalculée).
  filConducteurDepuis: timestamp("fil_conducteur_depuis"),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Day availability — user declares daily working mode per date
export const dayAvailability = pgTable("day_availability", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  date: text("date").notNull(), // YYYY-MM-DD
  dayType: text("day_type").notNull().default("full"), // full | half-am | half-pm | off | travel | deep-work
  workStart: text("work_start"), // HH:MM — overrides user default for this day
  workEnd: text("work_end"),     // HH:MM — overrides user default for this day
  breaks: jsonb("breaks"),       // [{ start: "HH:MM", end: "HH:MM", label: string }]
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [
  index("idx_day_availability_user_date").on(table.userId, table.date),
]);

export const insertDayAvailabilitySchema = createInsertSchema(dayAvailability).omit({ id: true, createdAt: true });
export type DayAvailability = typeof dayAvailability.$inferSelect;
export type InsertDayAvailability = z.infer<typeof insertDayAvailabilitySchema>;

// ─── Rituels récurrents ──────────────────────────────────────────────────────
// La DÉFINITION d'un engagement répété (ex. « brief news 20 min tous les matins »).
// Elle survit à tout, notamment au redémarrage de la planification qui supprime les
// tâches futures : les tâches du jour n'en sont que le reflet, re-matérialisé.
export const recurringRituals = pgTable("recurring_rituals", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id), // null = transverse
  title: text("title").notNull(),
  days: text("days").notNull().default("mon,tue,wed,thu,fri"), // même format que work_days
  startTime: text("start_time").notNull(),                     // "HH:MM"
  durationMinutes: integer("duration_minutes").notNull().default(30),
  // Toutes les N semaines (1 = chaque semaine), comptées depuis la semaine de `anchorDate`.
  intervalWeeks: integer("interval_weeks").notNull().default(1),
  anchorDate: date("anchor_date"),
  // Se fait APRÈS ce créneau (le montage après la séance photo) : sauté quand la dernière
  // occurrence de celui-ci, dans les 7 jours, n'a pas été faite (2 déc. 2026).
  apresRitualId: integer("apres_ritual_id"),
  // Indispensable aux objectifs (le tournage des Reels) : manqué, il revient le jour ouvré
  // suivant au lieu d'attendre sa prochaine date ; le reste de la journée s'organise autour.
  indispensable: boolean("indispensable").notNull().default(false),
  active: boolean("active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  index("idx_recurring_rituals_user").on(t.userId),
]);

export type RecurringRitual = typeof recurringRituals.$inferSelect;
export type InsertRecurringRitual = typeof recurringRituals.$inferInsert;

// Task schedule events — scheduling history for adaptive learning
export const taskScheduleEvents = pgTable("task_schedule_events", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull().references(() => tasks.id),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  previousStartTime: timestamp("previous_start_time"),
  newStartTime: timestamp("new_start_time"),
  previousEndTime: timestamp("previous_end_time"),
  newEndTime: timestamp("new_end_time"),
  changeType: text("change_type").notNull().default("moved"), // moved | resized | completed-early | skipped
  createdAt: timestamp("created_at").defaultNow(),
});

// Quick capture entries — intelligent inbox for unstructured thoughts
export const quickCaptureEntries = pgTable("quick_capture_entries", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  content: text("content").notNull(),
  captureType: text("capture_type").notNull().default("note"), // task | note | idea | reminder
  classifiedType: text("classified_type"), // AI-classified: task | note | idea | reminder | emotional_signal | behavioral_insight | unknown
  isProcessed: boolean("is_processed").default(false),
  convertedToTaskId: integer("converted_to_task_id").references(() => tasks.id),
  routingStatus: text("routing_status").default("inbox"), // inbox | routed | dismissed
  routedTo: text("routed_to"), // e.g. "task:42", "idea_board", "note"
  aiSummary: text("ai_summary"), // optional AI one-liner interpretation
  createdAt: timestamp("created_at").defaultNow(),
});

// ─── Persona Intelligence System ────────────────────────────────────────────

export const userPersonas = pgTable("user_personas", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  behaviorTraits: text("behavior_traits").array().notNull(),
  decisionStyle: text("decision_style").notNull(),
  preferredOutputStyle: text("preferred_output_style").notNull(),
});

export const targetPersonas = pgTable("target_personas", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  name: text("name").notNull(),
  industry: text("industry"),
  jobTitle: text("job_title"),
  companySize: text("company_size"),
  motivations: text("motivations").array(),
  frustrations: text("frustrations").array(),
  decisionTriggers: text("decision_triggers").array(),
  persuasionDrivers: text("persuasion_drivers").array(),
  preferredChannels: text("preferred_channels").array(),
  isAiGenerated: boolean("is_ai_generated").default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

export const personaAnalysisResults = pgTable("persona_analysis_results", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  personaType: text("persona_type").notNull(), // user | target
  inputContext: jsonb("input_context"),
  analysisResult: jsonb("analysis_result").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

export const personaStrategyMapping = pgTable("persona_strategy_mapping", {
  id: serial("id").primaryKey(),
  userPersonaId: integer("user_persona_id").notNull().references(() => userPersonas.id),
  targetPersonaId: integer("target_persona_id").references(() => targetPersonas.id),
  projectType: text("project_type"),
  successMode: text("success_mode"),
  recommendedStrategyTypes: text("recommended_strategy_types").array(),
  messagePatterns: text("message_patterns").array(),
  channelPreferences: text("channel_preferences").array(),
});

// ─── User Operating Profile — Behavioral Intelligence Layer ──────────────────

export const userOperatingProfiles = pgTable("user_operating_profiles", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().unique().references(() => users.id),
  planningStyle: text("planning_style"), // visual | list | time-blocked | flexible | spontaneous
  motivationStyle: text("motivation_style"), // achievement | progress | autonomy | connection | impact
  energyRhythm: text("energy_rhythm"), // morning-person | afternoon-peak | evening-owl | variable
  workBlockPreference: text("work_block_preference"), // deep-focused-blocks | short-sprints | flowing-with-mood | structured-schedule
  avoidanceTriggers: text("avoidance_triggers").array(), // visibility | perfectionism | starting | admin-tasks | selling | etc.
  frictionPatterns: text("friction_patterns").array(), // overthinking | comparing-to-others | fear-of-judgment | etc.
  encouragementStyle: text("encouragement_style"), // direct-and-brief | warm-and-supportive | structured-framework | reframe-and-question
  activationStyle: text("activation_style"), // smallest-next-step | big-picture-first | deadline-pressure | external-accountability
  selfDescribedFriction: text("self_described_friction"), // free-text
  setupComplete: boolean("setup_complete").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertUserOperatingProfileSchema = createInsertSchema(userOperatingProfiles).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type UserOperatingProfile = typeof userOperatingProfiles.$inferSelect;
export type InsertUserOperatingProfile = z.infer<typeof insertUserOperatingProfileSchema>;

// ─── Behavioral Signals — Memory Layer ───────────────────────────────────────

export const behavioralSignals = pgTable("behavioral_signals", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  signalType: text("signal_type").notNull(), // emotional_signal | behavioral_insight | avoidance_pattern | energy_state
  content: text("content").notNull(),
  aiInterpretation: text("ai_interpretation"),
  linkedContext: text("linked_context"), // e.g. "instagram_posting", "client_outreach"
  captureEntryId: integer("capture_entry_id").references(() => quickCaptureEntries.id),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertBehavioralSignalSchema = createInsertSchema(behavioralSignals).omit({
  id: true,
  createdAt: true,
});
export type BehavioralSignal = typeof behavioralSignals.$inferSelect;
export type InsertBehavioralSignal = z.infer<typeof insertBehavioralSignalSchema>;

// ─── Existing Tables ─────────────────────────────────────────────────────────

// Brand DNA configuration - comprehensive strategic framework
export const brandDna = pgTable("brand_dna", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  
  // Business identification fields
  businessName: varchar("business_name"),
  website: varchar("website"),
  linkedinProfile: varchar("linkedin_profile"),
  instagramHandle: varchar("instagram_handle"),
  
  // Section 1: Business Intelligence
  businessType: text("business_type").notNull(),
  businessModel: text("business_model").notNull(),
  revenueUrgency: text("revenue_urgency").notNull(),
  
  // Section 2: Audience Psychology
  targetAudience: text("target_audience").notNull(),
  corePainPoint: text("core_pain_point").notNull(),
  audienceAspiration: text("audience_aspiration").notNull(),
  
  // Section 3: Brand Positioning
  authorityLevel: text("authority_level").notNull(),
  communicationStyle: text("communication_style").notNull(),
  uniquePositioning: text("unique_positioning").notNull(),
  
  // Section 4: Platform Strategy
  platformPriority: text("platform_priority").notNull(),
  currentPresence: text("current_presence").notNull(),
  
  // Section 5: Goals & Timeline
  primaryGoal: text("primary_goal").notNull(),
  contentBandwidth: text("content_bandwidth").notNull(),
  successDefinition: text("success_definition").notNull(),
  
  // Bonus Questions (Optional)
  currentChallenges: text("current_challenges"),
  pastSuccess: text("past_success"),
  inspiration: text("inspiration"),

  // ─── Enriched Brand DNA fields (Task #15) ──────────────────────────────────

  // Offers & Market
  offers: text("offers"),
  priceRange: text("price_range"),
  clientJourney: text("client_journey"),
  competitorLandscape: text("competitor_landscape"),

  // Voice & Differentiation
  brandVoiceKeywords: text("brand_voice_keywords").array(),
  brandVoiceAntiKeywords: text("brand_voice_anti_keywords").array(),
  editorialTerritory: text("editorial_territory"),
  visualIdentityNotes: text("visual_identity_notes"),
  referenceBrands: text("reference_brands").array(),

  // Content & Platform depth
  contentPillarsDetailed: jsonb("content_pillars_detailed"),

  // Active Priorities
  activeBusinessPriority: text("active_business_priority"),
  currentBusinessStage: text("current_business_stage"),
  revenueTarget: text("revenue_target"),
  keyMilestones: jsonb("key_milestones"),
  teamStructure: text("team_structure"),
  operationalConstraints: text("operational_constraints"),
  geographicFocus: text("geographic_focus"),
  languageStrategy: text("language_strategy"),

  // Naya Intelligence
  nayaIntelligenceSummary: text("naya_intelligence_summary"),
  lastStrategyRefreshAt: timestamp("last_strategy_refresh_at"),

  // Legacy fields for backward compatibility
  tone: jsonb("tone"),
  contentPillars: text("content_pillars").array(),
  audience: text("audience"),
  painPoints: text("pain_points").array(),
  desires: text("desires").array(),
  offer: text("offer"),
  cta: text("cta"),
  ctaDestination: text("cta_destination"),
  businessGoal: text("business_goal"),
  
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Tasks for daily pilot board — now project-aware with scheduling fields
export const tasks = pgTable("tasks", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  title: text("title").notNull(),
  description: text("description"),
  type: text("type").notNull(), // content, outreach, admin, planning
  category: text("category").notNull(), // trust, conversion, engagement, planning
  priority: integer("priority").notNull().default(1),
  completed: boolean("completed").notNull().default(false),
  dueDate: timestamp("due_date"),
  contentId: integer("content_id").references(() => content.id),
  leadId: integer("lead_id").references(() => leads.id),
  // Scheduling fields
  suggestedStartTime: timestamp("suggested_start_time"),
  suggestedEndTime: timestamp("suggested_end_time"),
  estimatedDuration: integer("estimated_duration"), // minutes
  actualDuration: integer("actual_duration"), // minutes
  source: text("source").default("manual"), // generated | manual | capture | replan
  schedulingMode: text("scheduling_mode").default("flexible"), // flexible | fixed | suggested
  learnedAdjustmentCount: integer("learned_adjustment_count").default(0),
  activationPrompt: text("activation_prompt"), // Behavioral: gentle nudge to help user start
  scheduledDate: text("scheduled_date"), // YYYY-MM-DD — planning date (distinct from dueDate deadline)
  // Duration intelligence fields
  taskEnergyType: text("task_energy_type"), // deep_work | creative | admin | social | logistics | execution
  setupCost: text("setup_cost"),            // low | medium | high — cognitive cost to enter this task
  canBeFragmented: boolean("can_be_fragmented").default(true), // false = must be done in one sitting
  recommendedTimeOfDay: text("recommended_time_of_day"), // morning | afternoon | evening | flexible
  workflowGroup: text("workflow_group"),    // bundle label string — tasks sharing this label form a workflow
  // DESIGN NOTE: workflowGroup is a string label (pragmatic for now).
  // If bundle identity needs to be stable over time, this can be hashed or promoted to an FK without data loss.
  scheduledTime: text("scheduled_time"),    // HH:MM — time-of-day position within scheduledDate
  scheduledEndTime: text("scheduled_end_time"), // HH:MM — computed from scheduledTime + estimatedDuration
  milestoneTriggerId: integer("milestone_trigger_id"),
  milestoneId: integer("milestone_id").references(() => projectMilestones.id),
  // Plan à rebours : tâche critique (spec 2026-12-02).
  critique: boolean("critique").notNull().default(false),
  // Accueil v2 (spec 2026-12-06) : réponse de prospect, post à valider, publication échouée ; placée en tête de journée.
  urgent: boolean("urgent").notNull().default(false),
  ritualId: integer("ritual_id").references(() => recurringRituals.id),
  isBlockedByMilestone: boolean("is_blocked_by_milestone").default(false),
  campaignId: integer("campaign_id").references(() => campaigns.id),
  // Goal-driven tasks
  goalId: integer("goal_id").references(() => projectGoals.id),
  // Actionable task type + data (pour exécution depuis web/mobile)
  taskType: text("task_type").default("generic"), // generic | linkedin_message | post_publish | canva_task | call | email | outreach_action
  actionData: jsonb("action_data"), // { message?, postContent?, canvaBrief?, externalUrl?, leadName?, platform?, leadId? }
  createdAt: timestamp("created_at").defaultNow(),
  completedAt: timestamp("completed_at"),
  archivedAt: timestamp("archived_at"), // « ignorer/archiver » une tâche en retard non planifiée
  clientId: integer("client_id").references(() => clients.id),
  pourquoi: text("pourquoi"), // fil conducteur : en quoi cette tâche sert l'étape
}, (t) => [
  uniqueIndex("tasks_ritual_date_uq").on(t.ritualId, t.scheduledDate),
]);

/**
 * Trace des notifications de fin de tâche.
 *
 * Elle existe pour une seule raison : distinguer « restée sans réponse » de
 * « pas fait ». **Absence de réponse ≠ réponse négative** — la même distinction que
 * « non mesuré ≠ mesuré à zéro », et elle se perdra si personne ne la défend.
 *
 * Un compteur dans les préférences aurait suffi à la soupape, mais ne saurait pas dire
 * QUELLES notifications ont été ignorées — donc aucun diagnostic possible.
 */
export const taskPrompts = pgTable("task_prompts", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  scheduledFor: timestamp("scheduled_for").notNull(),
  answeredAt: timestamp("answered_at"),
  answer: text("answer"), // done | not_done ; null tant que sans réponse
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  // La reprogrammation des alarmes doit rester idempotente jusqu'en base.
  uniquePrompt: unique("task_prompts_unique").on(t.taskId, t.scheduledFor),
}));
export type TaskPrompt = typeof taskPrompts.$inferSelect;
export type InsertTaskPrompt = typeof taskPrompts.$inferInsert;

// Clients table - for Agency/Client management
export const clients = pgTable("clients", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  parentProjectId: integer("parent_project_id").notNull().references(() => projects.id),
  name: text("name").notNull(),
  contactName: text("contact_name"),
  email: text("email"),
  website: text("website"),
  lifecycleStage: text("lifecycle_stage").default("active"), // onboarding | active | retention | campaign | offboarding
  urgencyLevel: text("urgency_level").default("medium"),     // low | medium | high | critical
  monthlyRetainer: text("monthly_retainer"),
  notes: text("notes"),
  isActive: boolean("is_active").default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertClientSchema = createInsertSchema(clients).omit({
  id: true,
  createdAt: true,
});
export type Client = typeof clients.$inferSelect;
export type InsertClient = z.infer<typeof insertClientSchema>;

// ─── Content calendar and generation — now project-aware
export const content = pgTable("content", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  title: text("title").notNull(),
  body: text("body").notNull(),
  platform: text("platform").notNull(),
  contentType: text("content_type").notNull(),
  pillar: text("pillar").notNull(),
  goal: text("goal").notNull(),
  // Intention au sens de la triangulation Fil 1 × Fil 3 : "awareness" | "consideration"
  // | "conversion". NE PAS confondre avec `goal` ci-dessus, champ libre requis qui n'est
  // pas une intention. `null` = intention inconnue → le contenu est exclu du scoring,
  // jamais deviné.
  intent: text("intent"),
  status: text("status").notNull().default("draft"),
  contentStatus: text("content_status").default("idea"),
  scheduledFor: timestamp("scheduled_for"),
  publishedAt: timestamp("published_at"),
  metrics: jsonb("metrics"),
  mediaIds: jsonb("media_ids").default([]),
  mediaUrl: text("media_url"),
  mediaFileName: text("media_file_name"),
  campaignId: integer("campaign_id").references(() => campaigns.id), // lien vers la campagne d'origine
  socialAccountId: integer("social_account_id").references(() => socialAccounts.id),
  autoPost: boolean("auto_post").default(true),
  postStatus: text("post_status").default("pending"), // pending|uploading|processing|posting|posted|failed
  platformPostId: text("platform_post_id"),
  // ── Refonte publication sociale (Metricool/Later) ──
  postFormat: text("post_format").default("feed_image"), // feed_image|feed_video|carousel|story|reel|short|text
  crossPostGroupId: text("cross_post_group_id"),         // regroupe les lignes d'un même post multi-réseaux
  // Premier commentaire posté juste après la publication (Instagram, LinkedIn, Facebook), et
  // quand il l'a été (jamais deux fois). Couverture d'un Reel : image, ou instant de la vidéo.
  premierCommentaire: text("premier_commentaire"),
  premierCommentaireAt: timestamp("premier_commentaire_at"),
  couvertureUrl: text("couverture_url"),
  couvertureOffsetMs: integer("couverture_offset_ms"),
  // Options de publication (API officielles). Instagram : texte alternatif des images, comptes
  // collaborateurs (≤ 3), Reel affiché dans le fil (null = choix d'Instagram), nom de l'audio
  // original du Reel. LinkedIn : carrousel publié en document PDF (une image par page).
  texteAlternatif: text("texte_alternatif"),
  collaborateurs: jsonb("collaborateurs"),                  // string[] (noms Instagram, ≤ 3)
  raison: text("raison"),                                  // cerveau (2026-12-08) : en quoi le post sert l'objectif, une phrase
  langue: text("langue"),                                  // cerveau : « en » si le post entier est en anglais ; vide = langue de la marque
  forme: text("forme"),                                    // cerveau : forme de contenu (regard, coulisses…)
  reshareParent: text("reshare_parent"),                   // chantier B : URN du post LinkedIn repartagé (relais de l'Agence)
  reelDansLeFil: boolean("reel_dans_le_fil"),
  nomAudio: text("nom_audio"),
  linkedinDocument: boolean("linkedin_document"),
  // « À finir sur le téléphone » (lot 10) : ce que les API ne savent pas faire (stickers,
  // mentions et musique de story, musique sous licence d'un Reel…). Le post n'est JAMAIS publié
  // par le worker, même avec un compte connecté : une tâche « Publier » porte la légende, le
  // premier commentaire, les hashtags et les médias à télécharger, à l'heure prévue.
  finirSurTelephone: boolean("finir_sur_telephone").default(false),
  videoMeta: jsonb("video_meta"),                        // { durationSec, width, height, thumbnailUrl }
  providerContainerId: text("provider_container_id"),    // conteneur média IG/FB / publish_id TikTok (async)
  lastError: text("last_error"),                         // dernier message d'échec de publication
  // ── Routage depuis une tâche (lot D), et import d'un texte collé ───────────
  //
  // Noms des champs que NAYA A DÉDUITS au lieu de les recevoir de l'utilisatrice, quelle
  // que soit l'origine du contenu. Par exemple ["platform", "pillar"] : la plateforme et
  // le pilier ont été devinés, le titre et le corps viennent du texte écrit. Origines
  // actuelles : le routage depuis l'espace de travail d'une tâche, et l'import d'un
  // texte libre collé par l'utilisatrice (calendrier de contenu écrit ailleurs).
  //
  // Trois états DISTINCTS, et la distinction est le point :
  //   null  → question sans objet. Contenu créé autrement que par le routage d'une tâche,
  //           ou antérieur à cette colonne. On ne sait pas, et on ne prétend pas savoir.
  //   []    → routage effectué, RIEN n'a été déduit : tout vient de l'utilisatrice.
  //   [...] → ces champs-là sont des suppositions, à vérifier.
  //
  // Sans cette colonne, un pilier mal deviné serait indiscernable d'un pilier choisi, et
  // fausserait les statistiques d'attribution sans que rien ne le signale — le défaut que
  // ce dépôt corrige partout : une absence de mesure présentée comme une mesure.
  deducedFields: text("deduced_fields").array(),
  //
  // Tâche dont ce contenu est issu. `null` = contenu créé autrement.
  //
  // Sert à deux choses, et la seconde est la plus importante : retrouver l'origine d'un
  // brouillon, et surtout ÉVITER LES DOUBLONS. Sans ce lien, cliquer deux fois sur
  // Enregistrer créerait deux brouillons identiques dans le calendrier, sans qu'aucun des
  // deux ne sache que l'autre existe.
  //
  // Référence souple (pas de FK) : supprimer une tâche ne doit pas emporter le contenu
  // rédigé en la réalisant — c'est le travail de l'utilisatrice, pas un sous-produit.
  sourceTaskId: integer("source_task_id"),
  // ── Fondations : la motivation d'achat (angle) et le format créatif du contenu ──
  // `angle` : `cle` d'une motivation des fondations, ou "aucun" (déjà examiné, hors
  // motivations : on ne le réétiquette pas). `etiquetage` : "naya" | "utilisatrice". Une
  // étiquette posée par l'utilisatrice n'est jamais écrasée par la routine.
  angle: text("angle"),
  formatCreatif: text("format_creatif"),
  etiquetage: text("etiquetage"),
  // ── Atelier de contenu (spec 2026-10-14) ──
  // La consigne du plan (l'idée du post), mise de côté quand Naya rédige le texte : le texte
  // devient le brouillon. Sert aussi de verrou — rédiger = poser la consigne si elle est vide :
  // un post n'est jamais rédigé deux fois automatiquement.
  consigne: text("consigne"),
  // Chantier D : le script tourné (collé par l'utilisatrice), source de l'article de la semaine.
  script: text("script"),
  // Profils de veille : la tendance dont le post s'inspire (null = aucune), et la tendance de
  // la marque d'où il a été créé (« En faire un post »). Entiers simples, sans clé étrangère :
  // les tendances ne sont jamais supprimées, et le post ne doit jamais dépendre d'elles.
  tendanceId: integer("tendance_id"),
  tendanceProjetId: integer("tendance_projet_id"),
  // Fil conducteur : le circuit qui a créé le post. `presence` = proposé par Naya pour garder
  // la cadence minimale de présence (fil/presence.ts) ; null = tout autre post.
  origine: text("origine"),
  // Déclinaison (spec 2026-12-04) : la source dont ce post reprend le sujet et la matière.
  // null = une source. Une déclinaison ne compte pas dans le budget de production.
  sourceId: integer("source_id").references((): AnyPgColumn => content.id, { onDelete: "set null" }),
  // Atelier v2 (spec 2026-12-06-atelier-board) : le post d'un essai (« Tes envies »), rédigé par Naya.
  essaiId: integer("essai_id").references((): AnyPgColumn => essais.id, { onDelete: "set null" }),
  // Suivi des salons (spec 2026-12-28) : le salon dont parle ce post, et son rôle : annonce | jour | apres.
  // Rédigé par Naya comme un post de campagne ; « jour » et « apres » attendent les notes prises sur place.
  salonId: integer("salon_id").references((): AnyPgColumn => salons.id, { onDelete: "set null" }),
  salonRole: text("salon_role"),
  // Naya t'écoute (spec 2026-12-06) : les règles de contenu que la rédaction déclare avoir
  // appliquées (identifiants de regles_contenu, au plus 2).
  reglesAppliquees: jsonb("regles_appliquees").$type<number[] | null>(),
  // Corbeille : un post supprimé depuis le calendrier y reste 30 jours avant de disparaître
  // des vues, restaurable. null = vivant. Un post dans la corbeille ne part JAMAIS (le worker
  // l'exclut) et sort de toutes les listes (calendrier, atelier, présence).
  supprimeLe: timestamp("supprime_le"),
  // Autolistes (lot 6) : le post a été posé par une autoliste, pour ce post de sa file et ce
  // créneau (l'instant prévu par la liste, gardé même si le post est déplacé). Un créneau
  // n'est jamais posé deux fois sur le même compte (index unique ci-dessous). null = autre post.
  autolisteId: integer("autoliste_id").references((): AnyPgColumn => autolistes.id, { onDelete: "set null" }),
  autolistePostId: integer("autoliste_post_id").references((): AnyPgColumn => autolistePosts.id, { onDelete: "set null" }),
  autolisteCreneau: timestamp("autoliste_creneau"),
  // Validation client (lot 8) : "a_valider" | "validee" | "refusee" ; null = hors validation.
  // Un post « à valider » ou « refusé » d'une marque dont la validation est active ne part
  // jamais seul (worker). `validation_demandee_at` : la dernière demande (envoi ou relance après
  // une modification) — seules les décisions postérieures comptent.
  validationStatut: text("validation_statut"),
  validationDemandeeAt: timestamp("validation_demandee_at"),
  // Posts programmés hors de Naya (spec 2026-12-10-posts-metricool) : l'identifiant du post
  // chez Metricool (jamais deux fois le même pour une utilisatrice : index partiel ci-dessous).
  // null = post né dans Naya et jamais vu dans Metricool.
  metricoolRef: text("metricool_ref"),
  // Le post de Naya que celui-ci remplace (rapprochement avec un post Metricool équivalent).
  remplaceContentId: integer("remplace_content_id").references((): AnyPgColumn => content.id, { onDelete: "set null" }),
  // État du rapprochement : "fait" | "a_confirmer" | "aucun" ; transitoires (réservations) :
  // "en_jugement" (le tour juge) | "en_choix" (le choix de Jeanne s'applique) ; null = jamais jugé.
  rapprochement: text("rapprochement"),
  // Envoi à Metricool (spec 2026-12-21-metricool-envoi) : les choix du post pour Metricool
  // (musique, Reel d'essai, comptes identifiés) et la trace du dernier envoi (marque, empreinte).
  // null = jamais concerné. Jamais recopié par une duplication (voir `sansEnvoiMetricool`).
  envoiMetricool: jsonb("envoi_metricool").$type<EnvoiMetricool | null>(),
  // Les options du réseau choisies sur la carte (spec 2026-12-21-metricool-envoi § 8) : titre
  // YouTube ou du document, sondage, tableau Pinterest, audience YouTube, partenariat Instagram.
  // C'est le contenu du post : une copie les garde. null = aucune.
  optionsReseau: jsonb("options_reseau").$type<OptionsReseau | null>(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  autolisteCreneauUnique: uniqueIndex("content_autoliste_creneau_idx").on(t.autolisteId, t.autolisteCreneau, t.socialAccountId),
  metricoolRefUnique: uniqueIndex("content_user_metricool_ref_idx").on(t.userId, t.metricoolRef).where(sql`${t.metricoolRef} is not null`),
}));

/**
 * Reels d'essai par jour (spec 2026-12-10-posts-metricool) : combien de Reels de cette marque
 * sont prévus un jour donné, relevé dans Metricool. Un seul relevé par (utilisatrice, marque, jour).
 */
export const reelsEssaiJour = pgTable("reels_essai_jour", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull(),
  projectId: integer("project_id").notNull(),
  jour: date("jour").notNull(),
  nombre: integer("nombre").notNull(),
  majLe: timestamp("maj_le").defaultNow(),
}, (t) => ({
  parJour: uniqueIndex("reels_essai_jour_user_project_jour_idx").on(t.userId, t.projectId, t.jour),
}));
export type ReelsEssaiJour = typeof reelsEssaiJour.$inferSelect;
export type InsertReelsEssaiJour = typeof reelsEssaiJour.$inferInsert;

/**
 * Notes internes d'un post : un fil de notes courtes, visibles seulement dans Naya (jamais
 * publiées). L'autrice est l'utilisatrice.
 */
export const notesPost = pgTable("notes_post", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  contentId: integer("content_id").notNull().references(() => content.id, { onDelete: "cascade" }),
  texte: text("texte").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  parPost: index("notes_post_content_idx").on(t.contentId),
}));
export type NotePost = typeof notesPost.$inferSelect;

/**
 * Historique d'un post : journal en ajout seul des événements qui comptent (créé, texte
 * modifié, date déplacée, programmé, publié, échec, dupliqué, corbeille…). Écrit au mieux :
 * un journal qui échoue ne fait jamais échouer le geste.
 */
export const historiquePost = pgTable("historique_post", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  contentId: integer("content_id").notNull().references(() => content.id, { onDelete: "cascade" }),
  evenement: text("evenement").notNull(),
  details: jsonb("details"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  parPost: index("historique_post_content_idx").on(t.contentId),
}));
export type HistoriquePost = typeof historiquePost.$inferSelect;

/**
 * Bibliothèque (lot 3) : textes enregistrés — courts passages réutilisables (signature,
 * hashtags, appel à l'action) à insérer dans une légende ou un premier commentaire. Propres à
 * l'utilisatrice, rangés éventuellement sous un projet (null = pour toutes ses marques).
 */
export const textesEnregistres = pgTable("textes_enregistres", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  titre: text("titre").notNull(),
  texte: text("texte").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  parUtilisatrice: index("textes_enregistres_user_idx").on(t.userId),
}));
export type TexteEnregistre = typeof textesEnregistres.$inferSelect;

/**
 * Bibliothèque (lot 3) : posts modèles. `contenu` garde le texte de chaque réseau, les médias,
 * le format et les options (shared/bibliotheque.ts, `contenuDeModele`) ; jamais la date ni le
 * compte. Utiliser un modèle crée un brouillon, jamais programmé.
 */
export const modelesPost = pgTable("modeles_post", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  nom: text("nom").notNull(),
  contenu: jsonb("contenu").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  parUtilisatrice: index("modeles_post_user_idx").on(t.userId),
}));
export type ModelePost = typeof modelesPost.$inferSelect;

/**
 * Liens courts (lot 5, inspiré de Metricool) : www.hellonaya.app/l/<code> redirige (302) vers
 * `url_cible`, UTM ajoutés sans écraser ceux déjà présents (shared/liens.ts). Les clics sont des
 * compteurs : aucune IP, aucun user-agent, aucune donnée personnelle n'est gardée.
 * `origine` : « composeur » (raccourci depuis une légende) ou « smartlink » (bouton, tuile).
 */
export const liensCourts = pgTable("liens_courts", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  code: varchar("code", { length: 7 }).notNull(),
  urlCible: text("url_cible").notNull(),
  utm: jsonb("utm").notNull().default({}),
  origine: text("origine").notNull().default("composeur"),
  clics: integer("clics").notNull().default(0),
  dernierClicAt: timestamp("dernier_clic_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  codeUnique: uniqueIndex("liens_courts_code_idx").on(t.code),
  parUtilisatrice: index("liens_courts_user_idx").on(t.userId, t.createdAt),
}));
export type LienCourt = typeof liensCourts.$inferSelect;

/** Clics par jour (Paris) d'un lien court, pour les courbes et « 30 derniers jours ». */
export const clicsLiens = pgTable("clics_liens", {
  lienId: integer("lien_id").notNull().references(() => liensCourts.id, { onDelete: "cascade" }),
  jour: date("jour").notNull(),
  clics: integer("clics").notNull().default(0),
}, (t) => ({
  pk: uniqueIndex("clics_liens_lien_jour_idx").on(t.lienId, t.jour),
}));

/**
 * SmartLink (lot 5) : la page publique « lien en bio » d'une marque, www.hellonaya.app/b/<slug>.
 * Une par marque (projectId null = la marque des Réglages). `boutons` : liste ordonnée
 * [{ id, libelle, url, actif, lienId, code }] ; `liens_tuiles` : { contentId: { url, lienId, code } }
 * pour la grille des dernières publications Instagram. Chaque clic passe par un lien court.
 */
export const smartlinks = pgTable("smartlinks", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  slug: varchar("slug", { length: 40 }).notNull(),
  titre: text("titre").notNull().default(""),
  bio: text("bio").notNull().default(""),
  avatarUrl: text("avatar_url"),
  theme: jsonb("theme").notNull().default({}),
  boutons: jsonb("boutons").notNull().default([]),
  tuilesActives: boolean("tuiles_actives").notNull().default(false),
  liensTuiles: jsonb("liens_tuiles").notNull().default({}),
  actif: boolean("actif").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  slugUnique: uniqueIndex("smartlinks_slug_idx").on(t.slug),
  parUtilisatrice: index("smartlinks_user_idx").on(t.userId),
}));
export type Smartlink = typeof smartlinks.$inferSelect;

/**
 * Validation client (lot 8, inspiré de Metricool) : réglages par marque. `regle` "un" (une
 * validation suffit) ou "tous" (tous les relecteurs) ; un refus suffit toujours à refuser.
 * `relecteurs` : [{ nom, email }] (10 au plus), sans compte Naya.
 */
export const validationProjet = pgTable("validation_projet", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  actif: boolean("actif").notNull().default(false),
  regle: text("regle").notNull().default("un"),
  relecteurs: jsonb("relecteurs").notNull().default([]),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  projetUnique: uniqueIndex("validation_projet_project_idx").on(t.projectId),
}));
export type ValidationProjet = typeof validationProjet.$inferSelect;

/** Les décisions et commentaires des relecteurs sur un post (journal en ajout seul). */
export const validationsPost = pgTable("validations_post", {
  id: serial("id").primaryKey(),
  contentId: integer("content_id").notNull().references(() => content.id, { onDelete: "cascade" }),
  relecteurEmail: text("relecteur_email").notNull(),
  decision: text("decision").notNull(), // validee | refusee | commentaire
  commentaire: text("commentaire"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  parPost: index("validations_post_content_idx").on(t.contentId, t.createdAt),
}));
export type ValidationPost = typeof validationsPost.$inferSelect;

/**
 * Portail de validation d'une marque : lien privé /v/<token>, sans compte. Régénérer coupe
 * l'ancien lien ; `actif` false = lien coupé ; `expire_at` facultatif.
 */
export const portailsValidation = pgTable("portails_validation", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  token: varchar("token", { length: 64 }).notNull(),
  actif: boolean("actif").notNull().default(true),
  expireAt: timestamp("expire_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  tokenUnique: uniqueIndex("portails_validation_token_idx").on(t.token),
  parProjet: index("portails_validation_project_idx").on(t.projectId),
}));
export type PortailValidation = typeof portailsValidation.$inferSelect;

/**
 * Autolistes (lot 6, inspiré de Metricool) : une file de posts publiée seule à des créneaux
 * récurrents (heure + jours de la semaine, `jours` 0 = dimanche … 6 = samedi, heure de
 * `fuseau`), sur les comptes choisis (ids de social_accounts du périmètre de la marque).
 * `en_boucle` : un post publié repart en fin de file (evergreen) ; sinon il est consommé.
 * Le planificateur pose les 7 prochains jours en posts ordinaires du calendrier (autoPost),
 * publiés par le worker habituel. `problemes` : ce qui a empêché le dernier passage de poser
 * un créneau ([{ creneau, postId, compteId, raisons }]).
 */
export const autolistes = pgTable("autolistes", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  nom: text("nom").notNull(),
  actif: boolean("actif").notNull().default(true),
  enBoucle: boolean("en_boucle").notNull().default(false),
  creneaux: jsonb("creneaux").notNull().default([]),
  comptes: jsonb("comptes").notNull().default([]),
  fuseau: text("fuseau").notNull().default("Europe/Paris"),
  problemes: jsonb("problemes").notNull().default([]),
  derniereMaterialisationAt: timestamp("derniere_materialisation_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  parUtilisatrice: index("autolistes_user_idx").on(t.userId),
}));
export type Autoliste = typeof autolistes.$inferSelect;

/**
 * Les posts d'une autoliste (200 au plus), dans l'ordre de la file. `contenu` : le modèle de
 * post de la bibliothèque (texte par réseau, médias, format, options — shared/bibliotheque.ts).
 * `actif` false : consommé (publié, liste sans boucle) ou mis de côté.
 */
export const autolistePosts = pgTable("autoliste_posts", {
  id: serial("id").primaryKey(),
  autolisteId: integer("autoliste_id").notNull().references(() => autolistes.id, { onDelete: "cascade" }),
  ordre: integer("ordre").notNull().default(0),
  contenu: jsonb("contenu").notNull(),
  publieFois: integer("publie_fois").notNull().default(0),
  dernierPassageAt: timestamp("dernier_passage_at"),
  actif: boolean("actif").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => ({
  parListe: index("autoliste_posts_liste_idx").on(t.autolisteId, t.ordre),
}));
export type AutolistePost = typeof autolistePosts.$inferSelect;

/**
 * Groupes de marques (lot 9, inspiré des « brand groups » de Metricool) : un paquet de projets
 * pour piloter la communication de plusieurs marques ensemble (calendrier, composeur). Un projet
 * peut appartenir à plusieurs groupes. Supprimer un groupe ne touche à aucun projet ni post.
 */
export const groupesMarques = pgTable("groupes_marques", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  nom: varchar("nom", { length: 80 }).notNull(),
  couleur: varchar("couleur", { length: 7 }).notNull().default("#6366f1"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => ({
  parUtilisatrice: index("groupes_marques_user_idx").on(t.userId),
}));
export type GroupeMarques = typeof groupesMarques.$inferSelect;

export const groupeMarquesProjets = pgTable("groupe_marques_projets", {
  id: serial("id").primaryKey(),
  groupeId: integer("groupe_id").notNull().references(() => groupesMarques.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
}, (t) => ({
  paireUnique: uniqueIndex("groupe_marques_projets_paire_idx").on(t.groupeId, t.projectId),
  parProjet: index("groupe_marques_projets_project_idx").on(t.projectId),
}));

/**
 * Réception par contenu — signaux RAPIDES (SCHEMA-TRIANGULATION.md §C.2).
 *
 * RGPD par construction : cette table ne porte QUE des compteurs agrégés et un score.
 * Aucune identité, aucun texte d'audience, aucun identifiant de commentateur. Un futur
 * adaptateur réseau peut lire des commentaires pour en dériver un sentiment agrégé, il ne
 * doit JAMAIS en persister le texte ni l'auteur.
 *
 * On ne stocke pas les likes : c'est de la vanité au sens de la spec.
 */
export const contentReception = pgTable("content_reception", {
  id: serial("id").primaryKey(),
  contentId: integer("content_id").notNull().references(() => content.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id),
  platform: text("platform").notNull(),
  saves: integer("saves"),
  shares: integer("shares"),
  comments: integer("comments"),
  reach: integer("reach"),               // sert à normaliser : sans elle, pas de taux
  sentimentScore: doublePrecision("sentiment_score"), // -1..1, optionnel
  receivedVsIntentScore: doublePrecision("received_vs_intent_score"),
  confidence: doublePrecision("confidence"),
  rationale: text("rationale"),
  source: text("source").notNull().default("manual"), // manual | csv | <futur adaptateur>
  measuredAt: timestamp("measured_at").notNull(),     // normalisé au jour pour l'idempotence
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  // Idempotence de l'ingestion : rejouer le même import écrase, ne double pas.
  uniqueMeasure: unique("content_reception_unique_measure").on(t.contentId, t.platform, t.measuredAt),
}));
export type ContentReception = typeof contentReception.$inferSelect;
export type InsertContentReception = typeof contentReception.$inferInsert;

/**
 * Conversion par marque — signal LENT (SCHEMA-TRIANGULATION.md §C.3).
 * Une conversion appartient à une MARQUE, jamais à un post.
 */
export const brandConversions = pgTable("brand_conversions", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id),
  convertedAt: timestamp("converted_at").notNull(),
  conversionType: text("conversion_type"),      // lead | vente | rdv ...
  value: doublePrecision("value"),
  /**
   * FIGÉE au moment du calcul, copiée depuis projects.attribution_window_days.
   * Ne JAMAIS relire la valeur du projet pour une conversion passée : changer la fenêtre
   * d'une marque ne doit rien changer à son historique d'attribution.
   */
  attributionWindowDays: integer("attribution_window_days"),
  createdAt: timestamp("created_at").defaultNow(),
});
export type BrandConversion = typeof brandConversions.$inferSelect;
export type InsertBrandConversion = typeof brandConversions.$inferInsert;

/**
 * Crédit multi-touch. La somme des poids d'une conversion vaut exactement 1.
 * JAMAIS de last-touch — voir l'en-tête de server/services/attribution/attribute.ts.
 */
export const conversionAttributions = pgTable("conversion_attributions", {
  id: serial("id").primaryKey(),
  conversionId: integer("conversion_id").notNull()
    .references(() => brandConversions.id, { onDelete: "cascade" }),
  contentId: integer("content_id").notNull()
    .references(() => content.id, { onDelete: "cascade" }),
  creditWeight: doublePrecision("credit_weight").notNull(),
}, (t) => ({
  // Un contenu ne peut pas être crédité deux fois pour la même conversion.
  uniqueCredit: unique("conversion_attributions_unique_credit").on(t.conversionId, t.contentId),
}));
export type ConversionAttribution = typeof conversionAttributions.$inferSelect;

/**
 * Concurrents — SCHÉMA SEUL (SCHEMA-TRIANGULATION.md bloc C bis).
 * Créés maintenant pour éviter une migration de plus. AUCUNE ingestion dans ce lot.
 */
export const competitors = pgTable("competitors", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id),
  name: text("name").notNull(),
  handle: text("handle"),
  platform: text("platform"),
  isActive: boolean("is_active").default(false), // false = listé, pas encore suivi
  createdAt: timestamp("created_at").defaultNow(),
});

/**
 * Réception concurrent — taux NORMALISÉS uniquement, jamais de valeurs brutes, jamais
 * d'auteur. Restitution produit : apprentissage, jamais scoreboard.
 */
export const competitorReception = pgTable("competitor_reception", {
  id: serial("id").primaryKey(),
  competitorId: integer("competitor_id").notNull().references(() => competitors.id, { onDelete: "cascade" }),
  postRef: text("post_ref"),
  engagementRate: doublePrecision("engagement_rate"),
  sentimentScore: doublePrecision("sentiment_score"),
  observedAt: timestamp("observed_at").defaultNow(),
});

// ─── Prospection Campaigns ────────────────────────────────────────────────────
// Campagnes de prospection (distinctes des campagnes marketing)
export const prospectionCampaigns = pgTable("prospection_campaigns", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  name: text("name").notNull(),
  status: text("status").notNull().default("active"), // active | paused | completed
  targetSector: text("target_sector"),               // ex: "Viticulture, Oenotourisme"
  digitalLevel: text("digital_level").default("tous"), // fort | faible | tous
  channel: text("channel").default("linkedin"),       // linkedin | email | both
  audience: text("audience").notNull().default("froid"), // froid | relations (public déjà connecté : pas d'invitation)
  offer: text("offer"),                               // l'offre proposée à ce segment
  prospectsPerDay: integer("prospects_per_day").default(3),
  buyingSignals: text("buying_signals"),              // critères de qualification
  campaignBrief: text("campaign_brief"),              // proposition en une phrase
  messageAngle: text("message_angle"),                // angle d'approche unique
  messageInstructions: text("message_instructions"),  // consignes de rédaction spécifiques à cette campagne (override/complément du global)
  marche: text("marche"),                             // cerveau (2026-12-08) : code pays ISO à 2 lettres du marché visé (ex. GB)
  langue: text("langue"),                             // cerveau : « fr » | « en », langue des posts qui servent cette campagne
  linkedCampaignId: integer("linked_campaign_id"),    // FK → campaigns.id (set après création)
  salonsLus: text("salons_lus"),                      // empreinte du texte déjà lu pour y repérer un salon (suivi des salons)
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
export const insertProspectionCampaignSchema = createInsertSchema(prospectionCampaigns).omit({ id: true, createdAt: true, updatedAt: true });
export type InsertProspectionCampaign = z.infer<typeof insertProspectionCampaignSchema>;
export type ProspectionCampaign = typeof prospectionCampaigns.$inferSelect;

// Lead management and outreach — now project-aware
export const leads = pgTable("leads", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  prospectionCampaignId: integer("prospection_campaign_id").references(() => prospectionCampaigns.id),
  name: text("name").notNull(),
  email: text("email"),
  company: text("company"),
  role: text("role"),                   // titre exact du prospect
  sector: text("sector"),              // secteur détecté
  platform: text("platform"),
  profileUrl: text("profile_url"),     // URL générique
  linkedinUrl: text("linkedin_url"),   // URL profil LinkedIn
  instagramUrl: text("instagram_url"), // URL compte Instagram
  status: text("status").notNull().default("discovered"),
  //
  // Accord EXPLICITE de l'utilisatrice pour contacter ce prospect (lot E).
  //
  // Un INSTANT, pas un booleen : savoir qu'une validation a eu lieu sans savoir quand la
  // rendrait inexploitable le jour ou un message part et qu'il faut comprendre pourquoi.
  //   null      -> jamais valide. Ce n'est PAS « refuse » : c'est « personne n'a encore
  //                regarde ». 41 prospects sont exactement dans cet etat aujourd'hui.
  //   une date  -> l'utilisatrice a approuve, a cet instant.
  //
  // La barriere est dans prospection-validation.ts : le passage a `connection_sent` — la
  // premiere etape qui touche reellement le prospect — l'exige. LinkedIn n'accorde aucun
  // accord d'automatisation pour les invitations ; un message part parce qu'une personne
  // l'a voulu, jamais parce qu'un minuteur est arrive a echeance.
  validatedAt: timestamp("validated_at"),
  //
  // ── Qualification par l'audit (lot 7) ──────────────────────────────────────
  //
  // Verdict de Naya au vu de l'audit : retenu | ecarte | attention_particuliere.
  // `null` = JAMAIS QUALIFIE. Ce n'est pas « ecarte » : un audit non fait, un appel rate,
  // ou un prospect anterieur au dispositif laissent cette colonne vide. Les 120 prospects
  // de la production y sont aujourd'hui.
  qualificationVerdict: text("qualification_verdict"),
  //
  // POURQUOI. Jamais vide quand un verdict existe — c'est ce qui rend un tri automatique
  // contestable. Un prospect ecarte sans motif est un prospect perdu sans recours.
  qualificationRaison: text("qualification_raison"),
  //
  // haute | moyenne | basse. Un `ecarte` ne retire de la campagne qu'en confiance HAUTE ;
  // en dessous, le doute remonte a l'utilisatrice au lieu d'agir.
  qualificationConfiance: text("qualification_confiance"),
  //
  // Instant de la qualification, pour savoir si elle precede ou suit une modification de
  // l'audit. Un booleen ne le dirait pas.
  qualifiedAt: timestamp("qualified_at"),
  // Pipeline prospection complet
  stage: text("stage").default("identified"),
  // identified | messages_ready | connection_sent | connected |
  // followup1_sent | followup2_sent | in_discussion | proposal_sent | signed | no_follow
  score: text("score").notNull().default("cold"),
  tags: text("tags").array(),
  notes: text("notes"),
  strategicNotes: text("strategic_notes"), // audit 6 sections (JSON stringifié)
  message1: text("message1"),              // message de connexion LinkedIn (≤200 cars)
  message2: text("message2"),              // message de suivi après connexion
  message3: text("message3"),              // message de clôture
  // ─── Pipeline d'enrichissement (plan enrichissement) ───────────────────────
  enriched: boolean("enriched").notNull().default(false), // profil enrichi (phase 3)
  priority: text("priority"),              // hot | warm — dérivé d'un signal d'achat
  auditNotes: text("audit_notes"),         // audit structuré adapté au secteur (JSON stringifié)
  linkedinMessage: text("linkedin_message"), // note de connexion LinkedIn (≤200 cars)
  emailMessage: text("email_message"),     // email personnalisé (5-8 phrases)
  enrichedProfile: jsonb("enriched_profile"), // données brutes scrapées (linkedin/instagram/web)
  firstContactDate: timestamp("first_contact_date"),
  lastContactDate: timestamp("last_contact_date"),
  nextFollowUp: timestamp("next_follow_up"),
  enrichedAt: timestamp("enriched_at"),   // date de dernière génération IA
  linkedinConnectedAt: timestamp("linkedin_connected_at"), // invitation LinkedIn acceptée (poller Unipile)
  linkedinProviderId: text("linkedin_provider_id"),        // identifiant LinkedIn interne (Unipile)
  relationVerifieeAt: timestamp("relation_verifiee_at"),   // vérification du public de campagne faite
  exclusionRaison: text("exclusion_raison"),               // pourquoi le lead est écarté de la campagne
  /**
   * Pourquoi ce lead n'est pas joignable par la fenêtre horaire (pays inconnu,
   * aucun créneau commun). `null` = joignable. JAMAIS un refus silencieux :
   * cette colonne existe pour qu'un lead écarté soit visible et diagnosticable.
   *
   * N'y écrire QUE les raisons structurelles ("country_unknown", "no_common_window") —
   * le lead ne sera jamais joignable en l'état. Les raisons temporelles
   * ("not_a_workday", "outside_window") sont vraies la majorité du temps et ne
   * doivent JAMAIS être persistées ici : elles écraseraient cette colonne à chaque
   * passage du worker et transformeraient un simple "pas maintenant" en "jamais".
   * Effacer (repasser à `null`) dès qu'un lead redevient joignable — une raison
   * périmée est aussi trompeuse qu'une absence de raison.
   */
  outreachUnreachableReason: text("outreach_unreachable_reason"),
  archivedAt: timestamp("archived_at"),   // soft-delete (pattern tasks) : non nul = archivé, exclu des vues actives
  // Brief stratégique du prospect (déclencheur réel, preuve choisie, raison, angles par touche).
  // Écrit une fois après l'enrichissement ; pilote toute la rédaction. Voir prospection/brief.ts.
  prospectBrief: jsonb("prospect_brief"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Outreach messages — now project-aware
export const outreachMessages = pgTable("outreach_messages", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  leadId: integer("lead_id").notNull().references(() => leads.id),
  platform: text("platform").notNull(),
  messageType: text("message_type").notNull(),
  subject: text("subject"),
  body: text("body").notNull(),
  sentAt: timestamp("sent_at"),
  responseReceived: boolean("response_received").notNull().default(false),
  responseDate: timestamp("response_date"),
  // Tracking (webhook SendGrid)
  openedAt: timestamp("opened_at"),
  clickedAt: timestamp("clicked_at"),
  bouncedAt: timestamp("bounced_at"),
  // Identifiants côté fournisseur (Unipile) : rattachent le message et son fil à la boîte de réponses.
  providerMessageId: text("provider_message_id"),
  providerThreadId: text("provider_thread_id"),
  // Ce qui marche (1er déc. 2026) : l'accroche du message à l'envoi { source, ageJours,
  // proposition, role }, et la tonalité de la réponse (positive | neutre | negative).
  accroche: jsonb("accroche"),
  reponseTonalite: text("reponse_tonalite"),
  createdAt: timestamp("created_at").defaultNow(),
});

// Business metrics and analytics
export const metrics = pgTable("metrics", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  week: text("week").notNull(),
  contentMetrics: jsonb("content_metrics").notNull(),
  outreachMetrics: jsonb("outreach_metrics").notNull(),
  emailMetrics: jsonb("email_metrics").notNull(),
  goals: jsonb("goals").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});

// Weekly strategy reports
export const strategyReports = pgTable("strategy_reports", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  week: text("week").notNull(),
  focus: text("focus").notNull(),
  reasoning: text("reasoning").notNull(),
  recommendations: text("recommendations").array().notNull(),
  weeklyPlan: jsonb("weekly_plan").notNull(),
  dismissed: boolean("dismissed").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

// Saved articles for Reading Hub
export const savedArticles = pgTable("saved_articles", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  // Multi-marques : seule table qui l'ignorait encore. Nullable — les lignes existantes
  // ont été créées avant la notion de projet, on ne leur en invente pas une.
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  url: text("url").notNull(),
  description: text("description"),
  author: text("author"),
  publishedAt: timestamp("published_at"),
  source: text("source"),
  tags: jsonb("tags").default([]),
  category: text("category"),
  aiAnalysis: jsonb("ai_analysis"),
  notes: text("notes"),
  isRead: boolean("is_read").default(false),
  isFavorite: boolean("is_favorite").default(false),
  readingTime: integer("reading_time"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ════════════════════════════════════════════════════════════════════════════════
// L'ESPACE DE LECTURE — la revue du matin.
// Voir docs/superpowers/specs/2026-09-29-naya-espace-lecture-design.md
// ════════════════════════════════════════════════════════════════════════════════

// Les requêtes de veille, PAR PROJET. Générées par l'IA, éditables par l'utilisateur.
// Régénérées au plus une fois par semaine : des requêtes stables font une veille stable.
export const readingQueries = pgTable("reading_queries", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  query: text("query").notNull(),
  origin: text("origin").notNull().default("ai"),   // ai | manual
  isActive: boolean("is_active").notNull().default(true),
  lastRunAt: timestamp("last_run_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  projIdx: index("reading_query_proj_idx").on(t.userId, t.projectId, t.isActive),
}));

// Une fiche de lecture. Sert AUSSI de mémoire des URLs déjà vues (index unique) :
// les lignes expirées et rejetées RESTENT en base, c'est ce qui rend vraie la règle
// « une URL déjà proposée n'est jamais reproposée ».
export const readingCards = pgTable("reading_cards", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  url: text("url").notNull(),
  urlHash: text("url_hash").notNull(),
  title: text("title").notNull(),
  source: text("source"),
  publishedAt: timestamp("published_at"),
  relevanceScore: doublePrecision("relevance_score"),
  relevanceRationale: text("relevance_rationale"),
  factSummary: text("fact_summary"),
  whyThisBrand: text("why_this_brand"),
  angle: text("angle"),
  question: text("question"),
  userAnswer: text("user_answer"),
  answeredAt: timestamp("answered_at"),
  status: text("status").notNull().default("proposed"), // proposed | answered | kept | expired | rejected
  expiresAt: timestamp("expires_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  seenIdx: uniqueIndex("reading_card_seen_idx").on(t.userId, t.urlHash),
  dayIdx: index("reading_card_day_idx").on(t.userId, t.status, t.createdAt),
}));

export type ReadingQuery = typeof readingQueries.$inferSelect;
export type ReadingCard = typeof readingCards.$inferSelect;

// Social media accounts for posting
export const socialAccounts = pgTable("social_accounts", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  // Périmètre (mode agence) : null = compte de l'utilisatrice ; sinon le projet CLIENT qui
  // l'utilise seul. Pas de FK : nettoyage explicite dans deleteProject.
  projectId: integer("project_id"),
  platform: text("platform").notNull(),
  accountId: text("account_id").notNull(),
  // ID utilisateur sur la plateforme (ex: Facebook user ID). Requis pour honorer
  // le callback de suppression de données Meta (signed_request.user_id → comptes à purger).
  platformUserId: text("platform_user_id"),
  accountName: text("account_name").notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  expiresAt: timestamp("expires_at"),
  permissions: jsonb("permissions").default([]),
  isActive: boolean("is_active").default(true),
  lastSyncAt: timestamp("last_sync_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  index("idx_social_accounts_user_project_platform").on(t.userId, t.projectId, t.platform),
]);

// Media library for content assets
export const mediaLibrary = pgTable("media_library", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  url: text("url").notNull(),
  thumbnailUrl: text("thumbnail_url"),
  width: integer("width"),
  height: integer("height"),
  duration: integer("duration"),
  alt: text("alt"),
  tags: jsonb("tags").default([]),
  folder: text("folder").default("general"),
  // Livrables (6 oct. 2026) : une photo déposée sur une tâche reste reconnaissable par projet.
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  isPublic: boolean("is_public").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// Livrables de tâche — ce que l'utilisatrice produit quand Naya le lui demande.
// Spec : docs/superpowers/specs/2026-10-06-naya-livrables-design.md
// Événements Google Agenda marqués « faits » dans Naya — Naya seulement, l'agenda n'est
// jamais modifié. Les événements sont injectés en lecture seule dans le planning
// (/api/tasks/range) ; cette table est la seule trace de leur état. `eventId` est
// l'identifiant Google de l'OCCURRENCE (singleEvents: true), stable d'un chargement à l'autre.
export const evenementsAgendaFaits = pgTable("evenements_agenda_faits", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  eventId: text("event_id").notNull(),
  date: text("date"), // YYYY-MM-DD de l'occurrence, pour lecture humaine
  faitAt: timestamp("fait_at").defaultNow(),
}, (t) => ({
  unicite: uniqueIndex("evenement_agenda_fait_unique_idx").on(t.userId, t.eventId),
}));

export type EvenementAgendaFait = typeof evenementsAgendaFaits.$inferSelect;

export const livrables = pgTable("livrables", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  // SET NULL : un livrable survit à sa tâche et reste rangé dans le projet.
  taskId: integer("task_id").references(() => tasks.id, { onDelete: "set null" }),
  // Instantané du titre : la tâche peut disparaître, le souvenir doit encore dire d'où il vient.
  taskTitle: text("task_title"),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  kind: text("kind").notNull(), // texte | media | fichier | lien
  content: text("content"),
  url: text("url"), // URL du lien, URL publique du média, ou clé privée du fichier
  mediaId: integer("media_id").references(() => mediaLibrary.id, { onDelete: "set null" }),
  fileName: text("file_name"),
  mimeType: text("mime_type"),
  size: integer("size"),
  memoryEntryIds: jsonb("memory_entry_ids").$type<number[]>().default([]),
  memoirePending: boolean("memoire_pending").default(false),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ─── Milestone Triggers ──────────────────────────────────────────────────────
export const milestoneTriggers = pgTable("milestone_triggers", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  rawCondition: text("raw_condition").notNull(),
  conditionType: text("condition_type").notNull().default("keyword"),
  conditionSummary: text("condition_summary").default(""),
  conditionKeywords: jsonb("condition_keywords").default([]),
  tasksToUnlock: jsonb("tasks_to_unlock").default([]),
  schedulingMode: text("scheduling_mode").notNull().default("flexible"),
  status: text("status").notNull().default("watching"),
  triggeredAt: timestamp("triggered_at"),
  triggeredByTaskId: integer("triggered_by_task_id"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertMilestoneTriggerSchema = createInsertSchema(milestoneTriggers).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type MilestoneTrigger = typeof milestoneTriggers.$inferSelect;
export type InsertMilestoneTrigger = z.infer<typeof insertMilestoneTriggerSchema>;

// ─── Project Milestones (Jalons Conditionnels) ───────────────────────────────

export const projectMilestones = pgTable("project_milestones", {
  id: serial("id").primaryKey(),
  projectId: integer("project_id").notNull().references(() => projects.id),
  userId: varchar("user_id").notNull().references(() => users.id),
  title: text("title").notNull(),
  description: text("description"),
  order: integer("order").default(0),
  status: text("status").notNull().default("locked"),
  // locked | unlocked | active | completed | skipped
  milestoneType: text("milestone_type").default("action"),
  // action | decision | payment | launch | phase_start | phase_end
  activatedAt: timestamp("activated_at"),
  completedAt: timestamp("completed_at"),
  targetDate: text("target_date"),
  // Fil conducteur : objectif que cette étape sert, et la raison d'être de l'étape.
  goalId: integer("goal_id").references(() => projectGoals.id, { onDelete: "set null" }),
  pourquoi: text("pourquoi"),
  // Plan à rebours : phase dont beaucoup dépend et sans marge (spec 2026-12-02).
  critique: boolean("critique").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [index("project_milestones_goal_idx").on(t.goalId)]);

// Plan à rebours validé d'un objectif (spec 2026-12-02, lot b). La frise se recalcule à partir
// de ces champs (méthode, point de départ, ajouts, réglages, échéance, jour de construction).
export const plansObjectif = pgTable("plans_objectif", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  goalId: integer("goal_id").notNull().references(() => projectGoals.id, { onDelete: "cascade" }),
  methodeId: text("methode_id").notNull(),
  methodeVersion: integer("methode_version").notNull(),
  provisoire: boolean("provisoire").notNull().default(false),
  methode: jsonb("methode"),
  pointDeDepart: jsonb("point_de_depart").notNull().default({}),
  ajouts: jsonb("ajouts").notNull().default([]),
  reglages: jsonb("reglages").notNull().default([]),
  echeance: date("echeance").notNull(),
  aujourdhui: date("aujourdhui").notNull(),
  jalons: jsonb("jalons").notNull().default([]),
  placeJusqua: date("place_jusqua"),
  // Phase active au dernier placement, et jour où elle l'est devenue : un changement de phase
  // fait repartir la fenêtre d'aujourd'hui (les clés d'occurrence empêchent tout doublon).
  phasePlacee: integer("phase_placee"),
  phaseDepuis: date("phase_depuis"),
  statut: text("statut").notNull().default("valide"), // valide | remplace
  // Signaux déjà traités (réponse positive, réel…) : une avance annulée ne revient pas.
  evenements: jsonb("evenements").$type<string[]>().notNull().default([]),
  // Échéance proposée quand un retard ne tient plus en 3 semaines (Repousser / Garder).
  echeanceSuggeree: date("echeance_suggeree"),
  // Cerveau, lot 2 (spec 2026-12-08) : couche prospection validée (campagnes, vagues prévues, pistes).
  couche: jsonb("couche"),
  // Tâches de méthode retirées par la personne (clés de nœuds) : jamais recréées (spec 2026-12-27).
  retirees: jsonb("retirees").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [index("plans_objectif_user_goal_idx").on(t.userId, t.goalId)]);

export type PlanObjectif = typeof plansObjectif.$inferSelect;

// Une stratégie (spec 2026-12-27) : ce qu'un projet essaie, une à la fois. Elle relie un objectif et
// son plan, garde la photo du plan à la pose, ce que ça donne, et le verdict à la fin.
// `depart`, `cible`, `arret_seuil` et les relevés sont des chiffres de la mesure choisie.
export const strategies = pgTable("strategies", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  goalId: integer("goal_id").references(() => projectGoals.id, { onDelete: "set null" }),
  planId: integer("plan_id").references(() => plansObjectif.id, { onDelete: "set null" }),
  statut: text("statut").$type<StatutStrategie>().notNull().default("brouillon"),
  but: text("but").notNull().default(""),
  mesure: text("mesure").$type<Mesure>(),
  unite: text("unite").notNull().default(""),
  depart: doublePrecision("depart"),
  cible: doublePrecision("cible"),
  echeance: date("echeance"),
  echeanceInitiale: date("echeance_initiale"),
  facon: jsonb("facon").$type<Facon | null>(),
  heuresSemaine: integer("heures_semaine"),
  arretDate: date("arret_date"),
  arretMesure: text("arret_mesure").$type<Mesure>(),
  arretSeuil: doublePrecision("arret_seuil"),
  arretInitial: date("arret_initial"),
  attente: jsonb("attente").$type<number[]>().notNull().default([]),
  reference: jsonb("reference").$type<ItemPhoto[]>().notNull().default([]),
  rattrapage: jsonb("rattrapage").$type<Rattrapage | null>(),
  releves: jsonb("releves").$type<Releve[]>().notNull().default([]),
  changements: jsonb("changements").$type<Changement[]>().notNull().default([]),
  annulation: jsonb("annulation").$type<Annulation | null>(),
  brouillon: jsonb("brouillon").$type<Brouillon | null>(),
  poseeLe: date("posee_le"),
  conclueLe: date("conclue_le"),
  verdict: text("verdict").$type<Verdict>(),
  lecon: text("lecon"),
  bilan: jsonb("bilan").$type<Bilan | null>(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [
  // Une seule stratégie en cours par projet, un seul brouillon : garanti par la base.
  uniqueIndex("strategies_une_en_cours").on(t.projectId).where(sql`${t.statut} = 'en_cours'`),
  uniqueIndex("strategies_un_brouillon").on(t.projectId).where(sql`${t.statut} = 'brouillon'`),
  index("strategies_user_statut_idx").on(t.userId, t.statut),
]);
export type Strategie = typeof strategies.$inferSelect;
export type InsertStrategie = typeof strategies.$inferInsert;

export const milestoneConditions = pgTable("milestone_conditions", {
  id: serial("id").primaryKey(),
  milestoneId: integer("milestone_id").notNull().references(() => projectMilestones.id),
  conditionType: text("condition_type").notNull(),
  // manual_confirm | task_completed | milestone_completed | duration_elapsed | external_event
  label: text("label").notNull(),
  blockedByMilestoneId: integer("blocked_by_milestone_id").references(() => projectMilestones.id),
  blockedByTaskId: integer("blocked_by_task_id"),
  requiredDays: integer("required_days"),
  externalDescription: text("external_description"),
  isFulfilled: boolean("is_fulfilled").default(false),
  fulfilledAt: timestamp("fulfilled_at"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const insertProjectMilestoneSchema = createInsertSchema(projectMilestones).omit({
  id: true,
  createdAt: true,
});
export type ProjectMilestone = typeof projectMilestones.$inferSelect;
export type InsertProjectMilestone = z.infer<typeof insertProjectMilestoneSchema>;

export const insertMilestoneConditionSchema = createInsertSchema(milestoneConditions).omit({
  id: true,
  createdAt: true,
});
export type MilestoneCondition = typeof milestoneConditions.$inferSelect;
export type InsertMilestoneCondition = z.infer<typeof insertMilestoneConditionSchema>;

// ─── Companion ───────────────────────────────────────────────────────────────

export const taskLists = pgTable("task_lists", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  title: text("title").notNull(),
  linkedTaskId: integer("linked_task_id"),
  linkedDate: text("linked_date"),
  listType: text("list_type").default("checklist"),
  createdByCompanion: boolean("created_by_companion").default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

export const taskListItems = pgTable("task_list_items", {
  id: serial("id").primaryKey(),
  listId: integer("list_id").notNull().references(() => taskLists.id),
  title: text("title").notNull(),
  completed: boolean("completed").default(false),
  order: integer("order").default(0),
});

export const companionConversations = pgTable("companion_conversations", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  role: text("role").notNull(), // "user" | "assistant"
  content: text("content").notNull(),
  actions: jsonb("actions"),
  platform: text("platform").default("web"),
  createdAt: timestamp("created_at").defaultNow(),
});

export const companionPendingMessages = pgTable("companion_pending_messages", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  message: text("message").notNull(),
  triggerType: text("trigger_type").notNull(),
  // "task_deferred_2x" | "task_deferred_3x" | "weekly_insight"
  relatedTaskId: integer("related_task_id").references(() => tasks.id),
  // Écran à ouvrir depuis le message (ex. « /projects/7?onglet=mesure ») ; facultatif.
  lien: text("lien"),
  isRead: boolean("is_read").default(false),
  createdAt: timestamp("created_at").defaultNow(),
});

// ─── Agent omniscient ───────────────────────────────────────────────────────────
// Index de recherche sémantique sur le contenu de l'utilisatrice (réponses de tâches,
// livrables, notes, conversations). Une ligne par source ; `contenu_md5` évite de
// ré-embedder un contenu inchangé.
export const rechercheEmbeddings = pgTable("recherche_embeddings", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  source: text("source").notNull(), // "tache_reponse" | "livrable" | "note" | "conversation"
  sourceId: integer("source_id").notNull(),
  contenuMd5: text("contenu_md5").notNull(),
  embedding: vector("embedding", { dimensions: 1536 }),
  indexeAt: timestamp("indexe_at").defaultNow(),
}, (t) => ({
  sourceIdx: uniqueIndex("recherche_source_idx").on(t.source, t.sourceId),
  embIdx: index("recherche_emb_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  userIdx: index("recherche_user_idx").on(t.userId),
}));

// Journal des actions directes de l'agent : `lignes` garde l'état avant/après de chaque
// ligne touchée, ce qui permet d'annuler (annulee_at posé quand c'est fait).
export const agentActions = pgTable("agent_actions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  outil: text("outil").notNull(),
  resume: text("resume").notNull(),
  lignes: jsonb("lignes").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
  annuleeAt: timestamp("annulee_at"),
});

// Propositions à valider : l'aperçu est montré, rien n'est écrit tant qu'elle n'a pas dit oui.
// `empreinte` = pour chaque ligne concernée, les champs lus à l'aperçu (détecte un changement
// survenu entre-temps).
export const agentPropositions = pgTable("agent_propositions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  outil: text("outil").notNull(),
  arguments: jsonb("arguments"),
  changements: jsonb("changements"),
  empreinte: jsonb("empreinte"),
  statut: text("statut").default("en_attente"), // "en_attente" | "validee" | "annulee" | "expiree"
  resultat: jsonb("resultat"),
  createdAt: timestamp("created_at").defaultNow(),
  expireA: timestamp("expire_a").notNull(),
});
export type RechercheEmbedding = typeof rechercheEmbeddings.$inferSelect;
export type AgentAction = typeof agentActions.$inferSelect;
export type AgentProposition = typeof agentPropositions.$inferSelect;

export type TaskList = typeof taskLists.$inferSelect;
export type TaskListItem = typeof taskListItems.$inferSelect;
export type CompanionConversation = typeof companionConversations.$inferSelect;
export type CompanionPendingMessage = typeof companionPendingMessages.$inferSelect;

// ─── Campaigns ────────────────────────────────────────────────────────────────

export const campaigns = pgTable("campaigns", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  name: text("name").notNull(),
  objective: text("objective").notNull(),
  coreMessage: text("core_message"),
  targetAudience: text("target_audience"),
  duration: text("duration").default("3_months"),
  status: text("status").default("draft"),
  tasksGenerated: boolean("tasks_generated").default(false),
  generatedTasks: jsonb("generated_tasks"),
  insights: jsonb("insights"),
  campaignType: text("campaign_type"),
  phases: jsonb("phases"),
  messagingFramework: jsonb("messaging_framework"),
  channels: jsonb("channels"),
  contentPlan: jsonb("content_plan"),
  kpis: jsonb("kpis"),
  startDate: text("start_date"),
  endDate: text("end_date"),
  audienceSegment: text("audience_segment"),
  linkedProspectionCampaignId: integer("linked_prospection_campaign_id"), // FK → prospection_campaigns.id
  // L'articulation ponctuelle avec la campagne d'une marque liée.
  //
  // Les DEUX colonnes sont nécessaires : sans le booléen, on ne distingue pas
  // « pas encore décidé » de « décidé que non », et Naya reposerait la question
  // sur une campagne que l'utilisatrice a voulue isolée.
  //
  // `campaigns` se référence elle-même : Drizzle exige alors une annotation de
  // retour explicite, sinon TypeScript échoue sur une inférence circulaire.
  articuleAvecCampaignId: integer("articule_avec_campaign_id")
    .references((): AnyPgColumn => campaigns.id, { onDelete: "set null" }),
  articulationIndependante: boolean("articulation_independante").notNull().default(false),
  pauseNote: text("pause_note"),
  reviewContentQuality: integer("review_content_quality"),
  reviewAudienceResponse: integer("review_audience_response"),
  reviewTaskExecution: integer("review_task_execution"),
  /** Lot 2 (spec 2026-12-09) : une lecture de la réception par semaine écrite, la plus récente en dernier. */
  lectures: jsonb("lectures"), // LectureCampagne[] (shared/lecture-campagne.ts)
  reviewedAt: timestamp("reviewed_at"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const insertCampaignSchema = createInsertSchema(campaigns).omit({ id: true, createdAt: true, updatedAt: true });
export type Campaign = typeof campaigns.$inferSelect;
export type InsertCampaign = z.infer<typeof insertCampaignSchema>;

// ─── Relations ───────────────────────────────────────────────────────────────

export const userRelations = relations(users, ({ one, many }) => ({
  brandDna: one(brandDna),
  projects: many(projects),
  preferences: one(userPreferences),
  tasks: many(tasks),
  content: many(content),
  leads: many(leads),
  outreachMessages: many(outreachMessages),
  metrics: many(metrics),
  strategyReports: many(strategyReports),
  savedArticles: many(savedArticles),
  socialAccounts: many(socialAccounts),
  mediaLibrary: many(mediaLibrary),
  captureEntries: many(quickCaptureEntries),
  personaAnalysisResults: many(personaAnalysisResults),
  targetPersonas: many(targetPersonas),
  milestoneTriggers: many(milestoneTriggers),
  campaigns: many(campaigns),
}));

export const projectRelations = relations(projects, ({ one, many }) => ({
  user: one(users, { fields: [projects.userId], references: [users.id] }),
  goals: many(projectGoals),
  strategyProfile: one(projectStrategyProfiles),
  tasks: many(tasks),
  content: many(content),
  leads: many(leads),
  captureEntries: many(quickCaptureEntries),
  targetPersonas: many(targetPersonas),
  clients: many(clients),
  strategyReports: many(strategyReports),
  campaigns: many(campaigns),
}));

export const projectGoalRelations = relations(projectGoals, ({ one }) => ({
  project: one(projects, { fields: [projectGoals.projectId], references: [projects.id] }),
}));

export const projectStrategyProfileRelations = relations(projectStrategyProfiles, ({ one }) => ({
  project: one(projects, { fields: [projectStrategyProfiles.projectId], references: [projects.id] }),
}));

export const userPreferencesRelations = relations(userPreferences, ({ one }) => ({
  user: one(users, { fields: [userPreferences.userId], references: [users.id] }),
  activeProject: one(projects, { fields: [userPreferences.activeProjectId], references: [projects.id] }),
}));

export const quickCaptureRelations = relations(quickCaptureEntries, ({ one }) => ({
  user: one(users, { fields: [quickCaptureEntries.userId], references: [users.id] }),
  project: one(projects, { fields: [quickCaptureEntries.projectId], references: [projects.id] }),
  convertedTask: one(tasks, { fields: [quickCaptureEntries.convertedToTaskId], references: [tasks.id] }),
}));

export const taskScheduleEventRelations = relations(taskScheduleEvents, ({ one }) => ({
  task: one(tasks, { fields: [taskScheduleEvents.taskId], references: [tasks.id] }),
  user: one(users, { fields: [taskScheduleEvents.userId], references: [users.id] }),
  project: one(projects, { fields: [taskScheduleEvents.projectId], references: [projects.id] }),
}));

export const userPersonaRelations = relations(userPersonas, ({ many }) => ({
  strategyMappings: many(personaStrategyMapping),
}));

export const targetPersonaRelations = relations(targetPersonas, ({ one }) => ({
  user: one(users, { fields: [targetPersonas.userId], references: [users.id] }),
  project: one(projects, { fields: [targetPersonas.projectId], references: [projects.id] }),
}));

export const personaAnalysisRelations = relations(personaAnalysisResults, ({ one }) => ({
  user: one(users, { fields: [personaAnalysisResults.userId], references: [users.id] }),
  project: one(projects, { fields: [personaAnalysisResults.projectId], references: [projects.id] }),
}));

export const brandDnaRelations = relations(brandDna, ({ one }) => ({
  user: one(users, { fields: [brandDna.userId], references: [users.id] }),
}));

export const taskRelations = relations(tasks, ({ one, many }) => ({
  user: one(users, { fields: [tasks.userId], references: [users.id] }),
  project: one(projects, { fields: [tasks.projectId], references: [projects.id] }),
  client: one(clients, { fields: [tasks.clientId], references: [clients.id] }),
  content: one(content, { fields: [tasks.contentId], references: [content.id] }),
  lead: one(leads, { fields: [tasks.leadId], references: [leads.id] }),
  campaign: one(campaigns, { fields: [tasks.campaignId], references: [campaigns.id] }),
  scheduleEvents: many(taskScheduleEvents),
}));

export const campaignRelations = relations(campaigns, ({ one, many }) => ({
  user: one(users, { fields: [campaigns.userId], references: [users.id] }),
  project: one(projects, { fields: [campaigns.projectId], references: [projects.id] }),
  tasks: many(tasks),
}));

export const clientRelations = relations(clients, ({ one, many }) => ({
  project: one(projects, { fields: [clients.parentProjectId], references: [projects.id] }),
  tasks: many(tasks),
}));

export const contentRelations = relations(content, ({ one, many }) => ({
  user: one(users, { fields: [content.userId], references: [users.id] }),
  project: one(projects, { fields: [content.projectId], references: [projects.id] }),
  socialAccount: one(socialAccounts, { fields: [content.socialAccountId], references: [socialAccounts.id] }),
  tasks: many(tasks),
}));

export const leadRelations = relations(leads, ({ one, many }) => ({
  user: one(users, { fields: [leads.userId], references: [users.id] }),
  project: one(projects, { fields: [leads.projectId], references: [projects.id] }),
  tasks: many(tasks),
  outreachMessages: many(outreachMessages),
}));

export const outreachMessageRelations = relations(outreachMessages, ({ one }) => ({
  user: one(users, { fields: [outreachMessages.userId], references: [users.id] }),
  project: one(projects, { fields: [outreachMessages.projectId], references: [projects.id] }),
  lead: one(leads, { fields: [outreachMessages.leadId], references: [leads.id] }),
}));

export const metricsRelations = relations(metrics, ({ one }) => ({
  user: one(users, { fields: [metrics.userId], references: [users.id] }),
}));

export const strategyReportRelations = relations(strategyReports, ({ one }) => ({
  user: one(users, { fields: [strategyReports.userId], references: [users.id] }),
  project: one(projects, { fields: [strategyReports.projectId], references: [projects.id] }),
}));

export const savedArticleRelations = relations(savedArticles, ({ one }) => ({
  user: one(users, { fields: [savedArticles.userId], references: [users.id] }),
}));

export const socialAccountRelations = relations(socialAccounts, ({ one, many }) => ({
  user: one(users, { fields: [socialAccounts.userId], references: [users.id] }),
  content: many(content),
}));

export const mediaLibraryRelations = relations(mediaLibrary, ({ one }) => ({
  user: one(users, { fields: [mediaLibrary.userId], references: [users.id] }),
}));

export const milestoneTriggerRelations = relations(milestoneTriggers, ({ one }) => ({
  user: one(users, { fields: [milestoneTriggers.userId], references: [users.id] }),
  project: one(projects, { fields: [milestoneTriggers.projectId], references: [projects.id] }),
}));

// ─── Insert Schemas ───────────────────────────────────────────────────────────

export const insertUserSchema = createInsertSchema(users).omit({
  createdAt: true,
  updatedAt: true,
});

export const insertProjectSchema = createInsertSchema(projects).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  // Réglé par sa propre route, validé par budgetValide (campagne/budget).
  budgetProduction: true,
  // Écrit par la pause et la reprise seulement (services/projets/pause.ts).
  pause: true,
  // Réglés par la route du week-end, qui range et remet (services/weekend/projet.ts).
  seFaitLeWeekend: true,
  weekendMemoire: true,
});

export const insertProjectGoalSchema = createInsertSchema(projectGoals).omit({
  id: true,
  createdAt: true,
});

export const insertProjectStrategyProfileSchema = createInsertSchema(projectStrategyProfiles).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

// apparence : drizzle-zod inférait un JSON libre ; on garde le type précis (la valeur est assainie côté route).
export const insertUserPreferencesSchema = createInsertSchema(userPreferences, {
  apparence: z.custom<Apparence>().optional(),
  profilJournee: z.custom<ProfilJournee>().nullable().optional(),
  accueil: z.custom<import("./accueil").ChoixAccueil>().nullable().optional(),
  constatsMasques: z.custom<Record<string, string>>().nullable().optional(),
}).omit({
  id: true,
  updatedAt: true,
});

export const insertTaskScheduleEventSchema = createInsertSchema(taskScheduleEvents).omit({
  id: true,
  createdAt: true,
});

export const insertQuickCaptureSchema = createInsertSchema(quickCaptureEntries).omit({
  id: true,
  createdAt: true,
});

export const insertUserPersonaSchema = createInsertSchema(userPersonas).omit({
  id: true,
});

export const insertTargetPersonaSchema = createInsertSchema(targetPersonas).omit({
  id: true,
  createdAt: true,
});

export const insertPersonaAnalysisSchema = createInsertSchema(personaAnalysisResults).omit({
  id: true,
  createdAt: true,
});

export const insertBrandDnaSchema = createInsertSchema(brandDna).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
}).extend({
  tone: z.object({
    formal_casual: z.number().min(1).max(5),
    educational_conversational: z.number().min(1).max(5),
    humble_assertive: z.number().min(1).max(5),
    polished_raw: z.number().min(1).max(5),
  }).optional(),
  contentPillars: z.array(z.string()).optional(),
  audience: z.string().optional(),
  painPoints: z.array(z.string()).optional(),
  desires: z.array(z.string()).optional(),
  offer: z.string().optional(),
  cta: z.string().optional(),
  ctaDestination: z.string().optional(),
  businessGoal: z.string().optional(),
});

export const insertTaskSchema = createInsertSchema(tasks).omit({
  id: true,
  createdAt: true,
  completedAt: true,
});

export const insertContentSchema = createInsertSchema(content).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
  supprimeLe: true,
  // Posés par le planificateur des autolistes seulement, jamais par un formulaire.
  autolisteId: true,
  autolistePostId: true,
  autolisteCreneau: true,
  reglesAppliquees: true,
  // Posé par l'envoi à Metricool seulement : jamais par un formulaire, jamais recopié.
  envoiMetricool: true,
}).extend({
  // Les options du réseau (spec Metricool § 8) : lues et nettoyées comme à l'atelier, ou refusées.
  optionsReseau: z.unknown().transform((v, ctx): OptionsReseau | null | undefined => {
    if (v === undefined) return undefined;
    const o = lireOptionsReseau(v);
    if (o === undefined) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "options_reseau" });
      return z.NEVER;
    }
    return o;
  }).optional(),
});

export const insertLeadSchema = createInsertSchema(leads).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertOutreachMessageSchema = createInsertSchema(outreachMessages).omit({
  id: true,
  createdAt: true,
});

export const insertMetricsSchema = createInsertSchema(metrics).omit({
  id: true,
  createdAt: true,
});

export const insertStrategyReportSchema = createInsertSchema(strategyReports).omit({
  id: true,
  createdAt: true,
});

export const insertSavedArticleSchema = createInsertSchema(savedArticles).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const updateSavedArticleSchema = insertSavedArticleSchema.partial().omit({
  userId: true,
});

export const toggleReadSchema = z.object({
  isRead: z.boolean(),
});

export const toggleFavoriteSchema = z.object({
  isFavorite: z.boolean(),
});

export const updateLeadSchema = insertLeadSchema.partial().omit({
  userId: true,
  // Le brief passe par PATCH /api/leads/:id/brief, qui purge et fait réécrire les messages.
  prospectBrief: true,
});

export const insertSocialAccountSchema = createInsertSchema(socialAccounts).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const insertMediaLibrarySchema = createInsertSchema(mediaLibrary).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const updateSocialAccountSchema = insertSocialAccountSchema.partial().omit({
  userId: true,
});

export const insertLivrableSchema = createInsertSchema(livrables).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});

export const updateMediaLibrarySchema = insertMediaLibrarySchema.partial().omit({
  userId: true,
});

// ─── Types ────────────────────────────────────────────────────────────────────

export type UpsertUser = typeof users.$inferInsert;
export type User = typeof users.$inferSelect;

export type Project = typeof projects.$inferSelect;
export type InsertProject = z.infer<typeof insertProjectSchema>;

export type ProjectGoal = typeof projectGoals.$inferSelect;
export type InsertProjectGoal = z.infer<typeof insertProjectGoalSchema>;

export type ProjectStrategyProfile = typeof projectStrategyProfiles.$inferSelect;
export type InsertProjectStrategyProfile = z.infer<typeof insertProjectStrategyProfileSchema>;

export type UserPreferences = typeof userPreferences.$inferSelect;
export type InsertUserPreferences = z.infer<typeof insertUserPreferencesSchema>;

export type TaskScheduleEvent = typeof taskScheduleEvents.$inferSelect;
export type InsertTaskScheduleEvent = z.infer<typeof insertTaskScheduleEventSchema>;

export type QuickCaptureEntry = typeof quickCaptureEntries.$inferSelect;
export type InsertQuickCaptureEntry = z.infer<typeof insertQuickCaptureSchema>;

export type UserPersona = typeof userPersonas.$inferSelect;
export type InsertUserPersona = z.infer<typeof insertUserPersonaSchema>;

export type TargetPersona = typeof targetPersonas.$inferSelect;
export type InsertTargetPersona = z.infer<typeof insertTargetPersonaSchema>;

export type PersonaAnalysisResult = typeof personaAnalysisResults.$inferSelect;
export type InsertPersonaAnalysisResult = z.infer<typeof insertPersonaAnalysisSchema>;

export type Lead = typeof leads.$inferSelect;
export type InsertLead = z.infer<typeof insertLeadSchema>;
export type InsertBrandDna = z.infer<typeof insertBrandDnaSchema>;
export type BrandDna = typeof brandDna.$inferSelect;
export type InsertTask = z.infer<typeof insertTaskSchema>;
export type Task = typeof tasks.$inferSelect;
export type InsertContent = z.infer<typeof insertContentSchema>;
export type Content = typeof content.$inferSelect;
export type InsertOutreachMessage = z.infer<typeof insertOutreachMessageSchema>;
export type OutreachMessage = typeof outreachMessages.$inferSelect;
export type InsertMetrics = z.infer<typeof insertMetricsSchema>;
export type Metrics = typeof metrics.$inferSelect;
export type InsertStrategyReport = z.infer<typeof insertStrategyReportSchema>;
export type StrategyReport = typeof strategyReports.$inferSelect;
export type InsertSavedArticle = z.infer<typeof insertSavedArticleSchema>;
export type SavedArticle = typeof savedArticles.$inferSelect;
export type InsertSocialAccount = z.infer<typeof insertSocialAccountSchema>;
export type SocialAccount = typeof socialAccounts.$inferSelect;
export type InsertMediaLibrary = z.infer<typeof insertMediaLibrarySchema>;
export type MediaLibrary = typeof mediaLibrary.$inferSelect;
export type InsertLivrable = z.infer<typeof insertLivrableSchema>;
export type Livrable = typeof livrables.$inferSelect;

export type SafeSocialAccount = Omit<SocialAccount, 'accessToken' | 'refreshToken'>;
export type SafeMediaLibrary = MediaLibrary;

// ─── Task Workspace Entries ───────────────────────────────────────────────────
export const taskWorkspaceEntries = pgTable("task_workspace_entries", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull().references(() => tasks.id),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  type: text("type").notNull().default("notes"),    // strategy | content | writing | planning | reflection | research
  intent: text("intent"),                            // content_idea | strategy | writing | planning | reflection | research
  title: text("title"),
  source: text("source").notNull().default("task"), // task | capture | brainstorm | ai
  content: text("content").notNull().default(""),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const insertTaskWorkspaceEntrySchema = createInsertSchema(taskWorkspaceEntries).omit({
  id: true,
  createdAt: true,
  updatedAt: true,
});
export type InsertTaskWorkspaceEntry = z.infer<typeof insertTaskWorkspaceEntrySchema>;
export type TaskWorkspaceEntry = typeof taskWorkspaceEntries.$inferSelect;

// ─── Task Feedback ────────────────────────────────────────────────────────────
export const taskFeedback = pgTable("task_feedback", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull(),         // soft ref — task may be deleted
  taskTitle: text("task_title").notNull(),       // captured at feedback time
  taskType: text("task_type"),
  taskCategory: text("task_category"),
  taskSource: text("task_source"),              // generated|manual|capture|replan
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").references(() => projects.id),
  feedbackType: text("feedback_type").notNull().default("deleted"), // deleted|dismissed|deferred|reframed|completed
  reason: text("reason").notNull(),             // not_useful|wrong_timing|already_done|not_aligned|too_vague|wrong_approach|other|task_done
  freeText: text("free_text"),
  // Effectiveness signal fields — captured at the moment of the signal
  completionDelayDays: integer("completion_delay_days"),    // days between scheduledDate and completedAt (0 = on time)
  timesRescheduled: integer("times_rescheduled"),           // learnedAdjustmentCount at signal-capture time
  actualDurationVariance: integer("actual_duration_variance"), // actualDuration - estimatedDuration (negative = faster)
  // Future impact scoring — reserved for user-marked importance and milestone tracking
  impactScore: integer("impact_score"),                     // nullable 1–5; future user-marked impact
  milestoneUnlocked: boolean("milestone_unlocked").default(false), // future: did this task unlock a milestone?
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertTaskFeedbackSchema = createInsertSchema(taskFeedback).omit({ id: true, createdAt: true });
export type InsertTaskFeedback = z.infer<typeof insertTaskFeedbackSchema>;
export type TaskFeedback = typeof taskFeedback.$inferSelect;

// ─── Task Dependencies ────────────────────────────────────────────────────────
export const taskDependencies = pgTable("task_dependencies", {
  id: serial("id").primaryKey(),
  taskId: integer("task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  dependsOnTaskId: integer("depends_on_task_id").notNull().references(() => tasks.id, { onDelete: "cascade" }),
  relationType: text("relation_type").notNull().default("blocked_by"), // blocked_by|follows|subtask_of
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertTaskDependencySchema = createInsertSchema(taskDependencies).omit({ id: true, createdAt: true });
export type InsertTaskDependency = z.infer<typeof insertTaskDependencySchema>;
export type TaskDependency = typeof taskDependencies.$inferSelect;

// ─── Daily Rhythm Feedback ─────────────────────────────────────────────────────
/**
 * Retour quotidien de l'utilisateur sur la densité de sa journée. Alimente l'ajustement
 * automatique de la respiration (cf. server/services/rhythm-buffer.ts). Le contexte du
 * jour est figé au moment du signal : les tâches concernées peuvent disparaître ensuite.
 */
export const dailyRhythmFeedback = pgTable("daily_rhythm_feedback", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  feedbackDate: text("feedback_date").notNull(),   // YYYY-MM-DD
  signal: text("signal").notNull(),                // on_track | felt_overloaded | tasks_wrong
  taskCount: integer("task_count"),
  plannedMinutes: integer("planned_minutes"),
  bufferMin: integer("buffer_min"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => ({
  userDateUnique: unique("daily_rhythm_feedback_user_date_unique").on(table.userId, table.feedbackDate),
}));
export type DailyRhythmFeedback = typeof dailyRhythmFeedback.$inferSelect;

// ─── Business Memory ─────────────────────────────────────────────────────────
export const businessMemory = pgTable("business_memory", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  type: text("type").notNull(),
  content: text("content").notNull(),
  sourceEntryId: integer("source_entry_id").references(() => quickCaptureEntries.id),
  archived: boolean("archived").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export const insertBusinessMemorySchema = createInsertSchema(businessMemory).omit({ id: true, createdAt: true });
export type InsertBusinessMemory = z.infer<typeof insertBusinessMemorySchema>;
export type BusinessMemory = typeof businessMemory.$inferSelect;

// ─── Google Calendar Integration ─────────────────────────────────────────────
export const googleCalendarTokens = pgTable("google_calendar_tokens", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id).unique(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token").notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  calendarId: text("calendar_id").default("primary"),
  syncEnabled: boolean("sync_enabled").default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export type GoogleCalendarToken = typeof googleCalendarTokens.$inferSelect;
export type InsertGoogleCalendarToken = typeof googleCalendarTokens.$inferInsert;

// ─── Abonnement & accès (Stripe) ─────────────────────────────────────────────

// Niveau d'abonnement PROSPECTION (orthogonal à l'accès Naya de base).
// 'base' = recherche + pré-filtrage + import CRM brut ; 'enrichissement' = base + enrichissement
// complet + audit IA + messages personnalisés (option +15€/mois).
export const prospectionPlanEnum = pgEnum("prospection_plan", ["base", "enrichissement"]);

export const subscriptions = pgTable("subscriptions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().unique().references(() => users.id),
  stripeCustomerId: text("stripe_customer_id"),
  stripeSubscriptionId: text("stripe_subscription_id"),
  status: text("status"), // trialing|active|past_due|canceled|incomplete|unpaid
  priceId: text("price_id"),
  currentPeriodEnd: timestamp("current_period_end"),
  trialEndsAt: timestamp("trial_ends_at"),
  cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false),
  // Flag additif, PRÉSERVÉ par upsertSubscription (n'est pas écrit par la sync webhook Stripe).
  prospectionPlan: prospectionPlanEnum("prospection_plan").notNull().default("base"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

export const accessCodes = pgTable("access_codes", {
  id: serial("id").primaryKey(),
  code: text("code").notNull().unique(),
  label: text("label"),
  maxRedemptions: integer("max_redemptions"), // null = illimité
  redemptionCount: integer("redemption_count").notNull().default(0),
  expiresAt: timestamp("expires_at"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
});

export const accessCodeRedemptions = pgTable("access_code_redemptions", {
  id: serial("id").primaryKey(),
  codeId: integer("code_id").notNull().references(() => accessCodes.id),
  userId: varchar("user_id").notNull().references(() => users.id),
  redeemedAt: timestamp("redeemed_at").defaultNow(),
}, (t) => ({
  uniqueCodeUser: unique().on(t.codeId, t.userId),
}));

export const processedStripeEvents = pgTable("processed_stripe_events", {
  eventId: text("event_id").primaryKey(),
  processedAt: timestamp("processed_at").defaultNow(),
});

export type Subscription = typeof subscriptions.$inferSelect;
export type InsertSubscription = typeof subscriptions.$inferInsert;
export type AccessCode = typeof accessCodes.$inferSelect;
export type InsertAccessCode = typeof accessCodes.$inferInsert;

// Tracking INTERNE des coûts de prospection (admin uniquement, jamais exposé à l'utilisateur).
// operation_type ∈ prospection-config.ProspectionOperationType. cost_cents = coût unitaire figé.
export const prospectionUsage = pgTable("prospection_usage", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  operationType: text("operation_type").notNull(),
  costCents: integer("cost_cents").notNull().default(0),
  prospectId: integer("prospect_id").references(() => leads.id),
  campaignId: integer("campaign_id").references(() => prospectionCampaigns.id),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  index("idx_prospection_usage_user_created").on(t.userId, t.createdAt),
  index("idx_prospection_usage_user_op").on(t.userId, t.operationType),
]);
export type ProspectionUsage = typeof prospectionUsage.$inferSelect;
export type InsertProspectionUsage = typeof prospectionUsage.$inferInsert;

// ─── Séquences de prospection (style lemlist) ────────────────────────────────

// Définition d'une séquence : N étapes (canal + délai + template) par campagne.
export const campaignSequenceSteps = pgTable("campaign_sequence_steps", {
  id: serial("id").primaryKey(),
  campaignId: integer("campaign_id").notNull().references(() => prospectionCampaigns.id),
  userId: varchar("user_id").notNull().references(() => users.id),
  stepOrder: integer("step_order").notNull(),       // 1, 2, 3…
  channel: text("channel").notNull().default("email"), // email | linkedin
  // Délai (en jours) APRÈS l'étape précédente (ou après l'enrôlement pour l'étape 1).
  delayDays: integer("delay_days").notNull().default(0),
  subjectTemplate: text("subject_template"),         // email uniquement
  bodyTemplate: text("body_template"),     // supporte les {{variables}}
  // Angle/objectif de l'étape (remplace l'usage de bodyTemplate pour l'IA). Le texte réel
  // est généré sur-mesure par prospect (voir leadStepMessages). bodyTemplate reste nullable
  // pour rétrocompat mais n'est plus alimenté par le générateur.
  intention: text("intention"),
  // Condition d'exécution (gate) évaluée par le moteur : always | if_opened | if_not_opened
  // | if_clicked | if_invite_accepted | if_invite_not_accepted.
  condition: text("condition").notNull().default("always"),
  // Rôle de la touche (invitation | premier_message | email_ouverture | relance | cloture),
  // porté par la structure de séquence. Nul pour les séquences anciennes : le rôle est alors
  // déduit (roleEtapeLinkedin).
  role: text("role"),
  isActive: boolean("is_active").notNull().default(true),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// État d'enrôlement d'un lead dans la séquence de sa campagne (1 ligne / lead).
// Salve : un groupe de nouveaux prospects ouvert par un clic et étalé sur plusieurs jours.
// Les prospects sont reliés par `lead_sequence_state.salve_id` ; ce qui est parti, répondu ou
// bloqué se lit sur leurs états, jamais recopié ici (server/services/prospection-salves.ts).
export const prospectionSalves = pgTable("prospection_salves", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  campaignId: integer("campaign_id").notNull().references(() => prospectionCampaigns.id, { onDelete: "cascade" }),
  parJour: integer("par_jour").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (table) => [index("idx_prospection_salves_campaign").on(table.campaignId)]);

export type ProspectionSalve = typeof prospectionSalves.$inferSelect;

export const leadSequenceState = pgTable("lead_sequence_state", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull().unique().references(() => leads.id),
  campaignId: integer("campaign_id").notNull().references(() => prospectionCampaigns.id),
  userId: varchar("user_id").notNull().references(() => users.id),
  // active | awaiting_linkedin | paused | completed | stopped_replied | bounced | unsubscribed | failed
  // awaiting_linkedin : un brouillon LinkedIn attend que l'utilisatrice l'envoie à la main.
  // unsubscribed : définitif, le prospect ne rentre plus jamais en séquence.
  // excluded_audience : définitif, le lead ne correspond pas au public de la campagne.
  status: text("status").notNull().default("active"),
  currentStep: integer("current_step").notNull().default(0), // dernière étape envoyée (0 = aucune)
  nextRunAt: timestamp("next_run_at"),               // quand envoyer la prochaine étape
  enrolledAt: timestamp("enrolled_at").defaultNow(),
  lastStepSentAt: timestamp("last_step_sent_at"),
  // Point de départ du délai de l'étape courante (null = lastStepSentAt ?? enrolledAt).
  delayAnchorAt: timestamp("delay_anchor_at"),
  repliedAt: timestamp("replied_at"),
  // Échecs LinkedIn CONSÉCUTIFS pour CE lead (pas le compte — le compte est protégé
  // séparément par la garde de risque LinkedIn). Remis à 0 dès qu'un envoi LinkedIn
  // réussit. Sert le recul exponentiel + l'abandon après N échecs
  // (`nextLinkedInFailureState` dans prospection-sender.ts) : sans lui, un lead dont le
  // profil ne se résout jamais serait retenté indéfiniment, toutes les 60 secondes.
  linkedinConsecutiveFailures: integer("linkedin_consecutive_failures").notNull().default(0),
  salveId: integer("salve_id").references(() => prospectionSalves.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});

// ─── Boîte de réponses (chantier 2) ──────────────────────────────────────────────
// Une conversation par (lead, canal) : les réponses des prospects, lues via Unipile.
export const inboxConversations = pgTable("inbox_conversations", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id"),
  leadId: integer("lead_id").notNull().references(() => leads.id),
  channel: text("channel").notNull(),                  // email | linkedin
  unipileAccountId: text("unipile_account_id").notNull(),
  providerChatId: text("provider_chat_id"),            // chat LinkedIn ou fil Gmail
  statut: text("statut").notNull().default("a_traiter"), // a_traiter | traitee
  nonLu: boolean("non_lu").notNull().default(true),
  taskId: integer("task_id"),                          // tâche créée pour traiter la réponse
  // État de la séquence avant la réponse, pour pouvoir la reprendre : { status, currentStep, nextRunAt, delayAnchorAt }.
  etatAvantReponse: jsonb("etat_avant_reponse"),
  lastMessageAt: timestamp("last_message_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  parLeadCanal: uniqueIndex("inbox_conversations_lead_channel_uq").on(t.leadId, t.channel),
}));
/** Contenu de `inboxConversations.etatAvantReponse` (dates ISO). */
export interface EtatAvantReponse {
  status: string; currentStep: number; nextRunAt: string | null; delayAnchorAt: string | null;
  /** Stade du lead avant que la réponse le passe « en discussion » (absent s'il n'a pas bougé). */
  stageAvant?: string;
  /** Instant de la réponse qui a arrêté la séquence (= responseDate posé sur l'outreach). */
  repondueLe?: string;
}
export type InboxConversation = typeof inboxConversations.$inferSelect;
export type InsertInboxConversation = typeof inboxConversations.$inferInsert;

// Messages d'une conversation. providerMessageId unique : l'import est idempotent.
export const inboxMessages = pgTable("inbox_messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => inboxConversations.id),
  providerMessageId: text("provider_message_id").notNull().unique(),
  sens: text("sens").notNull(),                        // entrant | sortant
  nature: text("nature").notNull(),                    // reponse | absence | accuse | nous
  subject: text("subject"),
  body: text("body").notNull(),
  sentAt: timestamp("sent_at").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
});
export type InboxMessage = typeof inboxMessages.$inferSelect;
export type InsertInboxMessage = typeof inboxMessages.$inferInsert;

// Message sur-mesure généré pour un couple (lead, étape). Réutilisé par l'aperçu ET l'envoi.
export const leadStepMessages = pgTable("lead_step_messages", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull().references(() => leads.id),
  stepId: integer("step_id").notNull().references(() => campaignSequenceSteps.id),
  subject: text("subject"),          // email uniquement
  body: text("body").notNull(),
  edited: boolean("edited").notNull().default(false), // true si Jeanne a édité à la main
  // Contrôle qualité : ok | a_revoir. Un message a_revoir non édité n'est jamais envoyé, sauf si
  // ses `defauts` ne sont que des réserves de la relecture (voir resteARevoir, prospection/qualite.ts).
  qualite: text("qualite").notNull().default("ok"),
  defauts: jsonb("defauts"),  // [{ code, raison }]
  generatedAt: timestamp("generated_at").defaultNow(),
}, (t) => ({
  uniqLeadStep: uniqueIndex("lead_step_messages_lead_step_uq").on(t.leadId, t.stepId),
}));

export type CampaignSequenceStep = typeof campaignSequenceSteps.$inferSelect;
export type InsertCampaignSequenceStep = typeof campaignSequenceSteps.$inferInsert;
export type LeadSequenceState = typeof leadSequenceState.$inferSelect;
export type InsertLeadSequenceState = typeof leadSequenceState.$inferInsert;
export type LeadStepMessage = typeof leadStepMessages.$inferSelect;

// Bibliothèque de preuves d'un projet : réalisations réelles où la prospection (et plus tard
// les contenus) puise. Seules les preuves `validated` sont utilisées ; `citable=false` interdit
// d'écrire le nom du client.
export const projectProofs = pgTable("project_proofs", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull().references(() => projects.id),
  clientLabel: text("client_label").notNull(),
  citable: boolean("citable").notNull().default(false),
  whatWasDone: text("what_was_done").notNull(),
  result: text("result"),
  url: text("url"),
  mediaId: integer("media_id"),
  tags: text("tags").array(),
  status: text("status").notNull().default("proposed"), // proposed | validated | archived
  source: text("source").notNull().default("manual"),   // manual | site | post | document
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  byProject: index("project_proofs_project_idx").on(t.projectId),
}));
export type ProjectProof = typeof projectProofs.$inferSelect;
export type InsertProjectProof = typeof projectProofs.$inferInsert;

// Ce que l'utilisatrice fait des messages proposés (validé, modifié, écarté) + défauts
// détectés + réponse obtenue. Matière de l'apprentissage par projet.
export const prospectionMessageFeedback = pgTable("prospection_message_feedback", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id"),
  campaignId: integer("campaign_id"),
  leadId: integer("lead_id"),
  stepId: integer("step_id"),
  role: text("role").notNull(),
  action: text("action").notNull(), // valide_tel_quel | modifie | ecarte | controle
  original: text("original"),
  final: text("final"),
  raison: text("raison"),
  defauts: jsonb("defauts"),
  aRepondu: boolean("a_repondu"),
  // Correction déjà lue par une extraction de règles (qu'une règle en soit sortie ou non).
  extraitLe: timestamp("extrait_le"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  byProject: index("prospection_feedback_project_idx").on(t.userId, t.projectId),
}));
export type ProspectionMessageFeedback = typeof prospectionMessageFeedback.$inferSelect;
export type InsertProspectionMessageFeedback = typeof prospectionMessageFeedback.$inferInsert;

// Règles de rédaction tirées des corrections, proposées puis acceptées par l'utilisatrice.
export const prospectionLearnedRules = pgTable("prospection_learned_rules", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull(),
  texte: text("texte").notNull(),
  statut: text("statut").notNull().default("proposee"), // proposee | acceptee | refusee
  sourceIds: integer("source_ids").array(),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
export type ProspectionLearnedRule = typeof prospectionLearnedRules.$inferSelect;
export type InsertProspectionLearnedRule = typeof prospectionLearnedRules.$inferInsert;
export type InsertLeadStepMessage = typeof leadStepMessages.$inferInsert;

// Réservation d'envoi (garde d'idempotence). Une ligne = « l'étape N de la campagne C
// a été prise en charge pour le prospect L ». La contrainte d'unicité est le verrou :
// le worker ne peut appeler SendGrid/Unipile qu'après avoir inséré sa ligne.
//
// Pourquoi (lead, campagne, RANG) et pas step_id : `replaceSequenceSteps` et
// `saveSequencePlan` suppriment et recréent TOUTES les lignes de campaign_sequence_steps
// à chaque modification de séquence. Une clé sur step_id serait vidée à la première
// retouche, et un re-lancement renverrait tout.
//
// Une ligne restée en `claimed` est la trace d'un envoi dont l'issue est inconnue
// (crash entre l'appel au fournisseur et son enregistrement) : elle n'est jamais rejouée.
export const outreachStepSends = pgTable("outreach_step_sends", {
  id: serial("id").primaryKey(),
  leadId: integer("lead_id").notNull().references(() => leads.id),
  campaignId: integer("campaign_id").notNull().references(() => prospectionCampaigns.id),
  stepOrder: integer("step_order").notNull(),        // rang de l'étape (1 = première)
  userId: varchar("user_id").notNull().references(() => users.id),
  channel: text("channel").notNull(),                // email | linkedin
  status: text("status").notNull().default("claimed"), // claimed | sent | draft
  claimedAt: timestamp("claimed_at").defaultNow(),
  sentAt: timestamp("sent_at"),
}, (t) => ({
  uniqLeadCampaignStep: uniqueIndex("outreach_step_sends_lead_campaign_step_uq")
    .on(t.leadId, t.campaignId, t.stepOrder),
}));

export type OutreachStepSend = typeof outreachStepSends.$inferSelect;
export type InsertOutreachStepSend = typeof outreachStepSends.$inferInsert;

// Journal de TOUTES les tentatives d'envoi LinkedIn (Unipile), réussies OU non.
// Distinct d'`outreach_step_sends` (garde d'idempotence, une ligne par étape, supprimée
// sur échec) et d'`outreach_messages` (une ligne par envoi RÉUSSI, pour l'analytics).
// Celui-ci est la source de vérité de `prospection-linkedin-guard.ts` pour les plafonds
// quotidien/hebdomadaire glissants : LinkedIn voit une REQUÊTE qu'elle réussisse ou
// échoue (résolution de profil, invitation, message) — les plafonds doivent donc compter
// les tentatives, pas seulement les succès (revue post-commit 261835e, défaut Critique 2 :
// un lead dont le profil ne se résout jamais consommait 0 du plafond et était retenté
// sans borne, ~86 000 requêtes/jour pour 20 leads irrésolubles).
export const linkedinSendAttempts = pgTable("linkedin_send_attempts", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  leadId: integer("lead_id").references(() => leads.id),
  // Périmètre du compte LinkedIn utilisé : null = celui de l'utilisatrice, sinon le projet
  // client. Le budget et la montée en charge se comptent par compte, donc par périmètre.
  projectId: integer("project_id"),
  attemptedAt: timestamp("attempted_at").defaultNow().notNull(),
  ok: boolean("ok").notNull(),
  error: text("error"),
}, (t) => [
  index("idx_linkedin_send_attempts_user_time").on(t.userId, t.attemptedAt),
]);

export type LinkedInSendAttempt = typeof linkedinSendAttempts.$inferSelect;
export type InsertLinkedInSendAttempt = typeof linkedinSendAttempts.$inferInsert;

// « Ne plus contacter » : ce qui reste d'un prospect DÉSINSCRIT après sa suppression
// définitive (obligation anti-spam / RGPD : ne jamais recontacter quelqu'un qui l'a demandé,
// même réimporté). Uniquement l'identifiant de contact — ni nom, ni historique.
// UNE LIGNE PAR CLÉ : soit un email, soit un identifiant LinkedIn (public tiré de l'URL, ou
// Unipile) — un conflit sur l'une ne fait jamais perdre les autres.
//   email_normalise : minuscules, sans espaces (`normaliserEmail`).
//   linkedin_id     : identifiant public du profil, ou identifiant Unipile.
// Toute ligne de cette table BLOQUE le contact.
// Lu par `isLeadUnsubscribed` (enrôlement, mode test, envoi Gmail), l'envoi (tous canaux),
// la création et l'import de prospects. Voir services/prospection-suppression.ts.
export const prospectsBloques = pgTable("prospects_bloques", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  emailNormalise: text("email_normalise"),
  linkedinId: text("linkedin_id"),
  raison: text("raison").notNull().default("desinscription"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("prospects_bloques_user_email_uq").on(t.userId, t.emailNormalise),
  uniqueIndex("prospects_bloques_user_linkedin_uq").on(t.userId, t.linkedinId),
]);
export type ProspectBloque = typeof prospectsBloques.$inferSelect;
export type InsertProspectBloque = typeof prospectsBloques.$inferInsert;

// Pierre tombale d'un prospect SUPPRIMÉ qui avait reçu un message (email ou LinkedIn).
// Ne bloque JAMAIS un contact : elle sert seulement à transformer une désinscription qui
// arrive APRÈS la suppression (lien Naya, désinscription en un clic, webhook SendGrid — tous
// portent l'id du prospect supprimé) en vraie ligne de `prospects_bloques`. Expire après
// 90 jours (`expire_a`), purgée paresseusement (voir prospection-suppression.ts).
export const prospectsSupprimes = pgTable("prospects_supprimes", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  leadIdSupprime: integer("lead_id_supprime").notNull(),
  emailNormalise: text("email_normalise"),
  linkedinPublicId: text("linkedin_public_id"),
  linkedinProviderId: text("linkedin_provider_id"),
  expireA: timestamp("expire_a").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("prospects_supprimes_lead_uq").on(t.leadIdSupprime),
  index("prospects_supprimes_expire_idx").on(t.expireA),
]);
export type ProspectSupprime = typeof prospectsSupprimes.$inferSelect;

// Envois RÉELS d'un prospect supprimé, sans rien qui le désigne : seulement l'instant et le
// canal. Le plafond quotidien d'emails et l'espacement entre deux envois les comptent, pour
// qu'une suppression ne rouvre pas de place dans le plafond du jour. Gardés 7 jours.
export const envoisPlafond = pgTable("envois_plafond", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  canal: text("canal").notNull(), // email | linkedin (valeur d'outreach_messages.platform)
  sentAt: timestamp("sent_at").notNull(),
}, (t) => [
  index("envois_plafond_user_canal_sent_idx").on(t.userId, t.canal, t.sentAt),
]);

// ─── Journal des invocations IA (Phase 1 — socle du corpus propriétaire) ────────
// Chaque appel IA (contexte d'entrée → sortie, modèle, tokens, latence, coût) est
// journalisé en best-effort. C'est le minerai du futur jeu d'entraînement (Phase 5)
// et la base de la triangulation par marque (projectId).
export const aiInvocations = pgTable("ai_invocations", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").references(() => users.id, { onDelete: "set null" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }), // quelle marque
  taskKind: text("task_kind"),               // TaskKind (strategic_reasoning, fast_generation, …)
  provider: text("provider").notNull(),      // anthropic | openai | naya-local
  model: text("model").notNull(),
  systemPrompt: text("system_prompt"),       // contexte injecté (or du futur fine-tuning)
  userMessage: text("user_message"),
  output: text("output"),
  inputTokens: integer("input_tokens"),
  outputTokens: integer("output_tokens"),
  latencyMs: integer("latency_ms"),
  costEur: doublePrecision("cost_eur"),
  createdAt: timestamp("created_at").defaultNow(),
});
export const insertAiInvocationSchema = createInsertSchema(aiInvocations).omit({ id: true, createdAt: true });
export type AiInvocation = typeof aiInvocations.$inferSelect;
export type InsertAiInvocation = typeof aiInvocations.$inferInsert;

// ─── Mémoire à trois fils (Phase 2) ─────────────────────────────────────────────
// Une table unique discriminée par `fil` (cap / founder / reception), avec embeddings
// pgvector. La cadence est gérée à la RÉCUPÉRATION (demi-vie de fraîcheur par fil),
// pas par des tables séparées. Voir DECISIONS-MEMOIRE-IA.md + SCHEMA-TRIANGULATION.md.
// ─── Règles de contenu (spec 2026-12-06, « Naya t'écoute ») ─────────────────────
// Une phrase retenue avec l'accord de l'utilisatrice, appliquée en entier à chaque écriture de
// contenu de la marque (projectId) ou de toutes ses marques (projectId null). Les propositions en
// attente vivent dans agent_propositions (outils retenir_regle, reprendre_regles).
export const reglesContenu = pgTable("regles_contenu", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  // Cascade : sans son projet, une règle ne doit pas devenir une règle « toutes marques ».
  projectId: integer("project_id").references(() => projects.id, { onDelete: "cascade" }),
  texte: text("texte").notNull(),
  sens: text("sens").notNull(), // suivre | eviter
  source: text("source").notNull(), // note | refus | conversation | reprise | manuel
  sourceRef: text("source_ref"),
  statut: text("statut").notNull().default("active"), // active | retiree
  // contenu (écriture des posts) | communaute (réponses aux commentaires et messages, chantier 4)
  portee: text("portee").notNull().default("contenu"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  parProjet: index("regles_contenu_projet_idx").on(t.userId, t.projectId, t.statut),
}));
export type RegleContenu = typeof reglesContenu.$inferSelect;

/**
 * Atelier v2 (spec 2026-12-06-atelier-board, « Tes envies ») : une envie reformulée en essai de
 * 3 semaines, 1 contenu par semaine, dans le budget du projet. Rien ne se lance sans accord.
 */
export const essais = pgTable("essais", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  envie: text("envie").notNull(),
  titre: text("titre").notNull(),
  format: text("format").notNull(), // carrousel | reel | image | texte
  reseau: text("reseau").notNull(),
  pilier: text("pilier"),
  consigne: text("consigne").notNull(),
  statut: text("statut").notNull().default("propose"), // propose | en_cours | bilan | garde | arrete | annule
  lundiDebut: date("lundi_debut"),
  semaines: integer("semaines").notNull().default(3),
  reprendDe: integer("reprend_de"),
  bilan: jsonb("bilan"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  parProjet: index("essais_projet_idx").on(t.userId, t.projectId, t.statut),
}));
export type Essai = typeof essais.$inferSelect;
export type InsertEssai = typeof essais.$inferInsert;

export const memoryEntries = pgTable("memory_entries", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }), // null = mémoire transverse (fil founder global)
  fil: text("fil").notNull(),               // "cap" | "founder" | "reception"
  entryType: text("entry_type").notNull(),  // fait | décision | préférence | observation | rejet (refus de post / rejet de campagne) | signal_reception | …
  content: text("content").notNull(),
  embedding: vector("embedding", { dimensions: 1536 }), // text-embedding-3-large réduit à 1536
  salience: doublePrecision("salience").default(0.5),   // importance 0-1 (importance/10 à l'extraction)
  sourceCaptureId: integer("source_capture_id").references(() => quickCaptureEntries.id, { onDelete: "set null" }),
  supersededAt: timestamp("superseded_at"), // bi-temporel : périmé = invalidé, pas supprimé
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  embIdx: index("memory_emb_idx").using("hnsw", t.embedding.op("vector_cosine_ops")),
  filIdx: index("memory_fil_idx").on(t.userId, t.projectId, t.fil),
}));
export type MemoryEntry = typeof memoryEntries.$inferSelect;
export type InsertMemoryEntry = typeof memoryEntries.$inferInsert;

// ─── Routines planifiées (couche de pilotage, dossier Acquisition 360) ──────────
// Une routine = une tâche automatique d'une utilisatrice (ex. sourcer des prospects pour une
// campagne chaque matin). L'ordonnanceur (services/routines/ordonnanceur.ts) prend les routines
// dues, avance `prochainPassage` AVANT d'exécuter (verrou), et consigne chaque passage.
export const routines = pgTable("routines", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id"),
  kind: text("kind").notNull(),                 // sourcing_prospects | …
  cible: jsonb("cible").notNull(),              // ex. { campaignId: 12 }
  cibleCle: text("cible_cle").notNull(),        // forme canonique de `cible` (unicité)
  cadence: text("cadence").notNull().default("quotidienne"), // quotidienne | hebdomadaire
  heureUtc: integer("heure_utc").notNull().default(5),
  actif: boolean("actif").notNull().default(true),
  prochainPassage: timestamp("prochain_passage"),
  dernierPassage: timestamp("dernier_passage"),
  derniereErreur: text("derniere_erreur"),
  // Verrou d'exécution : posé pendant un passage (ordonnanceur ou « Lancer maintenant »),
  // pour qu'un même sourcing ne tourne jamais deux fois en même temps (doublons, double coût).
  enCoursDepuis: timestamp("en_cours_depuis"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  uniqCible: uniqueIndex("routines_user_kind_cible_uq").on(t.userId, t.kind, t.cibleCle),
  dues: index("routines_dues_idx").on(t.actif, t.prochainPassage),
}));
export type Routine = typeof routines.$inferSelect;
export type InsertRoutine = typeof routines.$inferInsert;

export const routineRuns = pgTable("routine_runs", {
  id: serial("id").primaryKey(),
  routineId: integer("routine_id").notNull().references(() => routines.id, { onDelete: "cascade" }),
  userId: varchar("user_id").notNull().references(() => users.id),
  debut: timestamp("debut").notNull().defaultNow(),
  fin: timestamp("fin"),
  statut: text("statut").notNull(),            // ok | rien_a_faire | erreur
  resume: text("resume").notNull(),
  details: jsonb("details"),
}, (t) => ({
  byRoutine: index("routine_runs_routine_idx").on(t.routineId),
}));
export type RoutineRun = typeof routineRuns.$inferSelect;
export type InsertRoutineRun = typeof routineRuns.$inferInsert;

// ─── Veille élargie (dossier Acquisition 360, étape 1) ─────────────────────────
// La liste suivie d'un projet : la marque, ses concurrents, les requêtes « voix du client »,
// les mots-clés dont on suit la position et les questions posées aux IA (GEO). Naya propose,
// l'utilisatrice valide : seuls les éléments `suivi` sont relevés par les routines de veille.
export const veilleItems = pgTable("veille_items", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull(),
  type: text("type").notNull(),                 // marque | concurrent | requete_voc | mot_cle | prompt_geo
  libelle: text("libelle").notNull(),
  valeur: jsonb("valeur"),                      // ex. concurrent : { site, instagram, variantes }
  statut: text("statut").notNull().default("propose"), // propose | suivi | ecarte
  source: text("source").notNull().default("naya"),    // naya | manuel
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  byProject: index("veille_items_project_idx").on(t.userId, t.projectId, t.type),
}));
export type VeilleItem = typeof veilleItems.$inferSelect;
export type InsertVeilleItem = typeof veilleItems.$inferInsert;

// Relevés bruts, comparables d'un passage à l'autre (même `cle`) : contenu d'un site
// concurrent, positions d'un mot-clé, réponse d'une IA à un prompt, page déjà lue.
export const veilleReleves = pgTable("veille_releves", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull(),
  kind: text("kind").notNull(),                 // veille_concurrents | veille_voix_client | veille_serp | veille_geo
  cle: text("cle").notNull(),                   // url:<hash> | site:<itemId> | serp:<itemId> | geo:<moteur>:<itemId> | actu:<hash>
  donnees: jsonb("donnees"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  byCle: index("veille_releves_cle_idx").on(t.userId, t.projectId, t.kind, t.cle),
}));
export type VeilleReleve = typeof veilleReleves.$inferSelect;
export type InsertVeilleReleve = typeof veilleReleves.$inferInsert;

// Ce qui compte : ce qui a changé ou ce qui a été appris. Injecté dans le contexte de Naya.
export const veilleConstats = pgTable("veille_constats", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull(),
  kind: text("kind").notNull(),
  type: text("type").notNull(),                 // objection | vocabulaire | attente | sujet | offre_concurrent | …
  titre: text("titre").notNull(),
  texte: text("texte").notNull(),
  preuve: jsonb("preuve"),                      // { url, extrait, source }
  statut: text("statut").notNull().default("nouveau"), // nouveau | vu | ecarte
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  byProject: index("veille_constats_project_idx").on(t.userId, t.projectId, t.createdAt),
}));
export type VeilleConstat = typeof veilleConstats.$inferSelect;
export type InsertVeilleConstat = typeof veilleConstats.$inferInsert;

// ─── Fondations (dossier Acquisition 360, étape 0) et plan d'acquisition ──────────
// Une ligne par projet : offre d'entrée, motivations d'achat (chacune porte sa ligne de la
// matrice créative), arbre de KPI, plan d'acquisition. Naya propose, l'utilisatrice valide :
// seules les sections `valide` (cf. `statuts`) orientent Naya.
export const fondations = pgTable("fondations", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull(),
  offre: jsonb("offre"),                        // { nom, description, prix?, pourquoi, existe }
  motivations: jsonb("motivations"),            // [{ cle, nom, description, angle, accroches, preuves, objections, formats }]
  kpis: jsonb("kpis"),                          // [{ cle, nom, etage, definition, frequence, cible? }]
  plan: jsonb("plan"),                          // { maturite, resume, briques: [{ cle, statut, raison, action }] }
  kpiReleves: jsonb("kpi_releves").notNull().default({}), // { [cleKpi]: [{ date, valeur }] }
  statuts: jsonb("statuts").notNull().default({}),        // { offre, motivations, kpis, plan } : vide | propose | valide
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  parProjet: uniqueIndex("fondations_user_project_uq").on(t.userId, t.projectId),
}));
export type Fondations = typeof fondations.$inferSelect;
export type InsertFondations = typeof fondations.$inferInsert;

// ─── Mesure (dossier Acquisition 360, étape 7, stade démarrage) ──────────────────
// Le registre mensuel d'un projet : CA, nouveaux clients, dépenses marketing par canal.
// Naya en calcule le MER, le CAC nouveaux clients et le reste ; le bilan mensuel s'y rattache.
export const mesuresMensuelles = pgTable("mesures_mensuelles", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull(),
  mois: text("mois").notNull(),                       // YYYY-MM
  ca: doublePrecision("ca"),
  caNouveaux: doublePrecision("ca_nouveaux"),
  nouveauxClients: integer("nouveaux_clients"),
  commandes: integer("commandes"),
  coutsVariables: doublePrecision("couts_variables"),
  depenses: jsonb("depenses").notNull().default({}),  // { [canal]: montant }
  source: text("source").notNull().default("manuel"), // manuel | import
  bilan: text("bilan"),
  bilanLe: timestamp("bilan_le"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  parMois: uniqueIndex("mesures_mensuelles_user_project_mois_uq").on(t.userId, t.projectId, t.mois),
}));
export type MesureMensuelle = typeof mesuresMensuelles.$inferSelect;
export type InsertMesureMensuelle = typeof mesuresMensuelles.$inferInsert;

// ─── Connexions d'un projet client (mode agence, sous-projet 7a) ─────────────────
// Expéditeur e-mail, signature et compte LinkedIn PROPRES au client. Un projet client
// n'utilise que ceux-ci, jamais ceux de l'utilisatrice (user_preferences).
export const connexionsProjet = pgTable("connexions_projet", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull(),
  senderEmail: text("sender_email"),
  senderName: text("sender_name"),                   // aussi la signature des messages du client
  sendgridApiKey: text("sendgrid_api_key"),          // CHIFFRÉE (encryptToken)
  senderAddress: text("sender_address"),
  senderCity: text("sender_city"),
  senderCountry: text("sender_country"),
  linkedinUnipileAccountId: text("linkedin_unipile_account_id"),
  // Compte Gmail connecté via Unipile (réception des réponses des prospects).
  emailUnipileAccountId: text("email_unipile_account_id"),
  emailAccountConnectedAt: timestamp("email_account_connected_at"), // posé au premier sync, jamais recalculé
  // Comptes Unipile déconnectés et depuis quand : { email?: string; linkedin?: string } (dates ISO).
  comptesDeconnectes: jsonb("comptes_deconnectes"),
  linkedinAccountConnectedAt: timestamp("linkedin_account_connected_at"),
  linkedinRestrictedAt: timestamp("linkedin_restricted_at"),
  linkedinRestrictedReason: text("linkedin_restricted_reason"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  parProjet: uniqueIndex("connexions_projet_user_project_uq").on(t.userId, t.projectId),
}));
export type ConnexionProjet = typeof connexionsProjet.$inferSelect;
export type InsertConnexionProjet = typeof connexionsProjet.$inferInsert;

// ─── Rapports client (mode agence, sous-projet 7b) ───────────────────────────────
// Un rapport par projet client et par mois : Naya le prépare, l'utilisatrice le relit et le
// publie ; le client l'ouvre par un lien privé (jeton), sans compte. Les chiffres (`donnees`)
// sont calculés et figés à la préparation, jamais tirés de l'IA.
export const rapportsClient = pgTable("rapports_client", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull(),
  mois: text("mois").notNull(),                          // YYYY-MM
  statut: text("statut").notNull().default("brouillon"), // brouillon | publie
  donnees: jsonb("donnees").notNull().default({}),
  sections: jsonb("sections").notNull().default({}),     // { synthese, realise, resultats, prochainesEtapes }
  jeton: text("jeton"),
  partageActif: boolean("partage_actif").notNull().default(false),
  publieLe: timestamp("publie_le"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  parMois: uniqueIndex("rapports_client_user_project_mois_uq").on(t.userId, t.projectId, t.mois),
  parJeton: uniqueIndex("rapports_client_jeton_uq").on(t.jeton),
}));
export type RapportClient = typeof rapportsClient.$inferSelect;
export type InsertRapportClient = typeof rapportsClient.$inferInsert;

// ─── Profils de veille (spec 2026-10-14) ────────────────────────────────────────
// Recherche MUTUALISÉE : un profil = un type de marque, suivi pour toutes les marques qui lui
// ressemblent. Aucune donnée privée d'utilisatrice dans profils/comptes/posts/tendances.
export const profilsVeille = pgTable("profils_veille", {
  id: serial("id").primaryKey(),
  nom: text("nom").notNull(),
  description: text("description").notNull().default(""),
  criteres: jsonb("criteres").notNull().default({}),        // { typesBusiness: string[], cibles: string[], motsCles: string[] }
  origine: text("origine").notNull().default("jeanne"),     // jeanne | naya
  statut: text("statut").notNull().default("propose"),      // propose | actif | en_pause | archive
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
});
export type ProfilVeille = typeof profilsVeille.$inferSelect;
export type InsertProfilVeille = typeof profilsVeille.$inferInsert;

export const profilComptes = pgTable("profil_comptes", {
  id: serial("id").primaryKey(),
  profilId: integer("profil_id").notNull().references(() => profilsVeille.id, { onDelete: "cascade" }),
  plateforme: text("plateforme").notNull(),                 // instagram | linkedin | tiktok
  compte: text("compte").notNull(),                         // handle normalisé
  url: text("url").notNull(),
  libelle: text("libelle"),
  statut: text("statut").notNull().default("propose"),      // propose | suivi | ecarte | injoignable
  origine: text("origine").notNull().default("naya"),       // naya | jeanne | suggestion
  suggerePar: varchar("suggere_par").references(() => users.id),
  echecsConsecutifs: integer("echecs_consecutifs").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  unCompteParProfil: uniqueIndex("profil_comptes_unique").on(t.profilId, t.plateforme, t.compte),
}));
export type ProfilCompte = typeof profilComptes.$inferSelect;
export type InsertProfilCompte = typeof profilComptes.$inferInsert;

export const profilRattachements = pgTable("profil_rattachements", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  profilId: integer("profil_id").notNull().references(() => profilsVeille.id),
  confiance: doublePrecision("confiance").notNull().default(0),
  raison: text("raison").notNull().default(""),
  statut: text("statut").notNull().default("propose"),      // propose | confirme | refuse | en_attente (profil proposé à Jeanne)
  exclus: jsonb("exclus").notNull().default([]),             // ids de profils refusés par l'utilisatrice
  dernierTri: text("dernier_tri"),                           // semaine (lundi ISO) du dernier tri, même vide
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  unParProjet: uniqueIndex("profil_rattachements_projet").on(t.projectId),
}));
export type ProfilRattachement = typeof profilRattachements.$inferSelect;
export type InsertProfilRattachement = typeof profilRattachements.$inferInsert;

export const profilPosts = pgTable("profil_posts", {
  id: serial("id").primaryKey(),
  profilId: integer("profil_id").notNull().references(() => profilsVeille.id, { onDelete: "cascade" }),
  compteId: integer("compte_id").notNull().references(() => profilComptes.id, { onDelete: "cascade" }),
  plateforme: text("plateforme").notNull(),
  url: text("url").notNull(),
  cle: text("cle").notNull(),
  publieLe: timestamp("publie_le"),
  typeMedia: text("type_media").notNull(),
  legende: text("legende"),
  metriques: jsonb("metriques").notNull().default({}),
  abonnes: integer("abonnes"),
  engagement: doublePrecision("engagement"),
  fort: boolean("fort"),
  format: jsonb("format"),                                  // { structure, accroche, autreLibelle? }
  releveLe: timestamp("releve_le").defaultNow(),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  unParProfil: uniqueIndex("profil_posts_cle").on(t.profilId, t.cle),
  parCompte: index("profil_posts_compte_idx").on(t.compteId, t.publieLe),
}));
export type ProfilPost = typeof profilPosts.$inferSelect;
export type InsertProfilPost = typeof profilPosts.$inferInsert;

export const profilPassages = pgTable("profil_passages", {
  id: serial("id").primaryKey(),
  profilId: integer("profil_id").notNull().references(() => profilsVeille.id, { onDelete: "cascade" }),
  plateforme: text("plateforme").notNull(),
  jour: text("jour").notNull(),                             // YYYY-MM-DD (UTC)
  statut: text("statut").notNull().default("en_cours"),     // en_cours | ok | erreur | plafond
  comptes: integer("comptes").notNull().default(0),
  postsNouveaux: integer("posts_nouveaux").notNull().default(0),
  postsMisAJour: integer("posts_mis_a_jour").notNull().default(0),
  echecs: integer("echecs").notNull().default(0),
  erreur: text("erreur"),
  coutEur: doublePrecision("cout_eur").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  unParJour: uniqueIndex("profil_passages_jour").on(t.profilId, t.plateforme, t.jour),
}));
export type ProfilPassage = typeof profilPassages.$inferSelect;

export const profilAnalyses = pgTable("profil_analyses", {
  id: serial("id").primaryKey(),
  profilId: integer("profil_id").notNull().references(() => profilsVeille.id, { onDelete: "cascade" }),
  semaine: text("semaine").notNull(),                       // lundi ISO de la semaine préparée
  statut: text("statut").notNull().default("en_cours"),     // en_cours | lot_soumis | termine | rien | erreur | plafond
  batchId: text("batch_id"),
  retenus: jsonb("retenus").notNull().default([]),           // StatFormat[] retenus + en baisse, en attente du lot
  coutEur: doublePrecision("cout_eur").notNull().default(0),
  erreur: text("erreur"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  uneParSemaine: uniqueIndex("profil_analyses_semaine").on(t.profilId, t.semaine),
}));
export type ProfilAnalyse = typeof profilAnalyses.$inferSelect;

export const profilTendances = pgTable("profil_tendances", {
  id: serial("id").primaryKey(),
  profilId: integer("profil_id").notNull().references(() => profilsVeille.id, { onDelete: "cascade" }),
  semaine: text("semaine").notNull(),
  plateforme: text("plateforme").notNull(),
  typeMedia: text("type_media").notNull(),
  structure: text("structure").notNull(),
  cle: text("cle").notNull(),                               // cleFormat(plateforme, typeMedia, structure)
  accrocheDominante: text("accroche_dominante"),
  lift: doublePrecision("lift").notNull(),
  nbForts: integer("nb_forts").notNull(),
  nbComptes: integer("nb_comptes").notNull(),
  exemples: jsonb("exemples").notNull().default([]),         // [url]
  pourquoi: text("pourquoi").notNull().default(""),
  commentAdapter: text("comment_adapter").notNull().default(""),
  statut: text("statut").notNull().default("nouveau"),      // nouveau | confirme | en_baisse
  ecarteParJeanne: boolean("ecarte_par_jeanne").notNull().default(false),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  uneParFormat: uniqueIndex("profil_tendances_format").on(t.profilId, t.semaine, t.cle),
}));
export type ProfilTendance = typeof profilTendances.$inferSelect;
export type InsertProfilTendance = typeof profilTendances.$inferInsert;

export const tendancesProjet = pgTable("tendances_projet", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  tendanceId: integer("tendance_id").notNull().references(() => profilTendances.id, { onDelete: "cascade" }),
  adaptation: text("adaptation").notNull(),
  statut: text("statut").notNull().default("nouveau"),      // nouveau | vu | garde | utilise | ecarte
  contentId: integer("content_id"),
  ecarteLe: timestamp("ecarte_le"),
  expireLe: timestamp("expire_le").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  uneParProjet: uniqueIndex("tendances_projet_unique").on(t.projectId, t.tendanceId),
  parProjet: index("tendances_projet_idx").on(t.userId, t.projectId),
}));
export type TendanceProjet = typeof tendancesProjet.$inferSelect;
export type InsertTendanceProjet = typeof tendancesProjet.$inferInsert;

// Banc d'évaluation du classement : les étiquettes posées à la main par Jeanne.
export const profilEtiquettes = pgTable("profil_etiquettes", {
  id: serial("id").primaryKey(),
  postId: integer("post_id").notNull().references(() => profilPosts.id, { onDelete: "cascade" }),
  structure: text("structure").notNull(),
  accroche: text("accroche").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => ({
  uneParPost: uniqueIndex("profil_etiquettes_post").on(t.postId),
}));
export type ProfilEtiquette = typeof profilEtiquettes.$inferSelect;

/**
 * Journal de la reprise des tâches non faites (spec 2026-10-26-naya-reprise-intelligente-design.md).
 * Une ligne par tâche touchée par un passage : ce que Naya en a fait, pourquoi, et de quoi
 * l'annuler. Nourrit la carte « Ce que j'ai repris » de l'accueil.
 */
export const reprisesTaches = pgTable("reprises_taches", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  lot: text("lot").notNull(),                     // un passage de reprise
  // Une ligne porte sur une tâche OU sur un post (posts dont la date est passée sans partir).
  taskId: integer("task_id").references(() => tasks.id, { onDelete: "cascade" }),
  contentId: integer("content_id").references(() => content.id, { onDelete: "cascade" }),
  action: text("action").notNull(),               // garder | reformuler | decouper | fusionner | abandonner | perimee | replacer | post_reprogramme | post_retire
  raison: text("raison").notNull().default(""),
  avant: jsonb("avant").notNull(),                // { title, description, estimatedDuration, scheduledDate, scheduledTime, scheduledEndTime }
  apres: jsonb("apres").notNull(),                // idem, + creees: number[] (découpage), absorbees: number[] (fusion)
  createdAt: timestamp("created_at").defaultNow().notNull(),
  vueAt: timestamp("vue_at"),
  annuleeAt: timestamp("annulee_at"),
}, (t) => [
  index("reprises_taches_user_lot_idx").on(t.userId, t.lot),
]);
export type RepriseTache = typeof reprisesTaches.$inferSelect;
export type InsertRepriseTache = typeof reprisesTaches.$inferInsert;

// ─── Appels d'offres ────────────────────────────────────────────────────────────
// Marchés publics repérés pour l'utilisatrice (veille quotidienne, import Notion d'octobre 2026).
// Valeurs en clair, validées côté serveur (shared/appels-offres.ts) plutôt qu'en types Postgres :
// une migration = CREATE TABLE seulement. Un futur collecteur fera un upsert sur
// (user_id, source, source_id) — source_id = page Notion, n° d'avis BOAMP ou URL de l'avis.
export const appelsOffres = pgTable("appels_offres", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  objet: text("objet").notNull(),
  acheteur: text("acheteur"),
  reference: text("reference"),
  procedure: text("procedure"),                         // MAPA | Appel d'offres ouvert | Concours | Autre
  dateLimite: timestamp("date_limite"),
  dateReperage: date("date_reperage"),
  departement: text("departement"),
  montantEstimeHt: numeric("montant_estime_ht", { precision: 14, scale: 2 }),
  scoreAdequation: text("score_adequation"),            // fort | moyen | faible
  offresJmd: text("offres_jmd").array().notNull().default(sql`ARRAY[]::text[]`), // IN SITU | IN LINEA | IN SCENA
  statut: text("statut").notNull().default("repere"),   // repere | premier_jet_pret | en_redaction | depose | gagne | perdu | ecarte
  criteresPonderation: text("criteres_ponderation"),
  piecesExigees: text("pieces_exigees"),
  bloquants: text("bloquants"),
  notes: text("notes"),
  lienAvis: text("lien_avis"),
  lienDce: text("lien_dce"),
  premierJet: text("premier_jet"),
  source: text("source").notNull().default("manuel"),  // notion_import | boamp | manuel
  sourceId: text("source_id"),
  // Rectificatifs BOAMP (spec 2026-12-09) : n° des avis déjà rattachés, dossier eForms
  // (contractfolderid) et historique des modifications publiées (ModificationAO[]).
  avisLies: text("avis_lies").array().notNull().default(sql`ARRAY[]::text[]`),
  dossier: text("dossier"),
  modifications: jsonb("modifications").notNull().default(sql`'[]'::jsonb`),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("appels_offres_user_source_uniq").on(t.userId, t.source, t.sourceId),
  index("appels_offres_user_date_limite_idx").on(t.userId, t.dateLimite),
]);
export type AppelOffres = typeof appelsOffres.$inferSelect;
export type InsertAppelOffres = typeof appelsOffres.$inferInsert;

// ─── Fil conducteur, lot 4 (migration 0042) ──────────────────────────────────────

// Les fils Gmail qui attendaient une réponse de l'utilisatrice et sont devenus une tâche
// « Répondre à … ». La ligne est la clé de non-doublon : un `thread_id` déjà présent ne crée
// plus jamais de tâche, même si la tâche a été cochée ou supprimée (d'où `task_id` sans FK).
export const mailsEnAttente = pgTable("mails_en_attente", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  threadId: text("thread_id").notNull(),
  taskId: integer("task_id"),
  expediteur: text("expediteur"),
  sujet: text("sujet"),
  dernierMessageAt: timestamp("dernier_message_at"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [
  uniqueIndex("mails_en_attente_user_thread_uq").on(t.userId, t.threadId),
]);
export type MailEnAttente = typeof mailsEnAttente.$inferSelect;
export type InsertMailEnAttente = typeof mailsEnAttente.$inferInsert;

// Dernier passage de chaque tâche de fond de Naya (veille AO, envoi de prospection, revue du
// matin, indexeur…) : le matin signale celle qui n'a pas tourné ou a échoué.
export const etatTachesFond = pgTable("etat_taches_fond", {
  nom: text("nom").primaryKey(),
  dernierDebut: timestamp("dernier_debut"),
  dernierSucces: timestamp("dernier_succes"),
  derniereErreur: text("derniere_erreur"),
  derniereErreurAt: timestamp("derniere_erreur_at"),
});
export type EtatTacheFond = typeof etatTachesFond.$inferSelect;

// Relevé quotidien des indicateurs du matin, pour montrer la valeur précédente. `valeur` nulle
// avec `indisponible` renseigné : la source manquait ce jour-là (jamais un zéro inventé).
export const indicateursReleves = pgTable("indicateurs_releves", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  cle: text("cle").notNull(),
  valeur: doublePrecision("valeur"),
  texte: text("texte"),
  indisponible: text("indisponible"),
  releveLe: date("releve_le").notNull(),
}, (t) => [
  uniqueIndex("indicateurs_releves_user_cle_jour_uq").on(t.userId, t.cle, t.releveLe),
]);
export type IndicateurReleve = typeof indicateursReleves.$inferSelect;
export type InsertIndicateurReleve = typeof indicateursReleves.$inferInsert;

// ─── Vie perso (spec 2026-11-23) ─────────────────────────────────────────────────────────
// Option par utilisatrice (VIE_PERSO_USERS) : repas, courses, activités perso, placés hors
// heures de travail. Les tâches créées portent `source = 'vie_perso'`.

/** Réglages : créneaux perso, repas, batch, courses, équipement, magasins, cycle (facultatif). */
export const viePersoProfil = pgTable("vie_perso_profil", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  reglages: jsonb("reglages").$type<import("./vie-perso").ProfilViePerso>().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/** Membres du foyer : ce que chacun mange ou pas. */
export const viePersoMembres = pgTable("vie_perso_membres", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  prenom: text("prenom").notNull(),
  estMoi: boolean("est_moi").notNull().default(false),
  regime: text("regime").notNull().default(""),
  exclusions: text("exclusions").notNull().default(""),
  aime: text("aime").notNull().default(""),
  aimePas: text("aime_pas").notNull().default(""),
  /** dejeuner | diner | les_deux */
  repasMaison: text("repas_maison").notNull().default("les_deux"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type ViePersoMembre = typeof viePersoMembres.$inferSelect;

/** Inspirations recettes (lien Pinterest, blog, ou simple titre) et l'avis porté. */
export const viePersoRecettes = pgTable("vie_perso_recettes", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  titre: text("titre").notNull(),
  lien: text("lien"),
  notes: text("notes"),
  /** aime | bof | non */
  avis: text("avis").notNull().default("aime"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});
export type ViePersoRecette = typeof viePersoRecettes.$inferSelect;

/** Plan de repas d'une semaine (lundi), brouillon puis validé. */
export const viePersoPlans = pgTable("vie_perso_plans", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  semaine: date("semaine").notNull(),
  /** brouillon | valide */
  statut: text("statut").notNull().default("brouillon"),
  contenu: jsonb("contenu").$type<import("./vie-perso").PlanRepas>().notNull(),
  coches: jsonb("coches").$type<number[]>().notNull().default([]),
  coutEur: numeric("cout_eur", { precision: 10, scale: 4 }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("vie_perso_plans_user_semaine_uq").on(t.userId, t.semaine),
]);
export type ViePersoPlan = typeof viePersoPlans.$inferSelect;

/** Activités perso : description, découpage (achats, étapes), statut. */
export const viePersoActivites = pgTable("vie_perso_activites", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  titre: text("titre").notNull(),
  description: text("description").notNull().default(""),
  avecQui: text("avec_qui").notNull().default(""),
  /** soir | weekend | indifferent */
  quand: text("quand").notNull().default("indifferent"),
  dateCible: date("date_cible"),
  /** a_planifier | planifiee | faite */
  statut: text("statut").notNull().default("a_planifier"),
  contenu: jsonb("contenu").$type<import("./vie-perso").ContenuActivite>(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});
export type ViePersoActivite = typeof viePersoActivites.$inferSelect;

/** Le week-end décidé le vendredi (spec 2026-12-29) : une ligne par samedi. */
export const weekends = pgTable("weekends", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  samedi: date("samedi").notNull(),
  statut: text("statut").$type<Statut>().notNull().default("ouvert"),
  choix: text("choix").$type<Choix>(),
  jour: date("jour"),
  heure: text("heure"),
  dureeMin: integer("duree_min"),
  detail: jsonb("detail").$type<Detail>().notNull().default({}),
  reponse: text("reponse").$type<Reponse>(),
  raison: text("raison").$type<Raison>(),
  appelsIa: integer("appels_ia").notNull().default(0),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  uniqueIndex("weekends_user_samedi_uq").on(t.userId, t.samedi),
]);


// ─── Séance de redémarrage (25 nov. 2026) ─────────────────────────────────────
// Envois : « j'ai présenté tel projet à telle marque », avec la relance à faire.
export const envois = pgTable("envois", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").references(() => projects.id, { onDelete: "set null" }),
  marque: text("marque").notNull(),
  contact: text("contact"),
  objet: text("objet").notNull(),
  canal: text("canal"),
  envoyeLe: date("envoye_le").notNull(),
  statut: text("statut").notNull().default("envoye"),
  prochaineRelance: date("prochaine_relance"),
  // La date de relance pour laquelle la tâche « Relancer … » a déjà été créée : supprimée à la main,
  // elle ne revient pas. Une nouvelle date de relance en recrée une.
  relanceCreeePour: date("relance_creee_pour"),
  notes: text("notes"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [
  index("idx_envois_user_relance").on(t.userId, t.prochaineRelance),
]);
export type Envoi = typeof envois.$inferSelect;
export type InsertEnvoi = typeof envois.$inferInsert;

// La séance elle-même : bilan silencieux, avancement projet par projet, évaluation finale.
export const seancesRedemarrage = pgTable("seances_redemarrage", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  statut: text("statut").notNull().default("en_cours"), // en_cours | terminee | abandonnee
  absenceDepuis: timestamp("absence_depuis"),
  bilan: jsonb("bilan").notNull(),
  projets: jsonb("projets").notNull(),
  projetCourant: integer("projet_courant"),
  evaluation: jsonb("evaluation"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  termineeAt: timestamp("terminee_at"),
}, (t) => [
  uniqueIndex("seance_redemarrage_en_cours_uq").on(t.userId).where(sql`statut = 'en_cours'`),
]);
export type SeanceRedemarrage = typeof seancesRedemarrage.$inferSelect;

// Connexion Metricool par utilisatrice : jeton chiffré au repos (token-crypto), jamais renvoyé.
export const connexionsMetricool = pgTable("connexions_metricool", {
  userId: varchar("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  jetonChiffre: text("jeton_chiffre").notNull(),
  mcUserId: text("mc_user_id").notNull(),
  blogId: text("blog_id").notNull(), // première marque suivie (compatibilité)
  // Marques Metricool suivies (une utilisatrice en a souvent plusieurs : perso, agence, projets).
  marques: jsonb("marques").$type<{ blogId: string; nom: string; projectId?: number | null }[]>().notNull().default([]),
  etat: text("etat").notNull().default("ok"), // ok | refuse
  verifieLe: timestamp("verifie_le"),
});
export type ConnexionMetricool = typeof connexionsMetricool.$inferSelect;

// ─── Communauté (chantier 4, spec 2026-12-06-communaute) ─────────────────────────
// Chaque commentaire ou message privé reçu, stocké une seule fois (unique par compte + id externe).
export const messagesCommunaute = pgTable("messages_communaute", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id"),
  // Compte social (Instagram) ; ou, négatif, une page LinkedIn lue par Metricool (−blogId). Pas de
  // clé étrangère : le nettoyage est explicite dans storage.deleteSocialAccount*.
  socialAccountId: integer("social_account_id").notNull(),
  type: text("type").notNull(), // commentaire | reponse_commentaire | message_prive
  externalId: text("external_id").notNull(),
  parentExternalId: text("parent_external_id"),
  mediaExternalId: text("media_external_id"),
  contentId: integer("content_id"),
  conversationId: text("conversation_id"),
  auteurId: text("auteur_id").notNull(),
  auteurHandle: text("auteur_handle").notNull(),
  auteurNom: text("auteur_nom"),
  texte: text("texte").notNull(),
  recuLe: timestamp("recu_le").notNull(),
  categorie: text("categorie"), // simple | a_toi | spam | rien
  motif: text("motif"),
  raison: text("raison"),
  prospect: boolean("prospect").notNull().default(false),
  important: boolean("important").notNull().default(false),
  categorieCorrigee: text("categorie_corrigee"),
  // nouveau | a_toi | reponse_en_attente | envoi_en_cours | repondu_naya | repondu_toi | a_verifier
  // | ignore | masque | fenetre_fermee | annule | rien
  statut: text("statut").notNull().default("nouveau"),
  brouillon: text("brouillon"),
  texteEnvoye: text("texte_envoye"),
  reponseExternalId: text("reponse_external_id"),
  envoyerApres: timestamp("envoyer_apres"),
  tacheId: integer("tache_id"),
  leadId: integer("lead_id"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => ({
  unique: uniqueIndex("messages_communaute_compte_externe_idx").on(t.socialAccountId, t.externalId),
  parStatut: index("messages_communaute_statut_idx").on(t.userId, t.statut),
}));
export type MessageCommunaute = typeof messagesCommunaute.$inferSelect;
export type InsertMessageCommunaute = typeof messagesCommunaute.$inferInsert;

// Réglages et curseurs de la communauté, un par compte social.
export const reglagesCommunaute = pgTable("reglages_communaute", {
  // Même convention que messages_communaute (négatif : page LinkedIn via Metricool).
  socialAccountId: integer("social_account_id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id"),
  repondSeule: boolean("repond_seule").notNull().default(true),
  pauseJusqua: timestamp("pause_jusqua"),
  rodageJusqua: timestamp("rodage_jusqua"),
  premierReleveLe: timestamp("premier_releve_le"),
  curseurCommentaires: timestamp("curseur_commentaires"),
  curseurMessages: timestamp("curseur_messages"),
  tacheGroupeeId: integer("tache_groupee_id"),
  tacheGroupeeDate: text("tache_groupee_date"),
  tacheRevueId: integer("tache_revue_id"),
  revueVueLe: timestamp("revue_vue_le"),
  updatedAt: timestamp("updated_at").defaultNow(),
});
export type ReglageCommunaute = typeof reglagesCommunaute.$inferSelect;

// ─── Relais (chantier B, spec 2026-12-08) ──────────────────────────────────────
// Un post de l'Agence que Jeanne relaie : la question posée, sa réponse, le texte écrit, puis
// la publication (repartage LinkedIn) et la tâche des stories.
export const relais = pgTable("relais", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  // Le post de l'entreprise, lu dans Metricool (publié hors de Naya) : son id Metricool, l'URN
  // LinkedIn à repartager, l'adresse Instagram (stories), son texte et son premier visuel.
  sourceCle: text("source_cle").notNull(),
  linkedinUrn: text("linkedin_urn"),
  instagramUrl: text("instagram_url"),
  sourceTexte: text("source_texte").notNull(),
  sourceMedia: text("source_media"),
  publieLe: timestamp("publie_le").notNull(),
  semaine: date("semaine").notNull(),
  score: integer("score").notNull(),
  question: text("question").notNull(),
  reponse: text("reponse"),
  texteLinkedin: text("texte_linkedin"),
  textesStories: jsonb("textes_stories").$type<string[]>(),
  statut: text("statut").notNull().default("propose"), // propose | ecrit | valide | sans_avis | archive
  raison: text("raison"),
  tacheId: integer("tache_id"),
  contentId: integer("content_id"),
  tacheStoriesId: integer("tache_stories_id"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [uniqueIndex("relais_user_source_idx").on(t.userId, t.sourceCle)]);
export type Relais = typeof relais.$inferSelect;

// Chantier C (spec 2026-12-08-engagement-prospection) : une ligne par personne qui a réagi
// (like, commentaire, abonnement) sur un compte du projet personnel ou de l'entreprise liée.
export const engagementPersonnes = pgTable("engagement_personnes", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }), // projet entreprise
  cle: text("cle").notNull(),                 // li:<providerId> | ig:<handle>
  nom: text("nom"),
  titre: text("titre"),
  profilUrl: text("profil_url"),
  linkedinProviderId: text("linkedin_provider_id"),
  instagramHandle: text("instagram_handle"),
  reseau: text("reseau").notNull(),           // linkedin | instagram
  compte: text("compte").notNull(),           // perso | page | instagram
  reaction: text("reaction").notNull(),       // like | commentaire | abonne
  postCle: text("post_cle"),
  postForme: text("post_forme"),
  postIdee: text("post_idee"),
  relationDirecte: boolean("relation_directe").notNull().default(false),
  statut: text("statut").notNull().default("vu"), // ancien | vu | hors_cible | en_attente | retenu | ecarte | expire | introuvable
  raison: text("raison"),
  campagneId: integer("campagne_id"),
  leadId: integer("lead_id"),
  enrichiLe: timestamp("enrichi_le"),
  createdAt: timestamp("created_at").defaultNow(),
  updatedAt: timestamp("updated_at").defaultNow(),
}, (t) => [uniqueIndex("engagement_personne_cle_idx").on(t.userId, t.cle)]);
export type EngagementPersonne = typeof engagementPersonnes.$inferSelect;

export const engagementPosts = pgTable("engagement_posts", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  cle: text("cle").notNull(),
  compte: text("compte").notNull(),           // perso | page
  socialId: text("social_id"),
  texte: text("texte"),
  forme: text("forme"),                       // regard | coulisses | news | lifestyle | autre
  idee: text("idee"),                         // l'idée du post en une phrase
  publieLe: timestamp("publie_le"),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [uniqueIndex("engagement_post_cle_idx").on(t.userId, t.cle)]);

export const engagementAbonnes = pgTable("engagement_abonnes", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  providerId: text("provider_id").notNull(),
  createdAt: timestamp("created_at").defaultNow(),
}, (t) => [uniqueIndex("engagement_abonne_idx").on(t.userId, t.providerId)]);

// Connecteur Naya pour Claude et ChatGPT (spec 2026-12-09-connecteur-naya-design.md).
// Les clients OAuth enregistrés dynamiquement (Claude, ChatGPT, Claude Code, Codex…).
export const connecteurClients = pgTable("connecteur_clients", {
  clientId: text("client_id").primaryKey(),
  nom: text("nom"),
  redirectUris: text("redirect_uris").array().notNull(),
  // Haché SHA-256 du secret, seulement pour les clients qui en demandent un.
  secretHache: text("secret_hache"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Codes d'autorisation, jetons d'accès et de renouvellement : seul le haché est gardé.
export const connecteurJetons = pgTable("connecteur_jetons", {
  id: serial("id").primaryKey(),
  hache: text("hache").notNull(),
  type: text("type").notNull(),               // code | acces | renouvellement
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  clientId: text("client_id").notNull().references(() => connecteurClients.clientId, { onDelete: "cascade" }),
  codeChallenge: text("code_challenge"),
  redirectUri: text("redirect_uri"),
  expireA: timestamp("expire_a").notNull(),
  revoqueLe: timestamp("revoque_le"),
  utiliseLe: timestamp("utilise_le"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("connecteur_jeton_hache_idx").on(t.hache), index("connecteur_jeton_user_idx").on(t.userId, t.clientId)]);

// Le déroulé d'un script rangé depuis une discussion (Claude, ChatGPT…).
export const echangesReel = pgTable("echanges_reel", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  contentId: integer("content_id").references(() => content.id, { onDelete: "set null" }),
  source: text("source").notNull(),           // claude | claude_code | chatgpt | codex | autre
  genre: text("genre"),                       // reel | news
  script: text("script").notNull(),
  demande: text("demande"),
  corrections: jsonb("corrections").$type<string[]>().default([]).notNull(),
  refus: jsonb("refus").$type<string[]>().default([]).notNull(),
  resume: text("resume"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (t) => [index("echanges_reel_user_idx").on(t.userId, t.contentId)]);
export type EchangeReel = typeof echangesReel.$inferSelect;

// L'édito (spec 2026-12-23-edition-du-matin). Une ligne par projet et par matin.
export const editions = pgTable("editions", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  jour: text("jour").notNull(),                              // AAAA-MM-JJ, heure de Paris
  etape: text("etape").notNull().default("collecte"),        // l'étape à faire ; « prete » : plus rien à faire
  essais: integer("essais").notNull().default(0),            // essais ratés de l'étape en cours
  collecte: jsonb("collecte"),                               // pistes, pages lues, magazines muets
  coutEur: doublePrecision("cout_eur").notNull().default(0),
  raison: text("raison"),                                    // pourquoi il manque des sujets
  preteLe: timestamp("prete_le"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("editions_jour_idx").on(t.userId, t.projectId, t.jour)]);
export type Edition = typeof editions.$inferSelect;

// Un sujet proposé, ou repris de l'historique (`edition_id` vide). Sert de mémoire contre les répétitions.
export const sujetsEdition = pgTable("sujets_edition", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  editionId: integer("edition_id").references(() => editions.id, { onDelete: "cascade" }),
  jour: text("jour").notNull(),
  rang: integer("rang").notNull().default(0),
  // en_cours | a_relire | valide | ecarte | a_suivre | importe | remplacant
  etat: text("etat").notNull(),
  marque: text("marque").notNull().default(""),
  campagne: text("campagne").notNull(),
  mecanisme: text("mecanisme").notNull().default(""),
  these: text("these").notNull().default(""),
  hypothese: text("hypothese").notNull().default(""),
  decision: text("decision").notNull().default(""),
  stade: text("stade"),                                      // annonce | accessible | lance | deploye
  dates: text("dates").notNull().default(""),
  dateRelance: text("date_relance"),                         // AAAA-MM-JJ : une anticipation à revoir
  sources: jsonb("sources").$type<{ titre: string; url: string; magazine: string; date: string | null }[]>().notNull().default([]),
  dossier: jsonb("dossier").$type<DossierReel | null>(),
  article: jsonb("article"),
  carrousel: jsonb("carrousel"),
  legende: text("legende"),
  images: jsonb("images"),
  versionPrecedente: jsonb("version_precedente"),
  raisonEcart: text("raison_ecart"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [index("sujets_edition_jour_idx").on(t.userId, t.projectId, t.jour), index("sujets_edition_edition_idx").on(t.editionId)]);
export type SujetEdition = typeof sujetsEdition.$inferSelect;

// Le Reel d'un sujet de L'édito (spec 2027-01-01-edito-reels). À part des posts : il n'entre ni dans l'Atelier,
// ni dans le calendrier, ni dans les comptes. Son dossier de faits est dans `sujets_edition.dossier`.
export const reelsEdito = pgTable("reels_edito", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  sujetId: integer("sujet_id").notNull().references(() => sujetsEdition.id, { onDelete: "cascade" }),
  jour: text("jour").notNull(),                              // le jour de l'édition, AAAA-MM-JJ
  etat: text("etat").$type<EtatReel>().notNull().default("a_ecrire"),
  essais: integer("essais").notNull().default(0),            // essais ratés de l'étape en cours
  raison: text("raison"),                                    // pourquoi il est arrêté, ou ce qui n'a pas pu changer
  texte: jsonb("texte").$type<TexteReel | null>(),
  versionTexte: integer("version_texte").notNull().default(0), // augmente à chaque changement à monter
  /** La version du texte que montre la vidéo en place. */
  versionVideo: integer("version_video"),
  legende: text("legende").notNull().default(""),            // telle qu'elle sera publiée
  comptes: jsonb("comptes").$type<CompteReel[]>().notNull().default([]),
  demandes: jsonb("demandes").$type<DemandeReel[]>().notNull().default([]),
  reserveJusqua: timestamp("reserve_jusqua"),                // Claude le monte jusque-là
  mediaId: integer("media_id").references(() => mediaLibrary.id), // la vidéo : ne se supprime pas tant qu'un Reel l'utilise
  dureeS: doublePrecision("duree_s"),
  images: jsonb("images").$type<ImageRendue[]>().notNull().default([]),
  videoLe: timestamp("video_le"),                            // arrivée de la dernière vidéo
  prevuLe: timestamp("prevu_le"),
  envoiMetricool: jsonb("envoi_metricool").$type<EnvoiMetricool | null>(),
  metricoolRef: text("metricool_ref"),
  providerContainerId: text("provider_container_id"),
  postStatus: text("post_status").notNull().default("pending"),
  lastError: text("last_error"),
  reluLe: timestamp("relu_le"),                              // dernière relecture de Metricool après l'heure prévue
  publieLe: timestamp("publie_le"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("reels_edito_sujet_idx").on(t.sujetId), index("reels_edito_user_idx").on(t.userId, t.etat), index("reels_edito_media_idx").on(t.mediaId)]);
export type ReelEdito = typeof reelsEdito.$inferSelect;

export const editionsReglages = pgTable("editions_reglages", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  projectId: integer("project_id").notNull().references(() => projects.id, { onDelete: "cascade" }),
  ligneEditoriale: text("ligne_editoriale").notNull().default(""),
  corrections: jsonb("corrections").$type<string[]>().notNull().default([]),
  sources: jsonb("sources").$type<{ nom: string; url: string; type: "flux" | "une" | "instagram" | "recherche"; langue: string; actif: boolean }[]>().notNull().default([]),
  gabarit: jsonb("gabarit"),
  jours: jsonb("jours").$type<number[]>().notNull().default([1, 2, 3, 4, 5]), // 1 = lundi
  plafondEur: doublePrecision("plafond_eur").notNull().default(5),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("editions_reglages_projet_idx").on(t.userId, t.projectId)]);
export type EditionReglages = typeof editionsReglages.$inferSelect;

// ── Suivi des salons (spec 2026-12-28) ──
// Un salon ou un voyage annoncé dans la prospection. Une seule fiche, reliée aux campagnes qui en parlent.
export const salons = pgTable("salons", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  nom: text("nom").notNull(),
  genre: text("genre").$type<GenreSalon>().notNull().default("salon"),
  lieu: text("lieu"),
  debut: text("debut").notNull(),                            // AAAA-MM-JJ : les dates du salon
  fin: text("fin").notNull(),
  jours: jsonb("jours").$type<string[]>().notNull().default([]), // les jours où elle y va ; vide : à demander
  statut: text("statut").$type<StatutSalon>().notNull().default("propose"),
  // Les campagnes de prospection qui l'annoncent, avec la phrase lue.
  campagnes: jsonb("campagnes").$type<{ id: number; extrait: string }[]>().notNull().default([]),
  suite: jsonb("suite").$type<Suite | null>(),               // null : pas encore préparée
  signal: jsonb("signal").$type<SignalSalon | null>(),
  changement: jsonb("changement").$type<ChangementSalon | null>(),
  notes: text("notes").notNull().default(""),                // ce qu'elle retient du salon : la matière des posts d'après
  photos: jsonb("photos").$type<number[]>().notNull().default([]), // media_library
  valideLe: timestamp("valide_le"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [index("salons_user_idx").on(t.userId, t.statut)]);
export type Salon = typeof salons.$inferSelect;

// Une marque vue sur place. Le prospect peut être supprimé : la rencontre et sa note restent.
export const salonRencontres = pgTable("salon_rencontres", {
  id: serial("id").primaryKey(),
  userId: varchar("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  salonId: integer("salon_id").notNull().references(() => salons.id, { onDelete: "cascade" }),
  leadId: integer("lead_id").references(() => leads.id, { onDelete: "set null" }),
  nom: text("nom").notNull(),
  vue: boolean("vue").notNull().default(true),
  notes: text("notes").notNull().default(""),
  photos: jsonb("photos").$type<number[]>().notNull().default([]),
  canal: text("canal").$type<CanalSuite | null>(),
  message: jsonb("message").$type<MessageSuite | null>(),    // à relire, jamais envoyé par Naya
  envoyeLe: timestamp("envoye_le"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (t) => [uniqueIndex("salon_rencontres_lead_idx").on(t.salonId, t.leadId)]);
export type SalonRencontre = typeof salonRencontres.$inferSelect;
