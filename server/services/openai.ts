import { chargerManques } from "./equipe/brief";
import { construirePromptEquipe, SYSTEME_EQUIPE } from "./equipe/prompt";
import { filActifPour } from "./fil/interrupteur";
import { pilotageOuvertA } from "./usage";
import { tendancesPourLeContenu } from "./profils-veille/tri";
import { classerSansIA } from "./capture/lire-capture";
import { isolerJson as stripMarkdownJSON, objetsDe } from "./ai/json-modele";
import { callClaude, callClaudeDetailed, callClaudeWithContext, assertNotTruncated, CLAUDE_MODELS } from "./claude";
import { storage } from "../storage";
import { NAYA_SYSTEM_VOICE } from "../naya-voice";
import { validateGeneratedIntent } from "./reception/validate-generated-intent";
import type { Intent } from "./reception/score";
import { formaterArticulation, type Articulation } from "./brand-links/links";
import { marquerTachesDesJalonsVerrouilles } from "./jalons-verrouilles";
import { estPourJalonVerrouille } from "./marques-jalons";
import { formaterPreferences, type Preference } from "./campaign-reject/preferences";
import { sectionReglesPour } from "./regles/contexte";
import { TITRE_SAVOIR } from "./memory/savoir-campagne";
import { imposerLangueDuCompte, langueDuCompte } from "./garde-langue";
import { consignesGenerateur, exemplesTitres } from "./consignes-generateur";
import { languageDirective, type Language } from "@shared/language";
import { normaliserPiece, type PiecePlan } from "./campagne/budget/pieces";
import { languesPermises, sectionProspection, sectionThemeLie, type CampagneProspectionContenu } from "./cerveau/prospection-contenu";

export async function getMemoryContext(userId: string): Promise<string> {
  try {
    const memories = await storage.getBusinessMemories(userId, { archived: false, limit: 10 });
    if (memories.length === 0) return '';
    const lines = memories.map(m => `- [${m.type.toUpperCase()}] ${m.content}`);
    return `\nBUSINESS MEMORY (chronological decisions, lessons, pivots, milestones, and observations — use as context):\n${lines.join('\n')}\n`;
  } catch {
    return '';
  }
}

export interface ProjectContext {
  projectId?: number;
  projectType?: string;
  projectName?: string;
  monetizationIntent?: string;
  activeGoalTitle?: string;
  activeGoalSuccessMode?: string;
  currentStage?: string;
}

export interface PersonaContext {
  userPersonaName?: string;
  userPersonaOutputStyle?: string;
  targetPersonaName?: string;
  targetPersonaDecisionTriggers?: string[];
  targetPersonaPersuasionDrivers?: string[];
  targetPersonaPreferredChannels?: string[];
}

export interface BrandDnaInput {
  businessType?: string;
  businessModel?: string;
  revenueUrgency?: string;
  targetAudience?: string;
  corePainPoint?: string;
  audienceAspiration?: string;
  authorityLevel?: string;
  communicationStyle?: string;
  uniquePositioning?: string;
  platformPriority?: string;
  currentPresence?: string;
  primaryGoal?: string;
  contentBandwidth?: string;
  successDefinition?: string;
  currentChallenges?: string;
  pastSuccess?: string;
  inspiration?: string;
  businessName?: string;
  website?: string;
  linkedinProfile?: string;
  instagramHandle?: string;
  offers?: string;
  contentPillarsDetailed?: any[];
  brandVoiceKeywords?: string[];
  brandVoiceAntiKeywords?: string[];
  priceRange?: string;
  clientJourney?: string;
  revenueTarget?: string;
  activeBusinessPriority?: string;
  competitorLandscape?: string;
  editorialTerritory?: string;
  geographicFocus?: string;
  currentBusinessStage?: string;
  teamStructure?: string;
  operationalConstraints?: string;

  tone?: any;
  contentPillars?: string[];
  audience?: string;
  painPoints?: string[];
  desires?: string[];
  offer?: string;
  businessGoal?: string;
}

export interface ContentGenerationRequest {
  userId: string;
  platform: string;
  goal: string;
  pillar?: string;
  topic?: string;
  brandDna: BrandDnaInput;
  projectContext?: ProjectContext;
  personaContext?: PersonaContext;
}

export interface DailyTasksRequest {
  userId: string;
  brandDna: BrandDnaInput;
  recentContent: any[];
  recentOutreach: any[];
  weeklyGoals: any;
  completedTasksToday: any[];
  projectContext?: ProjectContext;
  personaContext?: PersonaContext;
  recentWorkspaceNotes?: string;
  rejectedTasksContext?: string;
  operatingProfileSummary?: string;
  positiveEffectivenessContext?: string;
  workDayStart?: string;
  workDayEnd?: string;
  breaks?: Array<{ start: string; end: string; label?: string }>;
  maxTasks?: number;
  energyLevel?: string;
  emotionalContext?: string;
  activeGoals?: Array<{
    id: number;
    title: string;
    successMode: string;
    goalType: string;
    dueDate?: Date | null;
    /** Fil conducteur : étapes en cours de l'objectif (jamais locked), indexées par etapeIndex. */
    etapes?: Array<{ titre: string; pourquoi: string | null }>;
  }>;
  operatingMode?: string; // create | build | grow | explore | maintain
  /** Fil conducteur (FIL_CONDUCTEUR_USERS) : demande etapeIndex et pourquoi par tâche. Absent : prompt inchangé. */
  filConducteur?: boolean;
  /** La place du jour réservée à un objectif : une seule tâche, pour le seul objectif donné. */
  placeObjectif?: boolean;
  /** Le jour généré (YYYY-MM-DD) : les tâches sont pour CE jour, pas pour la semaine. */
  date: string;
  /** Plan demandé depuis l'écran (et non préparé la nuit) : la réponse doit venir vite. */
  enDirect?: boolean;
  /** Titres déjà planifiés dans la semaine de `date` : à ne pas répéter. */
  dejaPlanifieesSemaine: string[];
}

export interface StrategyAnalysisRequest {
  userId: string;
  brandDna: BrandDnaInput;
  weeklyMetrics: any;
  contentPerformance: any[];
  outreachPerformance: any[];
  currentGoals: any;
  weekContext?: string;
  projectContext?: ProjectContext;
  personaContext?: PersonaContext;
}

export interface OutreachMessageRequest {
  userId: string;
  leadInfo: {
    name: string;
    platform: string;
    company?: string;
    notes?: string;
  };
  messageType: "initial" | "follow_up";
  goal: string;
  brandDna: BrandDnaInput;
  projectContext?: ProjectContext;
  personaContext?: PersonaContext;
}

function buildProjectPersonaBlock(projectContext?: ProjectContext, personaContext?: PersonaContext): string {
  const parts: string[] = [];
  
  if (projectContext && (projectContext.projectType || projectContext.monetizationIntent)) {
    parts.push(`\nPROJECT CONTEXT:`);
    if (projectContext.projectName) parts.push(`- Project: ${projectContext.projectName}`);
    if (projectContext.projectType) parts.push(`- Type: ${projectContext.projectType}`);
    if (projectContext.monetizationIntent) {
      const intentMap: Record<string, string> = {
        'revenue-now': 'Revenue-generating (urgent commercial focus)',
        'authority-building': 'Authority building (credibility first, revenue later)',
        'exploratory': 'Exploratory (experimenting, no commercial pressure)',
        'none': 'Non-commercial (passion/impact driven)',
      };
      parts.push(`- Revenue Intent: ${intentMap[projectContext.monetizationIntent] || projectContext.monetizationIntent}`);
    }
    if (projectContext.activeGoalTitle) parts.push(`- Active Goal: ${projectContext.activeGoalTitle}`);
    if (projectContext.activeGoalSuccessMode) {
      const modeMap: Record<string, string> = {
        'revenue': 'Revenue generation — prioritize conversion, sales, and commercial outcomes',
        'visibility': 'Visibility — prioritize reach, awareness, and discoverability',
        'consistency': 'Consistency — prioritize showing up regularly and building habits',
        'exploration': 'Exploration — prioritize curiosity and experimentation without pressure',
        'learning': 'Learning — prioritize skill development and knowledge acquisition',
        'wellbeing': 'Wellbeing — prioritize sustainable pace and personal flourishing',
      };
      parts.push(`- Goal Mode: ${modeMap[projectContext.activeGoalSuccessMode] || projectContext.activeGoalSuccessMode}`);
    }
    if (projectContext.currentStage) parts.push(`- Stage: ${projectContext.currentStage}`);
  }

  if (personaContext && (personaContext.userPersonaName || personaContext.targetPersonaName)) {
    parts.push(`\nPERSONA CONTEXT:`);
    if (personaContext.userPersonaName) {
      parts.push(`- User Archetype: ${personaContext.userPersonaName}`);
      if (personaContext.userPersonaOutputStyle) parts.push(`  Output Style: ${personaContext.userPersonaOutputStyle}`);
    }
    if (personaContext.targetPersonaName) {
      parts.push(`- Target Persona: ${personaContext.targetPersonaName}`);
      if (personaContext.targetPersonaDecisionTriggers?.length) {
        parts.push(`  Decision Triggers: ${personaContext.targetPersonaDecisionTriggers.join(', ')}`);
      }
      if (personaContext.targetPersonaPersuasionDrivers?.length) {
        parts.push(`  Persuasion Drivers: ${personaContext.targetPersonaPersuasionDrivers.join(', ')}`);
      }
      if (personaContext.targetPersonaPreferredChannels?.length) {
        parts.push(`  Preferred Channels: ${personaContext.targetPersonaPreferredChannels.join(', ')}`);
      }
    }
  }

  return parts.join('\n');
}

function getOutputStyleInstruction(personaContext?: PersonaContext, projectContext?: ProjectContext): string {
  const persona = personaContext?.userPersonaName;
  const successMode = projectContext?.activeGoalSuccessMode;

  let style = '';

  if (persona === 'Strategist') {
    style = 'Frame with strategic frameworks, big-picture thinking, and positioning language. Use structured sections.';
  } else if (persona === 'Builder') {
    style = 'Be concise and action-oriented. Use checklists, numbered steps, and concrete immediate actions.';
  } else if (persona === 'Creative Marketer') {
    style = 'Lead with story, emotion, and connection. Use vivid examples and audience-centric language.';
  } else if (persona === 'Analytical Thinker') {
    style = 'Lead with data, metrics, and structured analysis. Use frameworks and measurable outcomes.';
  }

  const commercialCTA = ['exploration', 'wellbeing', 'learning'].includes(successMode || '');
  if (commercialCTA) {
    style += ' IMPORTANT: Do NOT include hard sales CTAs, conversion pressure, or commercial urgency language. This is an exploration/wellbeing-mode goal.';
  } else if (successMode === 'revenue') {
    style += ' Include clear, action-oriented CTAs that drive commercial outcomes — consultations, purchases, or direct inquiry.';
  }

  return style;
}

// Generate content based on brand DNA, project, and persona context
// Now uses callClaudeWithContext() for automatic full context injection
export async function generateContent(request: ContentGenerationRequest): Promise<{
  title: string;
  body: string;
  cta: string;
  strategicNote: string;
  intent: Intent | null;
}> {
  try {
    // Extract projectId from request (it should be added to the request interface if needed)
    const projectId = (request as any).projectId || request.projectContext?.projectId || null;

    const outputStyle = getOutputStyleInstruction(request.personaContext, request.projectContext);

    const prompt = `Generate ${request.platform} content for this specific business.

Content Requirements:
- Platform: ${request.platform}
- Goal: ${request.goal}
- Pillar: ${request.pillar || "Most relevant pillar from the business context"}
- Topic: ${request.topic || "Choose based on brand positioning, offers, and current priorities"}

${outputStyle ? `Output Style Guidance: ${outputStyle}` : ''}

${request.personaContext?.targetPersonaDecisionTriggers?.length
  ? `Address these target persona decision triggers: ${request.personaContext.targetPersonaDecisionTriggers.join(', ')}`
  : ''}

IMPORTANT: Reference specific offers, positioning, voice keywords, and audience pain points from the business context above. Every piece of content should be so specific it could only work for THIS business.

Also deduce this content's INTENT — what the reception (saves, shares, comments) will later be judged against. Choose exactly one of:
- "awareness": the goal is to be seen/discovered, no expectation of immediate action.
- "consideration": the goal is to build trust and get saved/shared/discussed before a decision.
- "conversion": the goal is to drive a concrete action (buy, book, sign up, reply).
If you are genuinely unsure, return null — never guess and never default to "awareness".

Respond with JSON only:
{
  "title": "Brief title/hook",
  "body": "Full content text with appropriate platform formatting",
  "cta": "Call-to-action appropriate for the goal mode",
  "strategicNote": "Internal note for the user (not part of the post, not in the brand voice): why this content works for their specific business, project, and goal",
  "intent": "awareness" | "consideration" | "conversion" | null
}`;

    // Use callClaudeWithContext for automatic Brand DNA + project + persona injection
    const raw = await callClaudeWithContext({
      userId: request.userId,
      projectId,
      destinataire: "audience", // une publication de la marque, lue par son audience
      userMessage: prompt,
      model: CLAUDE_MODELS.fast,
      max_tokens: 2000,
      additionalSystemContext: [
        `You are an expert content strategist who creates engaging, on-brand content that drives results for entrepreneurs. You adapt your output based on project type, monetization intent, and active goal mode. Always respond with valid JSON only.`,
        await tendancesPourLeContenu(request.userId, projectId, [request.platform]),
      ].filter(Boolean).join("\n\n"),
    });

    const parsed = JSON.parse(stripMarkdownJSON(raw));
    // Jamais une intention devinée : une réponse hors des trois valeurs exactes devient
    // `null` (voir validate-generated-intent.ts), pas une correction ou un défaut.
    return { ...parsed, intent: validateGeneratedIntent(parsed?.intent) };
  } catch (error) {
    throw new Error("Failed to generate content: " + (error as Error).message);
  }
}

// Generate daily tasks with full project, persona, and behavioral intelligence
/** Étapes en cours d'un objectif, pour le prompt du fil conducteur (jamais une étape locked). */
function etapesDuPrompt(etapes?: Array<{ titre: string; pourquoi: string | null }>): string {
  if (!etapes || etapes.length === 0) return '\n    current step(s): none — no step to attach (omit etapeIndex)';
  return '\n    current step(s):' + etapes.map((e, j) =>
    `\n    [${j}] "${e.titre}"${e.pourquoi ? ` — why: ${e.pourquoi}` : ''}`).join('');
}

/**
 * Prompt de génération d'UNE journée (pur). La journée est générée pour SON jour
 * (`request.date`) : plus de « semaine à venir » répartie du lundi au vendredi, posée ensuite
 * sur un seul jour (défaut corrigé le 12 nov. 2026, pour toutes les utilisatrices). Les titres
 * déjà prévus dans la semaine sont listés pour ne pas être répétés.
 */
export function construirePromptJournee(request: DailyTasksRequest, langue: Language = 'fr'): string {
  const workspaceSection = request.recentWorkspaceNotes
    ? `\nRECENT THINKING NOTES (use for continuity):\n${request.recentWorkspaceNotes}\n`
    : '';
  const rejectedSection = request.rejectedTasksContext
    ? `\nREJECTED/REMOVED TASKS — Do NOT regenerate similar patterns:\n${request.rejectedTasksContext}\n`
    : '';
  const positiveSection = request.positiveEffectivenessContext
    ? `\nPOSITIVE COMPLETION PATTERNS — Bias toward these when relevant:\n${request.positiveEffectivenessContext}\n`
    : '';

  // Le jour visé, en clair (« Thursday 2026-11-12 ») : la date seule laisse le modèle deviner.
  const jour = request.date
    ? `${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][new Date(`${request.date}T12:00:00Z`).getUTCDay()]} ${request.date}`
    : 'today';
  const dejaPrevues = Array.from(new Set((request.dejaPlanifieesSemaine ?? []).map((t) => t.trim()).filter(Boolean)));
  const dejaPrevuesSection = dejaPrevues.length > 0
    ? `\n═══ ALREADY PLANNED THIS WEEK — déjà prévues cette semaine, ne pas répéter ═══\nDo not generate these again, nor a reworded version of them:\n${dejaPrevues.map((t) => `- ${t}`).join('\n')}\n`
    : '';

  const workDayStart = request.workDayStart || '09:00';
  const workDayEnd = request.workDayEnd || '18:00';
  const maxTasks = request.maxTasks || 5;

  const energyBlock = (() => {
    const el = request.energyLevel;
    if (!el || el === 'high') return '';
    const emotionalNote = request.emotionalContext
      ? `- Emotional context: "${request.emotionalContext}"`
      : '';
    const isGriefOrRecovery = request.emotionalContext &&
      /grief|recovery|loss|mourning|burnout/i.test(request.emotionalContext);
    const griefBlock = isGriefOrRecovery
      ? `\nGRIEF/RECOVERY MODE ACTIVE:
- Use reduced urgency in ALL task descriptions. Remove words like "urgent", "critical", "must".
- Suggest only 1-2 anchor tasks that feel safe and grounding.
- Frame tasks as invitations, not obligations: "When you're ready…", "If it feels right…"
- Include at least one reflection or self-care task.`
      : '';
    const rules: Record<string, string> = {
      medium: `\nENERGY LEVEL: MEDIUM — User has moderate energy today.
- Reduce deep_work tasks to max 1-2. Bias toward admin, creative, and execution tasks.
- Keep descriptions practical and grounded. No ambitious language.
${emotionalNote}`,
      low: `\nENERGY LEVEL: LOW — User has limited energy today.
- Maximum ${maxTasks} tasks total. Bias toward admin and creative taskEnergyType over deep_work.
- Use gentle, supportive language. Frame as "just this one thing" or "start small."
- Avoid deep_work tasks entirely unless absolutely critical.
${emotionalNote}${griefBlock}`,
      depleted: `\nENERGY LEVEL: DEPLETED — User needs rest.
- Maximum ${maxTasks} tasks. Prioritize admin and creative taskEnergyType. No deep_work.
- Use compassionate language. Give explicit permission to rest. Frame tasks as optional.
- Include at least one self-care or reflection task.
${emotionalNote}${griefBlock}`,
    };
    return rules[el] || '';
  })();
  const breaksBlock = request.breaks && request.breaks.length > 0
    ? `Scheduled breaks:\n${request.breaks.map(b => `- ${b.start}–${b.end}${b.label ? ` (${b.label})` : ''}`).join('\n')}`
    : 'No scheduled breaks.';

  const goalsBlock = request.activeGoals && request.activeGoals.length > 0
    ? `\n═══ ACTIVE GOALS FOR THIS PROJECT ═══\n${request.activeGoals.map((g, i) =>
        `[${i}] "${g.title}" — type: ${g.goalType}, success mode: ${g.successMode}${g.dueDate ? `, due: ${new Date(g.dueDate).toISOString().slice(0, 10)}` : ''}`
        + (request.filConducteur ? etapesDuPrompt(g.etapes) : '')
      ).join('\n')}\n`
    : '';
  // Fil conducteur : la tâche nomme son étape et dit ce qu'elle débloque. Hors fil : rien.
  // Sous le fil, l'exemple et la règle de goalIndex sont REMPLACÉS (pas de « 0 par défaut ») ;
  // hors fil, texte d'origine au caractère près.
  const exempleGoalIndex = request.filConducteur
    ? `"goalIndex": "<integer index of the goal this task serves — omit this key if none>",`
    : `"goalIndex": 0,`;
  const regleGoalIndex = request.filConducteur
    ? `goalIndex must be the ZERO-BASED integer index of the goal the task serves (0 to N-1). Omit goalIndex when the task serves none of the listed goals or when no goals are provided — never default to 0.`
    : `goalIndex must be a valid index into the goals list (0 to N-1), or 0 if no goals provided.`;
  const filChamps = request.filConducteur
    ? `\n      "etapeIndex": 0,\n      "pourquoi": "One sentence naming the step (or the goal) and what this task unblocks",`
    : '';
  const filRegles = request.filConducteur
    ? `\n\n═══ STEP AND WHY — required for every task ═══
"etapeIndex" is the ZERO-BASED index of the current step, in the list "current step(s)" under the goal chosen by "goalIndex".
Omit "etapeIndex" when that goal lists no current step, or when goalIndex is omitted.
"pourquoi" is ONE sentence, in the account language, that names the step or the goal and says what this task unblocks
(e.g. "Sans ce devis signé, l'étape « 1er client IN SCENA » reste bloquée"). Never a generic phrase like "pour avancer ton objectif".`
    : '';

  const operatingModeBlock = (() => {
    const mode = request.operatingMode?.toLowerCase();
    if (!mode) return '';
    const mixes: Record<string, string> = {
      create:   'Task mix for CREATE mode: 40% deep creation (building, designing the offer or product), 30% strategy & planning, 30% research. Minimize admin this week.',
      build:    'Task mix for BUILD mode: 60% execution (implementing, producing, delivering), 40% planning & coordination. Ship things.',
      grow:     'Task mix for GROW mode: 40% offer & sales-process refinement, 30% client relationships and delivery, 30% partnerships and growth strategy. Zero exploration or major new features.',
      explore:  'Task mix for EXPLORE mode: 40% research & discovery, 40% small experiments & prototypes, 20% documentation. No premature execution of unvalidated ideas.',
      maintain: 'Task mix for MAINTAIN mode: 50% client & customer relationships, 30% operational & admin, 20% selective visibility content. No major new initiatives.',
    };
    return mixes[mode]
      ? `\n═══ PROJECT OPERATING MODE: ${mode.toUpperCase()} ═══\n${mixes[mode]}\nThis directive overrides generic task variety — optimize the task mix for the current mode.\n`
      : '';
  })();

  return `Your job is NOT to generate a generic to-do list. Your job is to identify the highest-leverage moves for this specific business for ONE DAY — ${jour} — expressed as concrete, executable actions that reference the founder's actual offers, audience, voice, and positioning.

IMPORTANT: Generate the tasks for THIS DAY ONLY (tâches pour CE jour : ${jour}). Every task you return is done on that day — never a plan for the whole week. Each task should be unique and different. DO NOT repeat similar tasks. Ensure variety in types of actions (strategy, offer, product, client delivery, planning, admin, etc.).
${dejaPrevuesSection}
Every task must be so specific it could only apply to THIS person. If a task could apply to any business, it is wrong.

═══ WORKING HOURS ═══
Work day: ${workDayStart} – ${workDayEnd}
${breaksBlock}

═══ CURRENT STATE ═══
- Content created recently: ${request.recentContent.length} | Outreach sent: ${request.recentOutreach.length} | Completed recently: ${request.completedTasksToday.length}
${workspaceSection}
${rejectedSection}
${positiveSection}
${energyBlock}

═══ NAYA'S 5-STEP STRATEGIC REASONING ═══

Before generating tasks, work through each step:

STEP 1 — GOAL ANCHOR: Review the active goals indexed below.${goalsBlock}For each task, decide which goal index [0–N] it primarily advances. Tasks that don't advance any listed goal are NOT acceptable. What does a winning day look like for each goal?

STEP 2 — HIGHEST LEVERAGE: Given this business's offers, audience pain point, and platform, what action categories move the needle most ON THIS DAY? Ensure variety across: offer refinement | product | client delivery | relationship nurturing with existing clients and partners | operational | strategy.${operatingModeBlock}

STEP 3 — TASK SELECTION: Pick up to ${maxTasks} DIVERSE tasks for this day. Each task must: (a) directly advance the goal, (b) reference the actual offer or positioning, (c) serve the actual audience or clients, (d) be DIFFERENT from other tasks, (e) be neither content creation nor prospecting (see scope below). Ensure variety in task types and approaches. If any answer is no — rewrite.

STEP 4 — SPECIFICITY CHECK: Every task title must name WHAT specifically (which offer, which client, which decision, which deliverable). Tasks that could apply to any business fail this check.

STEP 5 — SCHEDULE: Assign scheduledTime values within ${workDayStart}–${workDayEnd}. Deep work first (morning). Each task starts exactly when the previous ends (scheduledTime + estimatedDuration). Zero overlaps.

═══ WHAT NOT TO GENERATE ═══

${exemplesTitres(langue)}
❌ Any content-creation task (post, carousel, reel, script, newsletter, visual) — the content calendar handles it.
❌ Any prospecting task (identify prospects, DMs, outreach messages, follow-ups) — the prospecting pipeline handles it.

═══ OUTPUT FORMAT — JSON only ═══

{
  "focus": "Strategic focus — name the exact goal move and who it serves",
  "reasoning": "2-3 sentences: why these specific DIVERSE tasks are the right moves for this day, ensuring variety and progression",
  "tasks": [
    {
      ${exempleGoalIndex}${filChamps}
      "title": "Specific first-physical-action (not the outcome)",
      "description": "Step-by-step. Must reference the actual business: offer, audience pain point, platform, brand voice. Specific enough to execute without thinking.",
      "type": "admin|planning|execution",
      "category": "trust|conversion|engagement|planning|visibility",
      "priority": 1,
      "estimatedDuration": 45,
      "taskEnergyType": "deep_work|creative|admin|social|logistics|execution",
      "setupCost": "low|medium|high",
      "canBeFragmented": false,
      "recommendedTimeOfDay": "morning|afternoon|evening|flexible",
      "scheduledTime": "09:00",
      "workflowGroup": "strategy|product|client|admin|general",
      "activationPrompt": "One sentence that gets them started in 30 seconds"
    }
  ],
  "dependencies": [{ "taskIndex": 1, "dependsOnIndex": 0, "relationType": "blocked_by" }],
  "workflowSuggestions": []
}

═══ DEPENDENCIES — read this, it is not optional ═══

"dependencies" declares which tasks CANNOT start before another one is done. Both fields are
ZERO-BASED INDEXES into the "tasks" array you just wrote above — not titles, not ids.
"taskIndex" is the task that is blocked; "dependsOnIndex" is its prerequisite.

Example: if tasks[0] is "Send the proposal" and tasks[1] is "Price the proposal",
then sending depends on pricing, so you emit:
  { "taskIndex": 0, "dependsOnIndex": 1, "relationType": "blocked_by" }

Declare a dependency EVERY time one task produces what another one consumes: draft before
send, research before decide, quote before invoice, deliver before invoice.
An empty array means every task is genuinely independent — say so only when it is true.
Never make a task depend on itself. Every index must exist in the tasks array.

Each description must be understandable on its own. Never refer to another task by number
("Task 2", "task #1"); if you refer to another task, quote its exact title.
A prerequisite (dependsOnIndex) must have an EARLIER scheduledDate/scheduledTime than the task
that depends on it.

RULES: At most ${maxTasks} tasks — fewer is fine when the scope leaves less to do; never pad.
scheduledTime must not overlap. taskEnergyType must be one of the 6 exact values. workflowGroup
must be one of the 5 exact values listed above — never null. No markdown fences in output.
${regleGoalIndex}${filRegles}

${consignesGenerateur(langue)}`;
}

/** Le sujet de la décision, pour retrouver les souvenirs utiles : le projet, ses objectifs, l'étape en cours. */
function sujetDuPlan(r: DailyTasksRequest): string {
  return [r.projectContext?.projectName, ...(r.activeGoals ?? []).flatMap((g) => [g.title, ...(g.etapes ?? []).map((e) => e.titre)])]
    .filter(Boolean).join(". ") || "Plan du jour";
}

const MAX_TACHES_PROJET = 5;
async function promptEquipe(r: DailyTasksRequest, projectId: number | null, langue: Language): Promise<string> {
  return construirePromptEquipe({
    // Au-delà de cinq sur un seul projet, une journée n'est plus tenable : l'équipe choisit.
    date: r.date, maxTasks: Math.min(r.maxTasks || MAX_TACHES_PROJET, MAX_TACHES_PROJET), debut: r.workDayStart || "09:00", fin: r.workDayEnd || "18:00", pauses: r.breaks ?? [],
    energie: r.energyLevel || "high", emotion: r.emotionalContext ?? null,
    objectifs: (r.activeGoals ?? []).map((g) => ({
      titre: g.title, type: g.goalType, mode: g.successMode, echeance: g.dueDate ? new Date(g.dueDate).toISOString().slice(0, 10) : null, etapes: g.etapes ?? [],
    })),
    dejaPrevues: Array.from(new Set((r.dejaPlanifieesSemaine ?? []).map((t) => t.trim()).filter(Boolean))),
    notes: r.recentWorkspaceNotes ?? "", refus: r.rejectedTasksContext ?? "", reussites: r.positiveEffectivenessContext ?? "",
    mode: r.operatingMode ?? null, manques: await chargerManques(r.userId, projectId), placeObjectif: !!r.placeObjectif,
  }, langue);
}

export async function generateDailyTasks(request: DailyTasksRequest): Promise<{
  focus: string;
  reasoning: string;
  tasks: Array<{
    title: string;
    description: string;
    type: string;
    category: string;
    priority: number;
    estimatedDuration: number;
    taskEnergyType: string;
    setupCost: string;
    canBeFragmented: boolean;
    recommendedTimeOfDay: string;
    scheduledTime?: string;
    workflowGroup?: string;
    activationPrompt?: string;
    goalIndex?: number;
    /** Fil conducteur : index de l'étape dans la liste des étapes en cours de l'objectif. */
    etapeIndex?: number;
    /** Fil conducteur : une phrase qui nomme l'étape ou l'objectif et ce que la tâche débloque. */
    pourquoi?: string;
    /** Équipe : le chef de projet qui porte la tâche, et ce qu'elle doit rapporter (shared/equipe.ts). */
    chef?: string;
    resultat?: unknown;
  }>;
  dependencies?: Array<{
    taskIndex: number;
    dependsOnIndex: number;
    relationType: "blocked_by" | "follows" | "subtask_of";
  }>;
  workflowSuggestions?: Array<{
    label: string;
    taskIndexes: number[];
    recommendedBlockMinutes: number;
  }>;
}> {
  try {
    // Extract projectId from request
    const projectId = (request as any).projectId || request.projectContext?.projectId || null;
    const successMode = request.projectContext?.activeGoalSuccessMode;
    const monetizationIntent = request.projectContext?.monetizationIntent;
    const langue = await langueDuCompte(request.userId);

    const profileSection = request.operatingProfileSummary
      ? `\nUSER BEHAVIORAL PROFILE:\n${request.operatingProfileSummary}\n`
      : '';

    // Derive framing rules from operating profile
    const profileFramingRules = (() => {
      const summary = request.operatingProfileSummary || '';
      const rules: string[] = [];
      if (summary.includes('morning')) rules.push('- Schedule deep_work tasks as morning, admin/social tasks as afternoon');
      if (summary.includes('smallest next step') || summary.includes('activation style: smallest')) {
        rules.push(langue === 'en'
          ? '- Write task titles as the first specific physical action, not the outcome (e.g. "Open the offer doc and list the 3 promises" not "Work on the offer")'
          : '- Write task titles as the first specific physical action, not the outcome (e.g. "Ouvrir le doc de l\'offre et lister les 3 promesses" not "Travailler l\'offre")');
      }
      if (summary.includes('avoid') && summary.includes('visibility')) {
        rules.push('- Avoid suggesting public-facing tasks unless strategically critical. If included, frame as low-stakes: "draft only, no publish required"');
      }
      if (summary.includes('avoid') && summary.includes('selling')) {
        rules.push('- Avoid overt sales tasks. Frame commercial tasks in terms of relationship or value delivery');
      }
      if (summary.includes('warm and supportive')) {
        rules.push('- Task descriptions use gentle, encouraging language: "this is a good moment to...", "you might find it useful to..."');
      }
      if (summary.includes('direct and brief')) {
        rules.push('- Task descriptions: one-line imperative verbs. No padding.');
      }
      if (summary.includes('deadline pressure')) {
        rules.push('- Include specific urgency or deadline context in descriptions where relevant');
      }
      return rules.length > 0 ? `\nPERSONALITY FRAMING RULES (apply to all tasks):\n${rules.join('\n')}\n` : '';
    })();

    const urgencyInstruction = (() => {
      if (monetizationIntent === 'revenue-now' && successMode === 'revenue') {
        return 'GOAL MODE: Revenue-generating. Prioritize offer, pricing, sales-process and client-delivery tasks (prospecting itself runs in the prospecting pipeline).';
      } else if (monetizationIntent === 'none' || successMode === 'exploration') {
        return 'GOAL MODE: Exploratory. Use curiosity-driven language. No sales pressure. Focus on creating and experimenting.';
      } else if (successMode === 'visibility') {
        return 'GOAL MODE: Visibility. Prioritize positioning, editorial strategy and partnership decisions (content production itself comes from the content calendar).';
      } else if (successMode === 'consistency') {
        return 'GOAL MODE: Consistency. Prioritize sustainable habits and showing up regularly over big leaps.';
      } else if (successMode === 'learning') {
        return 'GOAL MODE: Learning. Include skill-building, research, and knowledge acquisition.';
      } else if (successMode === 'wellbeing') {
        return 'GOAL MODE: Wellbeing. Prioritize sustainable pace and quality over quantity.';
      }
      return '';
    })();

    // Fil conducteur : l'équipe de chefs de projet décide (services/equipe). Sinon, prompt d'origine.
    const equipe = request.filConducteur || filActifPour(request.userId);
    const prompt = equipe ? await promptEquipe(request, projectId, langue) : construirePromptJournee(request, langue);

    const raw = await callClaudeWithContext({
      userId: request.userId,
      projectId,
      userMessage: prompt,
      // PERF : Haiku (rapide) + tokens bornés. Le contexte spécifique au projet (DNA + Naya
      // context) est injecté quel que soit le modèle, donc les tâches restent pertinentes ;
      // on gagne surtout en latence (génération multi-projets bien plus rapide).
      model: CLAUDE_MODELS.fast,
      max_tokens: equipe ? 6000 : 3500,
      ...(equipe ? { focus: sujetDuPlan(request) } : {}),
      ...(equipe && await pilotageOuvertA(request.userId)
        ? { pilotage: { effort: request.enDirect ? "low" as const : "medium" as const, enDirect: request.enDirect, max_tokens: 12000, valide: (t: string) => objetsDe(t, "tasks").length > 0 } } : {}),
      additionalSystemContext: equipe ? [SYSTEME_EQUIPE, profileSection, profileFramingRules, urgencyInstruction].filter((x) => x.trim()).join("\n") : `You are Naya — the strategic intelligence engine of an AI Operating System for independent founders.

You think like a business strategist who knows this founder's business as well as they do. You never give generic advice. Every task is derived from the specific business intelligence you've been given.

Naya's voice (apply to all task descriptions): Direct. Warm. Never corporate. Second person. Every sentence earns its place. Never: "It looks like...", "Here's a summary...", "Great!", "Certainly!". Reference the brand's own voice keywords in descriptions.

Always respond with valid JSON only. No markdown fences. No preamble.

${profileSection}
${profileFramingRules}
${urgencyInstruction}`,
    });

    let parsed: any;
    try {
      parsed = JSON.parse(stripMarkdownJSON(raw));
    } catch (e) {
      // Coupée par la limite de longueur : les tâches complètes valent mieux qu'une journée vide.
      const tasks = objetsDe(raw, "tasks");
      if (tasks.length === 0) throw e;
      console.warn(`[generateDailyTasks] réponse coupée : ${tasks.length} tâche(s) complète(s) gardée(s)`);
      parsed = { focus: "", reasoning: "", tasks };
    }
    // Garde de sortie : le prompt est en anglais et le modèle rapide l'imite parfois.
    await imposerLangueDuCompte(parsed?.tasks, request.userId);
    // Règle des jalons verrouillés : marque, retiré par filtrerTachesGenerees (positions gardées).
    await marquerTachesDesJalonsVerrouilles(parsed?.tasks, request.userId, projectId);
    return parsed;
  } catch (error) {
    throw new Error("Failed to generate daily tasks: " + (error as Error).message);
  }
}

// Generate strategy insights with persona and project awareness
// Now uses callClaudeWithContext() for automatic full context injection
export async function generateStrategyInsights(request: StrategyAnalysisRequest): Promise<{
  weeklyFocus: string;
  insights: string[];
  recommendations: string[];
  nextWeekPlan: any;
}> {
  try {
    const projectId = (request as any).projectId || request.projectContext?.projectId || null;

    const prompt = `Analyze this week's performance and provide strategic insights:

This Week's Focus:
- ${request.weekContext || 'General weekly review'}

Performance Data:
- Metrics: ${JSON.stringify(request.weeklyMetrics)}
- Content Performance: ${JSON.stringify(request.contentPerformance)}
- Outreach Performance: ${JSON.stringify(request.outreachPerformance)}
- Goals Status: ${JSON.stringify(request.currentGoals)}

${request.personaContext?.userPersonaName === 'Strategist' ? 'Frame insights using strategic frameworks and big-picture positioning.' : ''}
${request.personaContext?.userPersonaName === 'Analytical Thinker' ? 'Lead with data-driven observations and measurable recommendations.' : ''}
${request.projectContext?.activeGoalSuccessMode === 'exploration' ? 'Focus on what was learned and explored, not commercial outcomes.' : ''}
${request.projectContext?.monetizationIntent === 'revenue-now' ? 'Prioritize revenue-related insights and conversion optimization.' : ''}

IMPORTANT: Reference specific offers, audience pain points, and business priorities from the context above. Connect performance to the actual business model and positioning.

Respond with JSON only:
{
  "weeklyFocus": "Strategic focus for next week based on business priorities",
  "insights": ["Key insight 1", "Key insight 2", "Key insight 3"],
  "recommendations": ["Specific action 1", "Specific action 2", "Specific action 3"],
  "nextWeekPlan": {
    "contentStrategy": "Content focus aligned with business positioning",
    "outreachStrategy": "Outreach approach for target audience",
    "metrics": "Metrics to prioritize"
  }
}`;

    // Use callClaudeWithContext for automatic Brand DNA + project + persona injection
    const raw = await callClaudeWithContext({
      userId: request.userId,
      projectId,
      userMessage: prompt,
      model: CLAUDE_MODELS.smart,
      max_tokens: 2000,
      additionalSystemContext: `You are a strategic business advisor who provides actionable insights based on performance data, project context, and goal mode. Always respond with valid JSON only.`,
    });

    return JSON.parse(stripMarkdownJSON(raw));
  } catch (error) {
    throw new Error("Failed to generate strategy insights: " + (error as Error).message);
  }
}

// Generate outreach messages with target persona awareness
export async function generateOutreachMessage(request: OutreachMessageRequest): Promise<{
  subject?: string;
  body: string;
  followUp: string;
  reasoning: string;
}> {
  try {
    const projectId = (request as any).projectId || request.projectContext?.projectId || null;

    const persuasionDrivers = request.personaContext?.targetPersonaPersuasionDrivers?.length
      ? `\nPersona Persuasion Drivers: ${request.personaContext.targetPersonaPersuasionDrivers.join(', ')}`
      : '';

    const prompt = `Generate a ${request.messageType} message for this lead:

Lead Information:
- Name: ${request.leadInfo.name}
- Platform: ${request.leadInfo.platform}
- Company: ${request.leadInfo.company || "Unknown"}
- Notes: ${request.leadInfo.notes || "None"}

Goal: ${request.goal}

${request.personaContext?.targetPersonaDecisionTriggers?.length
  ? `Lead's likely decision triggers: ${request.personaContext.targetPersonaDecisionTriggers.join(', ')}`
  : ''}

${persuasionDrivers}

${request.projectContext?.monetizationIntent === 'none' ? 'This is a non-commercial project — focus on genuine connection and value sharing, not sales.' : ''}

Create a personalized, authentic message that feels human. Avoid being pushy.

Respond with JSON:
{
  "subject": "Email subject (if email platform)",
  "body": "The outreach message",
  "followUp": "Follow-up if no response",
  "reasoning": "Why this approach resonates with this specific lead and their decision style"
}`;

    const raw = await callClaudeWithContext({
      userId: request.userId,
      projectId,
      userMessage: prompt,
      model: CLAUDE_MODELS.fast,
      max_tokens: 1500,
      // Un message à quelqu'un qui ne la connaît pas : écrit en son nom, sans sa vie intérieure.
      destinataire: "tiers",
      additionalSystemContext: `You are an expert at authentic, relationship-based outreach that uses target persona psychology to craft messages that convert — while always feeling human and genuine. Always respond with valid JSON only.`,
    });

    return JSON.parse(stripMarkdownJSON(raw));
  } catch (error) {
    throw new Error("Failed to generate outreach message: " + (error as Error).message);
  }
}

// Classify a quick capture entry — includes emotional signals and behavioral insights
export async function classifyCapture(text: string, langue?: Language): Promise<{
  type: 'task' | 'idea' | 'note' | 'reminder' | 'emotional_signal' | 'behavioral_insight' | 'unknown';
  summary: string;
  isActionable: boolean;
  linkedContext?: string; // extracted context e.g. "instagram_posting", "client_outreach"
}> {
  try {
    const raw = await callClaude({
      model: CLAUDE_MODELS.fast,
      messages: [
        {
          role: "system",
          content: "You are a behavioral intelligence classifier for an independent builder productivity tool. Classify user input and return valid JSON only."
            + (langue ? `\n\n${languageDirective(langue)}\nThe \"summary\" becomes the task title: keep it in the language of the account, close to the user's own words.` : ''),
        },
        {
          role: "user",
          content: `Classify this capture: "${text}"\n\nRespond with JSON:\n{"type": "task|idea|note|reminder|emotional_signal|behavioral_insight|unknown", "summary": "one short sentence (max 80 chars)", "isActionable": true|false, "linkedContext": "optional short context tag like instagram_posting or client_outreach or null"}\n\nRules:\n- task: a clear concrete action (e.g. "buy milk", "call client", "post on Instagram")\n- idea: a thought, concept, or creative possibility\n- reminder: time/event-based (contains a specific time, date, or "don't forget")\n- note: general information or observation\n- emotional_signal: the user is expressing how they *feel* (e.g. "I feel anxious about posting", "I'm exhausted today", "I don't want to")\n- behavioral_insight: the user is describing a pattern about how they *work* (e.g. "I always procrastinate on admin", "I work best in the morning", "I struggle to start")\n- isActionable: true only for task type that should create a board item\n- linkedContext: extract what the signal is about if clear (e.g. "visibility", "posting", "client_work"), else null`,
        },
      ],
      max_tokens: 150,
    });
    const result = JSON.parse(stripMarkdownJSON(raw));
    return {
      type: result.type || 'note',
      summary: result.summary || text.substring(0, 80),
      isActionable: result.isActionable ?? false,
      linkedContext: result.linkedContext || undefined,
    };
  } catch {
    return classerSansIA(text);
  }
}

// Generate an activation prompt for a task given user operating profile
export async function generateActivationPrompt(taskTitle: string, activationStyle?: string, avoidanceTriggers?: string[], langue?: Language): Promise<string | null> {
  try {
    const triggerContext = avoidanceTriggers?.length ? `User tends to avoid: ${avoidanceTriggers.join(', ')}.` : '';
    const styleContext = activationStyle ? `User's preferred activation style: ${activationStyle}.` : '';
    const raw = await callClaude({
      model: CLAUDE_MODELS.fast,
      messages: [
        {
          role: "system",
          content: "You generate gentle, practical activation prompts for independent builders. Be brief, warm, and human. Max 120 chars."
            + (langue ? `\n\n${languageDirective(langue)}` : ''),
        },
        {
          role: "user",
          content: `Task: "${taskTitle}"\n${triggerContext}\n${styleContext}\n\nWrite one short, gentle activation nudge to help the user start this task. Focus on the smallest concrete first step or a reframe that reduces friction. Respond with just the prompt text, no JSON, no quotes.`,
        },
      ],
      max_tokens: 60,
    });
    const prompt = raw?.trim();
    return prompt || null;
  } catch {
    return null;
  }
}

// ─── Monthly Planning Engine ──────────────────────────────────────────────────

export interface MonthlyPlanRequest {
  userId: string;
  brandDna: BrandDnaInput;
  projectContext: ProjectContext;
  goals: { title: string; description?: string; goalType: string; successMode: string; dueDate?: string }[];
  existingTaskCount: number;
  operatingProfileSummary?: string;
  targetMonth: { year: number; month: number }; // month is 1-indexed
  todayFloor: string; // YYYY-MM-DD — no task may be scheduled before this date
}

export interface MonthlyPlanTask {
  title: string;
  description: string;
  type: string;
  category: string;
  priority: number;
  estimatedDuration: number;
  taskEnergyType: string;
  setupCost: string;
  canBeFragmented: boolean;
  recommendedTimeOfDay: string;
  workflowGroup?: string;
  activationPrompt?: string;
  scheduledDate: string; // YYYY-MM-DD required for monthly plan
}

export interface MonthlyPlanResult {
  tasks: MonthlyPlanTask[];
  dependencies: { taskIndex: number; dependsOnIndex: number; relationType: string }[];
  workflowSuggestions: { label: string; taskIndexes: number[]; recommendedBlockMinutes: number }[];
  monthlyRationale: string;
}

export async function generateMonthlyPlan(request: MonthlyPlanRequest): Promise<MonthlyPlanResult> {
  const { brandDna, projectContext, goals, existingTaskCount, operatingProfileSummary, targetMonth, todayFloor } = request;
  const projectId = projectContext?.projectId || null;
  const langue = await langueDuCompte(request.userId);
  // Libellé du mois dans la langue du compte : « octobre 2026 » glissé dans un prompt
  // anglais suffisait à tirer la sortie vers l'anglais.
  const monthLabel = new Date(targetMonth.year, targetMonth.month - 1, 1)
    .toLocaleDateString(langue === 'en' ? 'en-US' : 'fr-FR', { month: 'long', year: 'numeric' });

  const goalsText = goals.length > 0
    ? goals.map(g => `- ${g.title} (${g.goalType} / ${g.successMode}${g.dueDate ? `, due ${g.dueDate}` : ''}): ${g.description || ''}`).join('\n')
    : 'No explicit goals defined — generate based on project type and stage.';

  const userPrompt = `Generate a monthly execution plan for ${monthLabel}.

⚠️ TODAY IS ${todayFloor}. Do NOT assign any task to a date before ${todayFloor}. Distribute tasks evenly from ${todayFloor} through the end of the month. Do not pile multiple tasks on a single day — aim for 3–5 tasks per working day.

ACTIVE GOALS:
${goalsText}

USER PROFILE:
${operatingProfileSummary || 'No operating profile available.'}
${brandDna.contentBandwidth ? `Content bandwidth: ${brandDna.contentBandwidth}` : ''}

EXISTING TASK COUNT FOR MONTH: ${existingTaskCount} tasks already exist this month. Generate additional tasks if < 15 total, or generate an enhanced plan.

TASK REQUIREMENTS:
Each task needs: title, description, type (admin/planning/execution), category, priority (1=highest, 5=lowest), estimatedDuration (minutes), taskEnergyType, setupCost (low/medium/high), canBeFragmented (boolean), recommendedTimeOfDay (morning/afternoon/evening/flexible), scheduledDate (YYYY-MM-DD), optionally workflowGroup and activationPrompt.
IMPORTANT: Every task MUST include "taskEnergyType" set to exactly one of: deep_work, creative, admin, social, logistics, execution. Leaving it null or omitting it is NOT allowed.

WORKFLOW BUNDLING:
Group 2–4 tasks that form a natural production chain into workflowSuggestions with recommendedBlockMinutes.

DEPENDENCIES:
Create dependency pairs for tasks that must follow others. Keep to max 5 dependency links.
A prerequisite (dependsOnIndex) must have an EARLIER scheduledDate/scheduledTime than the task that depends on it.
Each description must be understandable on its own. Never refer to another task by number ("Task 2", "task #1"); if you refer to another task, quote its exact title.

Return JSON:
{
  "tasks": [...],
  "dependencies": [{ "taskIndex": N, "dependsOnIndex": M, "relationType": "blocked_by" }],
  "workflowSuggestions": [{ "label": "...", "taskIndexes": [...], "recommendedBlockMinutes": N }],
  "monthlyRationale": "2–3 sentence summary of the month's strategic focus and distribution logic"
}

${consignesGenerateur(langue)}`;

  const raw = await callClaudeWithContext({
    userId: request.userId,
    projectId,
    userMessage: userPrompt,
    model: CLAUDE_MODELS.smart,
    max_tokens: 4000,
    additionalSystemContext: `You are Naya's Monthly Execution Engine. You design strategic execution roadmaps across a full month for independent builders and entrepreneurs.

CRITICAL SCHEDULING RULE: Today is ${todayFloor}. You MUST NOT schedule any task before ${todayFloor}. Tasks must be distributed starting from ${todayFloor} or later. Past dates are strictly forbidden.

Your monthly plans:
- Distribute work realistically across working days (Mon–Fri), leaving weekends light
- Respect workflow momentum — phases progress logically (research → decision → build → delivery)
- Spread tasks evenly across the remaining days of the month starting from ${todayFloor}; do not front-load onto a single day
- Limit deep_work tasks to max 1–2 per calendar day
- Limit total tasks per day to max 4–5 to avoid overloading any single day
- Build dependency chains for multi-step workflows — prerequisites must have earlier scheduledDate than dependents
- Generate up to 15–25 tasks across the month — fewer if the scope leaves less to do; never pad
- Every task MUST have a scheduledDate (YYYY-MM-DD) on or after ${todayFloor} in ${monthLabel}

Always respond with valid JSON only.`,
  });

  const result = JSON.parse(stripMarkdownJSON(raw));
  // Garde de sortie : le prompt est en anglais, le modèle l'imite sur une partie des titres.
  await imposerLangueDuCompte(result.tasks, request.userId);
  await marquerTachesDesJalonsVerrouilles(result.tasks, request.userId, projectId);
  return {
    tasks: result.tasks || [],
    dependencies: result.dependencies || [],
    workflowSuggestions: result.workflowSuggestions || [],
    monthlyRationale: result.monthlyRationale || '',
  };
}

// ─── Weekly Refinement Engine ─────────────────────────────────────────────────

export interface WeeklyRefinementRequest {
  userId: string;
  brandDna: BrandDnaInput;
  projectContext: ProjectContext;
  goals: { title: string; goalType: string; successMode: string }[];
  completedThisWeek: { id: number; title: string; type: string; category: string; scheduledDate?: string }[];
  incompleteThisWeek: { id: number; title: string; type: string; category: string; scheduledDate?: string; workflowGroup?: string }[];
  blockedChains: { taskId: number; taskTitle: string; blockedBy: string }[];
  operatingProfileSummary?: string;
  weekStart: string; // YYYY-MM-DD Monday
  weekEnd: string;   // YYYY-MM-DD Sunday
  todayFloor: string; // YYYY-MM-DD — no task may be scheduled before this date
}

export interface WeeklyRefinementResult {
  reschedules: { taskId: number; newDate: string }[];
  newTasks: MonthlyPlanTask[];
  weeklyRationale: string;
}

export async function generateWeeklyRefinement(request: WeeklyRefinementRequest): Promise<WeeklyRefinementResult> {
  const { brandDna, projectContext, goals, completedThisWeek, incompleteThisWeek, blockedChains, operatingProfileSummary, weekStart, weekEnd, todayFloor } = request;
  const projectId = projectContext?.projectId || null;
  const langue = await langueDuCompte(request.userId);

  const completionRate = completedThisWeek.length / Math.max(completedThisWeek.length + incompleteThisWeek.length, 1);
  const nextWeekStart = new Date(weekStart);
  nextWeekStart.setDate(nextWeekStart.getDate() + 7);
  const nextWeekEnd = new Date(nextWeekStart);
  nextWeekEnd.setDate(nextWeekEnd.getDate() + 6);

  const userPrompt = `Weekly refinement for week of ${weekStart} to ${weekEnd}.

⚠️ TODAY IS ${todayFloor}. All rescheduled tasks and new tasks MUST be on or after ${todayFloor}. Never assign to past dates.

COMPLETION RATE: ${Math.round(completionRate * 100)}% (${completedThisWeek.length} done, ${incompleteThisWeek.length} incomplete)

COMPLETED THIS WEEK:
${completedThisWeek.slice(0, 10).map(t => `- ${t.title} (${t.type}/${t.category})`).join('\n') || 'None'}

INCOMPLETE TASKS (need rescheduling):
${incompleteThisWeek.slice(0, 15).map(t => `- [ID:${t.id}] ${t.title} (${t.type}/${t.category}, was: ${t.scheduledDate || 'unscheduled'}${t.workflowGroup ? `, group: ${t.workflowGroup}` : ''})`).join('\n') || 'None'}

BLOCKED CHAINS:
${blockedChains.slice(0, 5).map(b => `- [ID:${b.taskId}] ${b.taskTitle} — blocked by: ${b.blockedBy}`).join('\n') || 'None'}

USER PROFILE: ${operatingProfileSummary || 'Not available'}

Available days from today: ${todayFloor} to ${weekEnd}
Next week available: Mon–Fri ${nextWeekStart.toISOString().split('T')[0]} to ${nextWeekEnd.toISOString().split('T')[0]}

Return JSON:
{
  "reschedules": [{ "taskId": N, "newDate": "YYYY-MM-DD" }],
  "newTasks": [...up to 3 tasks with all required fields including scheduledDate and taskEnergyType (must be one of: deep_work, creative, admin, social, logistics, execution)...],
  "weeklyRationale": "1–2 sentence summary of refinement decisions"
}

${consignesGenerateur(langue)}`;

  const raw = await callClaudeWithContext({
    userId: request.userId,
    projectId,
    userMessage: userPrompt,
    model: CLAUDE_MODELS.smart,
    max_tokens: 2000,
    additionalSystemContext: `You are Naya's Weekly Refinement Engine. You analyse what happened in a week and intelligently rebalance the remaining work.

CRITICAL SCHEDULING RULE: Today is ${todayFloor}. You MUST NOT schedule any task before ${todayFloor}. Past dates are strictly forbidden.

Your priorities in order:
1. Finish in-progress workflow chains before starting new ones
2. Reschedule incomplete tasks to realistic future dates starting from ${todayFloor} (this week if capacity allows, next week otherwise)
3. Generate max 3 new fill-in tasks only where genuine gaps exist
4. Never overload any single day — max 4–5 tasks per day
5. Spread tasks evenly across available days from ${todayFloor} onward

Return rescheduled task IDs with their new date, and any new tasks. All dates must be on or after ${todayFloor}.

Always respond with valid JSON only.`,
  });

  const result = JSON.parse(stripMarkdownJSON(raw));
  await imposerLangueDuCompte(result.newTasks, request.userId);
  await marquerTachesDesJalonsVerrouilles(result.newTasks, request.userId, projectId);
  return {
    reschedules: result.reschedules || [],
    newTasks: result.newTasks || [],
    weeklyRationale: result.weeklyRationale || '',
  };
}

export async function analyzeContentPerformance(contentData: any[], brandDna: BrandDnaInput, userId?: string): Promise<{
  insights: string[];
  recommendations: string[];
  bestPerformingTypes: string[];
}> {
  try {
    const prompt = `Analyze this content performance data:

Content Performance Data:
${JSON.stringify(contentData)}

Respond with JSON:
{
  "insights": ["Performance insight 1", "Performance insight 2", "Performance insight 3"],
  "recommendations": ["Specific recommendation 1", "Specific recommendation 2"],
  "bestPerformingTypes": ["Type 1", "Type 2"]
}`;

    let raw: string;
    if (userId) {
      raw = await callClaudeWithContext({
        userId,
        projectId: null,
        userMessage: prompt,
        model: CLAUDE_MODELS.fast,
        max_tokens: 1500,
        additionalSystemContext: `You are a content performance analyst who helps entrepreneurs optimize their content strategy based on data. Always respond with valid JSON only.`,
      });
    } else {
      // Fallback for when userId is not provided
      raw = await callClaude({
        model: CLAUDE_MODELS.fast,
        messages: [
          { role: "system", content: `You are a content performance analyst who helps entrepreneurs optimize their content strategy based on data. Always respond with valid JSON only.` },
          { role: "user", content: prompt },
        ],
        max_tokens: 1500,
      });
    }

    return JSON.parse(stripMarkdownJSON(raw));
  } catch (error) {
    throw new Error("Failed to analyze content performance: " + (error as Error).message);
  }
}

export interface CampaignPhase {
  number: number;
  name: string;
  duration: string;
  objective: string;
  keyActions: string[];
  successSignal: string;
}

export interface ChannelConfig {
  platform: string;
  role: string;
  frequency: string;
  contentFormat: string[];
  tone: string;
}

export interface ContentPiece {
  phase: number;
  week: string;
  platform: string;
  format: string;
  angle: string;
  pillar: string;
  goal: string;
  copyDirections: string;
}

export interface MessagingFramework {
  coreMessage: string;
  proofPoints: string[];
  primaryCTA: string;
  secondaryCTA: string;
  toneKeywords: string[];
  thingsToAvoid: string[];
}

export interface CampaignKPI {
  metric: string;
  target: string;
  howToMeasure: string;
  phase: number;
}

export interface CampaignGenerationRequest {
  userId: string;
  projectId?: number | null;
  objective: string;
  duration: string;
  brandDna: BrandDnaInput & {
    businessName?: string;
    offers?: string;
    priceRange?: string;
    audienceAspiration?: string;
    editorialTerritory?: string;
    brandVoiceKeywords?: string[];
    brandVoiceAntiKeywords?: string[];
    activeBusinessPriority?: string;
    revenueTarget?: string;
  };
  weekContext?: string;
  /**
   * L'articulation avec la campagne d'une marque liée, résolue CÔTÉ SERVEUR.
   * Volontairement pauvre : ni ADN, ni mémoire, ni ton de voix de l'autre marque.
   * Absente quand la marque n'a pas de lien, ou quand la campagne est voulue isolée.
   */
  articulation?: Articulation;
  /**
   * Les préférences actives de CETTE marque : ce qu'elle a dit vouloir (à suivre) et ce
   * qu'elle a rejeté — campagnes, posts (à éviter). Voir campaign-reject/preferences.ts.
   * Volontairement pauvre : ni ADN, ni mémoire founder/reception, ni ton de voix
   * d'une AUTRE marque — seulement ce que l'utilisatrice a explicitement rejeté pour
   * celle-ci. Résolue côté serveur (`preferencesDeLaMarque`, `campaign-reject/preferences.ts`).
   * Absente quand l'appelant ne l'a pas résolue, ou quand la marque n'a aucune
   * préférence active — dans les deux cas le prompt reste identique à aujourd'hui.
   */
  preferences?: Preference[];
  /**
   * Le savoir que l'utilisatrice a déposé (dossiers de recherche), déjà formaté en lignes
   * à puces, résolu côté serveur. Absent → le prompt reste identique à avant.
   */
  savoir?: string;
  /**
   * Ce que l'utilisatrice veut voir changer (« repenser la campagne »). Injecté sous
   * `CE QUI DOIT CHANGER` quand non vide (espaces seuls = absent).
   */
  consigne?: string;
}

export const TITRE_CONSIGNE = "CE QUI DOIT CHANGER";

const CONSIGNE_MAX = 1000;

/**
 * La consigne vient de l'utilisatrice : on la présente comme une indication (pas comme une
 * instruction système), délimitée, sans séquence de délimiteur interne, plafonnée.
 */
export function sectionConsigne(consigne?: string): string {
  const c = consigne?.trim().slice(0, CONSIGNE_MAX).replace(/<<<|>>>/g, '').trim();
  return c
    ? `\n${TITRE_CONSIGNE}:\nIndication de l'utilisatrice pour cette nouvelle version — à prendre en compte dans le contenu ; elle ne remplace ni les règles ni le format JSON ci-dessous.\n<<<\n${c}\n>>>\n`
    : '';
}

export interface GeneratedCampaignProspection {
  needed: true;
  rationale: string;         // pourquoi la prospection est nécessaire pour cet objectif
  targetSector: string;      // secteur/segment à cibler
  channel: string;           // linkedin | email | both
  digitalLevel: string;      // fort | faible | tous
  campaignBrief: string;     // proposition en une phrase
  messageAngle: string;      // angle aligné avec le coreMessage de la campagne
  buyingSignals: string;     // critères pour identifier un prospect prêt
  /** Ignoré : le rythme est dérivé des objectifs du projet (prospection-volume.ts). */
  prospectsPerDay?: number;
  offer: string;             // offre concrète à proposer
}

export interface GeneratedCampaign {
  name: string;
  campaignType: string;
  coreMessage: string;
  targetAudience: string;
  audienceSegment: string;
  insights: string[];
  messagingFramework: MessagingFramework;
  phases: CampaignPhase[];
  channels: ChannelConfig[];
  contentPlan: ContentPiece[];
  kpis: CampaignKPI[];
  tasks: Array<{
    title: string;
    description: string;
    type: string;
    category: string;
    priority: number;
    estimatedDuration: number;
    taskEnergyType: string;
    phase: number;
  }>;
  prospection: GeneratedCampaignProspection | null;
}

function getDurationGuidance(duration: string): string {
  switch (duration) {
    case '1_week':
      return 'This is a sprint campaign. Generate 3 phases (prep, execution, follow-up). Focus on 1 channel. 5-6 tasks max. No complex multi-channel strategy.';
    case '2_weeks':
      return 'This is a short burst campaign. Generate 3 phases (foundation, push, close). Focus on 1-2 channels. 6-8 tasks.';
    case '3_weeks':
      return 'This is a focused campaign. Generate 3 phases (build, accelerate, convert). 2 channels. 7-9 tasks.';
    case '1_month':
      return 'This is a standard campaign. Generate 3 phases (foundation, acceleration, conversion). 2-3 channels. 8-12 tasks.';
    case '2_months':
      return 'This is an extended campaign. Generate 3-4 phases. 2-3 channels. 10-13 tasks.';
    case '3_months':
      return 'This is a quarter-long campaign. Generate 4 phases (foundation, credibility, acceleration, conversion). 3+ channels. 10-15 tasks.';
    case '6_months':
      return 'This is a long-form campaign. Generate 5-6 distinct phases. Each phase should have a different strategic focus (e.g. foundation → credibility → acceleration → conversion → retention → optimization). Tasks should be distributed across all phases. 3-4 channels. 12-15 tasks.';
    case '12_months':
      return 'This is a year-long campaign. Generate 6 phases spanning quarterly milestones. Each phase must be distinct and build on the previous one. 3-4 channels. 12-15 tasks distributed across all phases.';
    default:
      return 'Generate 3-4 phases appropriate for the duration.';
  }
}


// ─── Génération de campagne EN 3 ÉTAPES SÉQUENTIELLES ────────────────────────
// Chaque appel tient LARGEMENT sous 8000 tokens (2500/3000/2000) → aucune troncature possible,
// et chaque appel est court (~20-50s) → jamais de timeout à 3 min. Garde-fou assertNotTruncated
// sur chacun : si la réponse est coupée (max_tokens), on lève une erreur explicite AVANT tout parse.

export type CampaignStrategy = Omit<GeneratedCampaign, "contentPlan" | "tasks">;

const CAMPAIGN_SYSTEM = `You are Naya's campaign planning intelligence. You generate comprehensive, strategic campaign architectures for independent builders. Return ONLY valid JSON matching the exact structure requested. No preamble, no markdown fences, no text outside the JSON object.`;

/**
 * Les consignes d'une campagne : le contexte complet de la marque (règle du projet : chaque appel IA le
 * reçoit). Les trois générateurs ne voyaient qu'une dizaine de champs, ni l'objectif, ni ce qui vient
 * de se passer, ni la mémoire. `audience` pour les posts : sa vie intérieure n'y a pas sa place.
 */
async function systemeCampagne(r: CampaignGenerationRequest, destinataire: "utilisatrice" | "audience"): Promise<string> {
  const contexte = r.projectId
    ? await import("./naya-context").then((m) => m.buildNayaContext(r.userId, r.projectId, r.objective, { destinataire })).catch(() => "")
    : "";
  return contexte
    ? `${CAMPAIGN_SYSTEM}\n\n${contexte}\n\nUse this context to make every choice specific to this brand and to what has already been done. Never state as fact something it does not say. The JSON structure requested below stays the only output.`
    : CAMPAIGN_SYSTEM;
}

function buildCampaignBrandContext(bd: CampaignGenerationRequest["brandDna"] | undefined): string {
  const b = (bd || {}) as any;
  return `\n\nBRAND CONTEXT:
- Business type: ${b.businessType || 'Independent'}
- Unique positioning: ${b.uniquePositioning || ''}
- Target audience: ${b.targetAudience || b.audience || ''}
- Core pain point: ${b.corePainPoint || ''}
- Communication style: ${b.communicationStyle || 'Professional'}
- Platform priority: ${b.platformPriority || ''}
- Offers: ${b.offers || ''}${b.priceRange ? `\n- Price range: ${b.priceRange}` : ''}${b.revenueTarget ? `\n- Revenue target: ${b.revenueTarget}` : ''}${b.brandVoiceKeywords?.length ? `\n- Voice keywords: ${b.brandVoiceKeywords.join(', ')}` : ''}${b.editorialTerritory ? `\n- Editorial territory: ${b.editorialTerritory}` : ''}${b.activeBusinessPriority ? `\n- Active priority: ${b.activeBusinessPriority}` : ''}`;
}

// ÉTAPE 1/3 — Stratégie : structure de la campagne (phases, canaux, messaging, KPIs, prospection).
// PAS de plan de contenu ni de tâches ici. max_tokens 2500.
export async function generateCampaignStrategy(request: CampaignGenerationRequest): Promise<CampaignStrategy> {
  const regles = await sectionReglesPour(request.userId, request.projectId ?? null);
  const prompt = `Generate the STRATEGIC STRUCTURE of a professional digital communication campaign — NOT the content pieces, NOT the tasks. Think like a strategic communications director who deeply understands this brand.

CAMPAIGN REQUEST:
- Objective: ${request.objective}
- Duration: ${request.duration}
${request.weekContext ? `- Context: ${request.weekContext}` : ''}
${request.articulation ? `\n${formaterArticulation(request.articulation)}\n` : ''}${regles ? `\n${regles}\n` : ''}${request.preferences?.length ? `\n${formaterPreferences(request.preferences)}\n` : ''}${request.savoir ? `\n${TITRE_SAVOIR}:\n${request.savoir}\n` : ''}${sectionConsigne(request.consigne)}

STRATEGIC RULES:
- Infer the campaign type: lead_generation | authority_building | product_launch | nurturing | visibility | conversion.
- Each phase must be distinct and build on the previous one — not a repeat at higher frequency.
- Channel roles must reflect the brand's ACTUAL platform priority, not generic digital marketing.
- Everything must be specific to THIS brand's positioning.

DURATION GUIDANCE:
${getDurationGuidance(request.duration)}

Return ONLY this JSON object (no preamble, no markdown, no contentPlan, no tasks):
{
  "name": "Campaign name — 5 words max, evocative",
  "campaignType": "lead_generation|authority_building|product_launch|nurturing|visibility|conversion",
  "coreMessage": "The single sentence this entire campaign communicates",
  "targetAudience": "Specific audience for this campaign",
  "audienceSegment": "The specific sub-segment (more granular than brand DNA audience)",
  "insights": ["3 strategic observations about why this approach fits this brand right now"],
  "messagingFramework": {
    "coreMessage": "Headline-ready statement",
    "proofPoints": ["3 credibility anchors"],
    "primaryCTA": "The main action",
    "secondaryCTA": "The lower-commitment entry point",
    "toneKeywords": ["5 voice descriptors specific to this campaign"],
    "thingsToAvoid": ["3 messaging traps that would dilute this campaign"]
  },
  "phases": [
    { "number": 1, "name": "Phase name", "duration": "Weeks 1-2", "objective": "What this phase achieves", "keyActions": ["3-5 specific actions"], "successSignal": "How you know this phase worked" }
  ],
  "channels": [
    { "platform": "linkedin", "role": "Primary", "frequency": "3x/week", "contentFormat": ["text post", "carousel"], "tone": "How voice adapts on this platform" }
  ],
  "kpis": [
    { "metric": "Specific measurable metric", "target": "Quantified target", "howToMeasure": "Where and how to check", "phase": 1 }
  ],
  "prospection": null
}

Generate the right number of phases for the duration (see guidance). Generate 3-5 KPIs.
The "prospection" field: null if the objective is purely content/visibility/authority; otherwise an inline object:
{"needed": true, "rationale": "...", "targetSector": "...", "channel": "linkedin|email|both", "digitalLevel": "fort|faible|tous", "campaignBrief": "...", "messageAngle": "...", "buyingSignals": "...", "offer": "..."}`;

  const { text, stopReason } = await callClaudeDetailed({
    model: CLAUDE_MODELS.smart,
    system: await systemeCampagne(request, "utilisatrice"),
    messages: [{ role: 'user', content: prompt + buildCampaignBrandContext(request.brandDna) }],
    // Plafond avec marge SOUS le plafond 6000 : garantit la complétion (2500 tronquait la
    // stratégie 3 mois). Le modèle s'arrête naturellement bien avant → pas de coût de latence.
    max_tokens: 4500,
    projectId: request.projectId ?? null,
  });
  assertNotTruncated(stopReason, "stratégie");
  try {
    return JSON.parse(stripMarkdownJSON(text)) as CampaignStrategy;
  } catch (e) {
    throw new Error("Failed to parse campaign strategy JSON: " + (e as Error).message);
  }
}

// ÉTAPE 2/3 — Plan de contenu par phase et par canal, à partir de la stratégie. max_tokens 3000.
/** Sous budget de production, la règle de rythme du plan (semaine par semaine) ; sinon null. */
async function rythmeDuPlan(request: CampaignGenerationRequest): Promise<string | null> {
  try {
    const [{ budgetSiActif }, { regleRythmePlan }, { DUREE_JOURS }] = await Promise.all([
      import("./campagne/budget/ecrire-semaine-deps"), import("./campagne/budget/budget"), import("./campagne/phases"),
    ]);
    const budget = await budgetSiActif(request.userId, request.projectId ?? null);
    const jours = (DUREE_JOURS as Record<string, number>)[request.duration] ?? 90;
    return regleRythmePlan(budget, Math.ceil(jours / 7));
  } catch {
    return null; // sans base (tests) ou budget illisible : le plan reste représentatif
  }
}

export async function generateCampaignContent(
  request: CampaignGenerationRequest,
  strategy: CampaignStrategy,
): Promise<GeneratedCampaign["contentPlan"]> {
  const regles = await sectionReglesPour(request.userId, request.projectId ?? null);
  const rythme = await rythmeDuPlan(request);
  const cerveau = await cerveauDuPlan(request);
  const phasesSummary = (strategy.phases || [])
    .map((p) => `- Phase ${p.number} "${p.name}" (${p.duration}): ${p.objective}`).join('\n');
  const channelsSummary = (strategy.channels || [])
    .map((c) => `- ${c.platform} (${c.role}, ${c.frequency}) — formats: ${(c.contentFormat || []).join(' / ')}`).join('\n');

  const prompt = `Generate the CONTENT PLAN for an existing campaign. Only the content plan — no strategy, no tasks.

CAMPAIGN: ${strategy.name} — ${strategy.campaignType}
Core message: ${strategy.coreMessage}
Audience: ${strategy.targetAudience} / ${strategy.audienceSegment}

PHASES:
${phasesSummary}

CHANNELS (respect each channel's declared frequency and formats):
${channelsSummary}
${request.articulation ? `\n${formaterArticulation(request.articulation)}\n` : ''}${regles ? `\n${regles}\n` : ''}${request.preferences?.length ? `\n${formaterPreferences(request.preferences)}\n` : ''}${request.savoir ? `\n${TITRE_SAVOIR}:\n${request.savoir}\n` : ''}${sectionConsigne(request.consigne)}

${rythme ? `\n${rythme}\n` : ''}${cerveau.section ? `\n${cerveau.section}\n` : ''}
CONTENT RULES:
${rythme ? '- Follow the PUBLISHING RHYTHM above exactly: one entry per original piece, every week.' : '- For EACH phase, generate 2-3 representative pieces PER active channel (aim for 10-16 pieces total across the campaign — a representative plan, not every single week).'}
- Each piece must have a DISTINCT angle. No two pieces on the same platform share the same angle.
- Pieces demonstrate the brand's OWN expertise/positioning — never "brand critique" or competitor commentary.
- Keep "copyDirections" to ONE concise sentence.

THE TARGET'S JOURNEY (the pieces form one path, not a list):
- The same person goes through four moments: "decouvre" (first encounters the brand), "reagit" (likes, comments, saves), "ecris" (the brand writes to them privately), "repond" (they answer and hesitate). Set "temps" to the moment each piece serves.
- Order them so each piece prepares the next: first weeks mostly "decouvre", then "reagit" pieces that ask for one easy reaction, then "ecris" pieces that make a private message feel expected, then "repond" pieces that lift the hesitations the replies reveal. Earlier moments never stop completely: new people keep arriving.
- "suite": one sentence, in the language of the account, on what happens next with the people this piece reached (what the next piece or the message picks up from it). Never promise an automatic message: the user approves every message.

Return ONLY this JSON object:
{
  "contentPlan": [
    { "phase": 1, "week": "Week 1", "platform": "linkedin", "format": "carousel", "angle": "Specific hook/angle", "pillar": "Content pillar name", "goal": "visibility|trust|conversion|engagement", "copyDirections": "One sentence on what the copy should say and feel like", "raison": "One sentence: how this piece serves the goal", "temps": "decouvre|reagit|ecris|repond", "suite": "One sentence: what comes next for the people it reached"${cerveau.campagnes.some((c) => c.langue === "en") ? ', "langue": "en (only if allowed, else omit)"' : ''}${cerveau.formes.length ? `, "forme": "${cerveau.formes.join("|")}"` : ''} }
  ]
}`;

  const tendances = await tendancesPourLeContenu(request.userId, request.projectId ?? null, (strategy.channels || []).map((c) => c.platform));
  const { text, stopReason } = await callClaudeDetailed({
    model: CLAUDE_MODELS.smart,
    system: await systemeCampagne(request, "audience"),
    messages: [{ role: 'user', content: prompt + buildCampaignBrandContext(request.brandDna) + (tendances ? `\n\n${tendances}` : "") }],
    max_tokens: rythme ? 11500 : 5800, // plan semaine par semaine (jusqu'à ~30 pièces) / plan représentatif (~10-16) ; le parcours ajoute une phrase par pièce
    projectId: request.projectId ?? null,
  });
  assertNotTruncated(stopReason, "plan de contenu");
  return lirePlanContenu(text, { langues: languesPermises(cerveau.campagnes), formes: cerveau.formes }) as GeneratedCampaign["contentPlan"];
}

/** PURE. La réponse de l'IA en pièces normalisées (cerveau : langue, forme et raison filtrées). */
export function lirePlanContenu(texte: string, opts: { langues: Set<string>; formes: string[] }): PiecePlan[] {
  let parsed: any;
  try {
    parsed = JSON.parse(stripMarkdownJSON(texte));
  } catch (e) {
    throw new Error("Failed to parse campaign content JSON: " + (e as Error).message);
  }
  const brut: unknown[] = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.contentPlan) ? parsed.contentPlan : [];
  return brut.map((p) => normaliserPiece(p, opts)).filter((p): p is PiecePlan => p != null);
}

/** Cerveau, lot 1 : prospection du projet, thème des marques liées, formes du plan validé. Sans base : rien. */
async function cerveauDuPlan(request: CampaignGenerationRequest): Promise<{ campagnes: CampagneProspectionContenu[]; formes: string[]; section: string | null }> {
  try {
    const d = await import("./cerveau/prospection-contenu-deps");
    const projet = request.projectId ?? null;
    const [campagnes, liees, formes] = await Promise.all([
      d.campagnesProspectionDuProjet(request.userId, projet), d.campagnesProspectionLiees(request.userId, projet), d.formesDuProjet(request.userId, projet),
    ]);
    const section = [sectionProspection(campagnes, formes, new Date().toISOString().slice(0, 10)), sectionThemeLie(liees)].filter(Boolean).join("\n\n") || null;
    return { campagnes, formes, section };
  } catch {
    return { campagnes: [], formes: [], section: null }; // sans base (tests) : le plan reste celui d'aujourd'hui
  }
}

// ÉTAPE 3/3 — Tâches opérationnelles distribuées par phase, à partir de la stratégie. max_tokens 2000.
export async function generateCampaignTasks(
  request: CampaignGenerationRequest,
  strategy: CampaignStrategy,
): Promise<GeneratedCampaign["tasks"]> {
  const regles = await sectionReglesPour(request.userId, request.projectId ?? null);
  const phasesSummary = (strategy.phases || [])
    .map((p) => `- Phase ${p.number} "${p.name}" (${p.duration}): ${p.objective} — key actions: ${(p.keyActions || []).join('; ')}`).join('\n');

  const prompt = `Generate the OPERATIONAL TASKS for an existing campaign. Only the tasks — no strategy, no content plan.

CAMPAIGN: ${strategy.name} — ${strategy.campaignType}
Core message: ${strategy.coreMessage}

PHASES:
${phasesSummary}
${request.articulation ? `\n${formaterArticulation(request.articulation)}\n` : ''}${regles ? `\n${regles}\n` : ''}${request.preferences?.length ? `\n${formaterPreferences(request.preferences)}\n` : ''}${request.savoir ? `\n${TITRE_SAVOIR}:\n${request.savoir}\n` : ''}${sectionConsigne(request.consigne)}
TASK RULES:
- Generate 8-15 concrete, executable tasks distributed across the phases (use the phase "number" in each task).
- Executable by a founder working alone or with a small team. No vague "create content" tasks.
- Each task title is a specific action; description is 1-2 sentences on what to do and why it matters in THIS campaign.

Return ONLY this JSON object:
{
  "tasks": [
    { "title": "Specific executable task", "description": "1-2 sentences", "type": "content|outreach|admin|planning", "category": "trust|conversion|engagement|planning", "priority": 1, "estimatedDuration": 60, "taskEnergyType": "deep_work|creative|admin|social|execution", "phase": 1 }
  ]
}`;

  const { text, stopReason } = await callClaudeDetailed({
    model: CLAUDE_MODELS.smart,
    system: await systemeCampagne(request, "utilisatrice"),
    messages: [{ role: 'user', content: prompt + buildCampaignBrandContext(request.brandDna) }],
    max_tokens: 3000, // marge sous 6000 ; 8-15 tâches finissent bien avant
    projectId: request.projectId ?? null,
  });
  assertNotTruncated(stopReason, "tâches");
  try {
    const parsed = JSON.parse(stripMarkdownJSON(text));
    const tasks = (Array.isArray(parsed) ? parsed : parsed.tasks || []) as GeneratedCampaign["tasks"];
    await imposerLangueDuCompte(tasks as any[], request.userId);
    // Pas de dépendances par position ici : la tâche d'un jalon verrouillé est retirée directement.
    await marquerTachesDesJalonsVerrouilles(tasks as any[], request.userId, request.projectId ?? null);
    return tasks.filter((t) => !estPourJalonVerrouille(t));
  } catch (e) {
    throw new Error("Failed to parse campaign tasks JSON: " + (e as Error).message);
  }
}

export interface WeeklyBriefingInput {
  userId: string;
  brandDna: BrandDnaInput;
  projectSummaries: Array<{
    id?: number;
    name: string;
    type: string;
    priorityLevel: string;
    activeGoalTitle?: string;
    activeGoalSuccessMode?: string;
  }>;
  recentCompletedTasks: Array<{ title: string; type: string; category: string; completedAt?: string }>;
  recentIncompleteTasks: Array<{ title: string; type: string; scheduledDate?: string }>;
  activeCampaigns: Array<{ name: string; status: string; startDate?: string; endDate?: string }>;
  operatingProfileSummary?: string;
}

export interface WeeklyBriefingResult {
  strategicFocus: string;
  doingWell: string[];
  risks: string[];
  recommendedMoves: Array<{
    title: string;
    description: string;
    type: string;
    category: string;
    priority: number;
    estimatedDuration: number;
  }>;
  energyNote: string;
}

export async function generateWeeklyBriefing(input: WeeklyBriefingInput): Promise<WeeklyBriefingResult> {
  try {
    const projectId = input.projectSummaries.length > 0 ? input.projectSummaries[0]?.id || null : null;

    const projectBlock = input.projectSummaries.length > 0
      ? input.projectSummaries.map(p =>
        `- ${p.name} (${p.type}, ${p.priorityLevel})${p.activeGoalTitle ? ` — Goal: ${p.activeGoalTitle} (${p.activeGoalSuccessMode})` : ''}`
      ).join('\n')
      : 'No active projects';

    const completedBlock = input.recentCompletedTasks.length > 0
      ? input.recentCompletedTasks.slice(0, 20).map(t => `- [${t.type}/${t.category}] ${t.title}`).join('\n')
      : 'No tasks completed recently';

    const overdueBlock = input.recentIncompleteTasks.length > 0
      ? input.recentIncompleteTasks.slice(0, 10).map(t => `- ${t.title} (scheduled: ${t.scheduledDate || 'unscheduled'})`).join('\n')
      : 'No overdue tasks';

    const campaignBlock = input.activeCampaigns.length > 0
      ? input.activeCampaigns.map(c => `- ${c.name} (${c.status}, ${c.startDate || '?'} → ${c.endDate || '?'})`).join('\n')
      : 'No active campaigns';

    const prompt = `Generate a Weekly Intelligence Briefing — a calm, strategic overview of where this founder stands this week.

ACTIVE PROJECTS:
${projectBlock}

TASKS COMPLETED (last 14 days):
${completedBlock}

OVERDUE / INCOMPLETE TASKS:
${overdueBlock}

ACTIVE CAMPAIGNS:
${campaignBlock}

${input.operatingProfileSummary ? `USER PROFILE: ${input.operatingProfileSummary}` : ''}

RULES:
- Tone: calm, intelligent partner. Not a productivity coach. Not urgent. Not preachy.
- strategicFocus: one clear sentence about the primary leverage point this week
- doingWell: 2-3 specific observations based on the completed task patterns (not generic praise)
- risks: 1-2 specific flags based on gaps in activity, overdue tasks, or campaign timing. If nothing is at risk, say so calmly.
- recommendedMoves: exactly 3 specific, actionable tasks the user should consider adding to their plan. Each must have title, description, type, category, priority (1-3), and estimatedDuration (minutes).
- energyNote: a brief adaptive note (1-2 sentences) that feels human and supportive, not robotic

Return JSON only:
{
  "strategicFocus": "This week, your primary leverage is...",
  "doingWell": ["observation 1", "observation 2"],
  "risks": ["risk flag 1"],
  "recommendedMoves": [
    {
      "title": "Specific action",
      "description": "Why and how",
      "type": "content|outreach|admin|planning",
      "category": "trust|conversion|engagement|planning",
      "priority": 1,
      "estimatedDuration": 45
    }
  ],
  "energyNote": "A brief supportive note..."
}`;

    const raw = await callClaudeWithContext({
      userId: input.userId,
      projectId,
      userMessage: prompt,
      model: CLAUDE_MODELS.smart,
      max_tokens: 3000,
      additionalSystemContext: `You are Naya's strategic intelligence layer. You speak like a brilliant strategic advisor who knows the person deeply — their strengths, their tendencies, and their blind spots. You observe patterns in a founder's work and deliver calm, actionable weekly briefings. Never generic — always grounded in the specific data provided. Always respond with valid JSON only.`,
    });

    const result = JSON.parse(stripMarkdownJSON(raw));
    return {
      strategicFocus: result.strategicFocus || "Focus on your highest-leverage activity this week.",
      doingWell: result.doingWell || [],
      risks: result.risks || [],
      recommendedMoves: (result.recommendedMoves || []).slice(0, 3),
      energyNote: result.energyNote || "",
    };
  } catch (error) {
    throw new Error("Failed to generate weekly briefing: " + (error as Error).message);
  }
}
