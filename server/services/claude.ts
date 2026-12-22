// Adaptateur fin — l'intérieur du moteur IA vit désormais dans `./ai/` (providers,
// routeur, registre, journal). Les signatures publiques exportées ici sont
// STRICTEMENT inchangées : aucun site d'appel ne doit être modifié.

import { sectionReglesPour } from "./regles/contexte";
import type { Response } from "express";
import type Anthropic from "@anthropic-ai/sdk";
import { NAYA_SYSTEM_VOICE } from "../naya-voice";
import { buildNayaContext } from "./naya-context";
import type { Language } from "@shared/language";
import { coutReponseClaude, recordSpend, estimateClaudeCostEur } from "./usage";
import { route } from "./ai/router";
import { registry } from "./ai/registry";
import { logInvocation } from "./ai/invocation-log";
import { anthropic, delaiReponse } from "./ai/providers/anthropic";
import { autreModelePossible, modeleInterdit, sansReflexion } from "./ai/modeles";
import type { ImageIa, TaskKind } from "./ai/types";

// Client Anthropic ré-exporté (compat : certains modules historiques peuvent l'importer).
export { anthropic };

// Modèles dérivés du routeur (valeurs inchangées). Changer la politique dans
// router.ts change automatiquement ce que les sites d'appel utilisent.
export const CLAUDE_MODELS = {
  fast: route("fast_generation").model,        // "claude-haiku-4-5-20251001"
  smart: route("strategic_reasoning").model,   // "claude-sonnet-4-6"
};

export const NAYA_VOICE = NAYA_SYSTEM_VOICE;

/**
 * Voix quand Naya écrit AU NOM de l'utilisatrice à quelqu'un qui ne la connaît pas
 * (prospection). Remplace NAYA_SYSTEM_VOICE, faite pour parler à l'utilisatrice (« tu »).
 */
export const VOIX_TIERS = `Tu écris AU NOM de l'utilisatrice décrite ci-dessous, à une personne qui ne la connaît pas. Ce n'est pas Naya qui parle : c'est elle, avec sa voix, comme elle l'écrirait elle-même en quelques minutes. Tu ne mentionnes jamais Naya ni une IA.`;

/**
 * Voix quand Naya écrit une PUBLICATION de la marque, lue par son audience (post, carrousel,
 * script, légende). Remplace NAYA_SYSTEM_VOICE, faite pour parler à l'utilisatrice : un post
 * écrit par « Naya qui te parle » sortait en « tu » adressé à la fondatrice (audit du 14 oct.).
 */
export const VOIX_MARQUE = `Tu écris une publication de la marque décrite ci-dessous, destinée à son audience. Ce n'est pas Naya qui parle et tu ne t'adresses jamais à l'utilisatrice : c'est la marque qui s'adresse à ses clients et à sa communauté, dans sa voix à elle (ton, vocabulaire, façon de tutoyer ou de vouvoyer, d'après son identité et ses préférences ci-dessous). Tu ne mentionnes jamais Naya ni une IA.`;

export type Destinataire = "utilisatrice" | "tiers" | "audience";

/** PURE : system prompt selon le destinataire. */
export function systemPromptPour(destinataire: Destinataire, contexte: string, extra: string): string {
  const voix = destinataire === "tiers" ? VOIX_TIERS : destinataire === "audience" ? VOIX_MARQUE : NAYA_SYSTEM_VOICE;
  return `${voix}\n\n${contexte}${extra ? `\n\n${extra}` : ""}`;
}

/**
 * Call Claude with full Naya context automatically injected.
 * Garde-fou : injecte toujours NAYA_SYSTEM_VOICE + buildNayaContext() dans le system.
 */
export async function callClaudeWithContext(options: {
  userId: string;
  projectId?: number | null;
  userMessage: string;
  model?: string;
  max_tokens?: number;
  temperature?: number;
  additionalSystemContext?: string;
  /**
   * `tiers` : rédaction au nom de l'utilisatrice pour un inconnu (prospection).
   * `audience` : publication de la marque pour son public (posts). Les deux reçoivent le
   * contexte réduit de buildNayaContext (ni énergie, ni objectifs, ni consignes de tâches).
   */
  destinataire?: Destinataire;
  /** Langue du message à un tiers (campagne de prospection) : remplace la langue de travail du compte. */
  langueMessage?: Language | null;
  /** Sujet de la décision, pour retrouver les bons souvenirs. Absent : tout le message (un long
   *  gabarit y noie le sujet et ramène n'importe quoi). */
  focus?: string;
  /** Plan du jour : un modèle qui réfléchit, et le modèle d'avant si sa réponse ne convient pas. */
  pilotage?: Pilotage;
}): Promise<string> {
  const {
    userId,
    projectId,
    userMessage,
    model = CLAUDE_MODELS.smart,
    max_tokens = 4096,
    temperature,
    additionalSystemContext = "",
    destinataire = "utilisatrice",
  } = options;

  // Build complete Naya context. Le userMessage sert de focusText (Phase 2) pour
  // récupérer la mémoire pertinente à la décision en cours.
  const nayaContext = await buildNayaContext(userId, projectId, options.focus ?? userMessage, {
    destinataire, ...(options.langueMessage ? { langueMessage: options.langueMessage } : {}),
  });

  // Assemble system prompt with voice + context + optional additional context
  // Naya t'écoute (spec 2026-12-06) : un post de la marque applique toutes ses règles actives.
  const regles = destinataire === "audience" ? await sectionReglesPour(userId, projectId ?? null) : "";
  const systemPrompt = systemPromptPour(destinataire, nayaContext, [additionalSystemContext, regles].filter((x) => x && x.trim()).join("\n\n"));

  if (options.pilotage) {
    const texte = await piloter(options.pilotage, { system: systemPrompt, userMessage, userId, projectId });
    if (texte !== null) return texte;
  }

  return callClaude({
    model,
    system: systemPrompt,
    messages: [{ role: "user", content: userMessage }],
    max_tokens,
    temperature,
    userId, // imputation du coût à l'utilisateur
    projectId, // pour la triangulation par marque dans le journal
    taskKind: model === CLAUDE_MODELS.fast ? "fast_generation" : "strategic_reasoning",
  });
}

/** `enDirect` : quelqu'un attend devant l'écran. On passe plus vite au modèle rapide si celui-ci tarde. */
interface Pilotage { effort: "low" | "medium" | "high"; max_tokens: number; valide?: (texte: string) => boolean; enDirect?: boolean }

/** Le modèle de pilotage, ou null (panne, refus, réponse coupée ou illisible) : l'appelant reprend le modèle d'avant. */
async function piloter(
  p: Pilotage,
  e: { system: string; userMessage: string; userId: string; projectId?: number | null },
): Promise<string | null> {
  try {
    const { text, stopReason } = await callClaudeDetailed({
      model: route("pilotage").model, taskKind: "pilotage", effort: p.effort, max_tokens: p.max_tokens,
      system: e.system, messages: [{ role: "user", content: e.userMessage }], userId: e.userId, projectId: e.projectId,
      // Un repli existe : mieux vaut y passer que faire attendre quatre reprises.
      delaiMs: p.enDirect ? 80_000 : 180_000, reprises: p.enDirect ? 0 : 1,
    });
    if (stopReason !== "refusal" && stopReason !== "max_tokens" && text.trim() && (p.valide?.(text) ?? true)) return text;
    console.warn(`[ia] pilotage inutilisable (${stopReason ?? "?"}), modèle d'avant`);
  } catch (err: any) {
    console.warn("[ia] pilotage en échec, modèle d'avant :", err?.message ?? err);
  }
  return null;
}

interface CallClaudeOptions {
  model?: string;
  system?: string;
  messages: Array<{ role: "user" | "assistant" | "system"; content: string; images?: ImageIa[] }>;
  max_tokens?: number;
  temperature?: number;
  userId?: string; // si fourni, le coût (tokens) est imputé à cet utilisateur
  // Champs internes optionnels (rétro-compatibles, défaut = comportement historique) :
  taskKind?: TaskKind;          // intention métier (sinon dérivée du modèle)
  projectId?: number | null;    // marque concernée (journalisation)
  schema?: Record<string, unknown>; // JSON Schema → sortie structurée
  effort?: "low" | "medium" | "high"; // profondeur de réflexion (modèles de la famille 5)
  delaiMs?: number; reprises?: number; // attente bornée quand l'appelant a un repli
}

// Variante qui expose la RAISON D'ARRÊT (stopReason) en plus du texte — indispensable pour
// détecter une réponse tronquée (max_tokens) AVANT tout JSON.parse. Voir assertNotTruncated().
export async function callClaudeDetailed(options: CallClaudeOptions): Promise<{ text: string; stopReason?: string; coutEur: number }> {
  const { model = CLAUDE_MODELS.fast, messages, max_tokens = 1024, system, temperature, userId, projectId } = options;

  const systemMsg = system ?? messages.find((m) => m.role === "system")?.content;
  const chatMessages = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content, ...(m.images?.length ? { images: m.images } : {}) }));

  const taskKind: TaskKind = options.taskKind ?? (model === CLAUDE_MODELS.fast ? "fast_generation" : "strategic_reasoning");
  // Le routeur choisit le PROVIDER ; le modèle explicite passé par l'appelant est honoré.
  const provider = registry.get(route(taskKind).provider);

  const started = Date.now();
  const result = await provider.generate(
    { system: systemMsg, messages: chatMessages, maxTokens: max_tokens, temperature, schema: options.schema, effort: options.effort, delaiMs: options.delaiMs, reprises: options.reprises },
    model,
  );
  const latencyMs = Date.now() - started;
  // Réponse coupée : la plupart des appelants ne lisent que le texte. Sans cette ligne, un texte
  // qui s'arrête au milieu d'une phrase ne laissait aucune trace.
  if (result.stopReason === "max_tokens") console.warn(`[ia] réponse coupée à ${max_tokens} tokens (${taskKind}, ${model})`);

  // Imputation du coût IA (garde-fou plafond) — comportement IDENTIQUE à avant.
  let costEur: number | undefined;
  if (result.usage) {
    costEur = estimateClaudeCostEur(result.model, result.usage.inputTokens, result.usage.outputTokens);
    if (userId) recordSpend(userId, costEur).catch(() => {});
  }

  // Journalisation best-effort (ne bloque jamais l'appel).
  logInvocation({
    userId,
    projectId,
    taskKind,
    provider: result.provider,
    model: result.model,
    systemPrompt: systemMsg,
    userMessage: [...chatMessages].reverse().find((m) => m.role === "user")?.content,
    output: result.text,
    inputTokens: result.usage?.inputTokens,
    outputTokens: result.usage?.outputTokens,
    latencyMs,
    costEur,
  });

  return { text: result.text, stopReason: result.stopReason, coutEur: costEur ?? 0 };
}

/**
 * Un appel Claude AVEC OUTILS (agent omniscient). Claude uniquement, modèle choisi par le
 * routeur (`conversation`, et `strategic_reasoning` en repli). Un seul appel : la boucle d'outils vit dans
 * services/agent/boucle.ts. Journalisé (logInvocation) et compté (recordSpend) comme
 * callClaudeDetailed. `tool_choice: {type: "none"}` sert au dernier appel de la boucle :
 * les outils restent déclarés (l'historique contient des tool_use), mais le modèle ne peut
 * plus en appeler.
 */
export async function appelerClaudeAvecOutils(opts: OptionsOutils): Promise<Anthropic.Message> {
  const actuel = route("conversation"), avant = route("strategic_reasoning");
  if (actuel.model !== avant.model && Date.now() >= conversationFermeeJusqua) {
    try {
      const reponse = await unAppelAvecOutils(opts, { ...actuel, taskKind: "conversation", effort: "medium" });
      if (reponse.stop_reason !== "refusal") return reponse;
      console.warn("[ia] conversation refusée par le modèle, modèle d'avant");
    } catch (e: any) {
      if (modeleInterdit(e)) conversationFermeeJusqua = Date.now() + 3_600_000;
      if (!autreModelePossible(e)) throw e;
      console.warn("[ia] conversation en échec, modèle d'avant :", e?.message ?? e);
    }
  }
  return unAppelAvecOutils({ ...opts, messages: sansReflexion(opts.messages) }, { ...avant, taskKind: "strategic_reasoning" });
}

type OptionsOutils = {
  userId: string;
  projectId?: number;
  system: string;
  messages: Anthropic.MessageParam[];
  tools: Anthropic.Tool[];
  max_tokens?: number;
  tool_choice?: Anthropic.ToolChoice;
};
// Clé sans accès au modèle de conversation : on ne le redemande pas à chaque message.
let conversationFermeeJusqua = 0;
// La réflexion compte dans la longueur permise : place en plus, pour que la réponse reste entière.
const PLACE_REFLEXION = 8000;

async function unAppelAvecOutils(
  opts: OptionsOutils, m: { provider: string; model: string; taskKind: TaskKind; effort?: "low" | "medium" | "high" },
): Promise<Anthropic.Message> {
  const { provider, model, taskKind } = m;
  const longueur = (opts.max_tokens ?? 4096) + (m.effort ? PLACE_REFLEXION : 0);
  const started = Date.now();

  // Ce qu'on journalise côté entrée : le dernier message de l'utilisatrice (texte ou
  // résultats d'outils).
  const dernier = opts.messages[opts.messages.length - 1];
  const userMessage = !dernier ? undefined
    : typeof dernier.content === "string" ? dernier.content
    : JSON.stringify(dernier.content).slice(0, 4000);

  let reponse: Anthropic.Message;
  try {
    reponse = await anthropic.messages.create({
      model,
      max_tokens: longueur,
      ...(m.effort ? { output_config: { effort: m.effort } } : {}),
      // Cache de prompt : les consignes (et, avant elles, les outils) sont identiques d'un
      // appel à l'autre de la boucle (jusqu'à 10 par message) : un point de cache ici les
      // fait relire au tarif « cache » au lieu de les refacturer à chaque tour.
      system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
      messages: opts.messages,
      ...(opts.tools.length > 0 ? { tools: opts.tools } : {}),
      ...(opts.tool_choice ? { tool_choice: opts.tool_choice } : {}),
    }, { timeout: delaiReponse(longueur) });
  } catch (e: any) {
    // Un appel en échec (surcharge, délai, réseau) est journalisé aussi : la table n'a pas de
    // colonne de statut, l'échec se lit dans `output` (« [erreur] … ») et zéro token / coût.
    logInvocation({
      userId: opts.userId,
      projectId: opts.projectId ?? null,
      taskKind,
      provider,
      model,
      systemPrompt: opts.system,
      userMessage,
      output: `[erreur] ${e?.status ? `${e.status} ` : ""}${e?.message ?? String(e)}`.slice(0, 2000),
      inputTokens: 0,
      outputTokens: 0,
      latencyMs: Date.now() - started,
      costEur: 0,
    });
    throw e;
  }
  const latencyMs = Date.now() - started;

  const { entree: inputTokens, sortie: outputTokens, eur: costEur } = coutReponseClaude(model, reponse.usage);
  recordSpend(opts.userId, costEur).catch(() => {});

  // La sortie journalisée : texte + noms des outils demandés.
  const output = reponse.content
    .map((b) => (b.type === "text" ? b.text : b.type === "tool_use" ? `[outil ${b.name} ${JSON.stringify(b.input)}]` : ""))
    .filter(Boolean)
    .join("\n");

  logInvocation({
    userId: opts.userId,
    projectId: opts.projectId ?? null,
    taskKind,
    provider,
    model,
    systemPrompt: opts.system,
    userMessage,
    output,
    inputTokens,
    outputTokens,
    latencyMs,
    costEur,
  });

  return reponse;
}

// Wrapper rétro-compatible : renvoie uniquement le texte (comportement historique).
export async function callClaude(options: CallClaudeOptions): Promise<string> {
  return (await callClaudeDetailed(options)).text;
}

// Garde-fou anti-troncature : une réponse coupée (max_tokens / length) est un JSON incomplet
// qu'on ne DOIT jamais parser. On lève une erreur explicite (étape nommée) à la place.
export function assertNotTruncated(stopReason: string | undefined, step: string): void {
  if (stopReason === "max_tokens" || stopReason === "length") {
    throw new Error(`CAMPAIGN_TRUNCATED: l'étape « ${step} » a dépassé son budget de tokens (réponse coupée). Réessaie.`);
  }
}

export async function streamClaude(options: {
  model?: string;
  system?: string;
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  max_tokens?: number;
  res: Response;
  // Phase 2 — fix du trou Phase 1 : attribution des appels streamés au corpus.
  userId?: string;
  projectId?: number | null;
}): Promise<void> {
  const { model = CLAUDE_MODELS.smart, messages, max_tokens = 8192, system, res, userId, projectId } = options;

  const systemMsg = system ?? messages.find((m) => m.role === "system")?.content;
  const chatMessages = messages
    .filter((m) => m.role !== "system")
    .map((m) => ({ role: m.role as "user" | "assistant", content: m.content }));

  const started = Date.now();

  return new Promise((resolve, reject) => {
    anthropic.messages
      .stream({
        model,
        max_tokens,
        ...(systemMsg ? { system: systemMsg } : {}),
        messages: chatMessages,
      })
      .on("text", (text) => {
        res.write(`data: ${JSON.stringify({ content: text })}\n\n`);
      })
      .on("finalMessage", (msg) => {
        // Journalisation best-effort du message final, AVEC userId/projectId (Phase 2).
        try {
          const cout = coutReponseClaude(model, msg?.usage);
          if (userId) recordSpend(userId, cout.eur).catch(() => {});
          const output = (msg?.content || [])
            .filter((b: any) => b.type === "text")
            .map((b: any) => b.text)
            .join("");
          logInvocation({
            userId,
            projectId,
            taskKind: model === CLAUDE_MODELS.fast ? "fast_generation" : "strategic_reasoning",
            provider: "anthropic",
            model,
            systemPrompt: systemMsg,
            userMessage: [...chatMessages].reverse().find((m) => m.role === "user")?.content,
            output,
            inputTokens: cout.entree,
            outputTokens: cout.sortie,
            latencyMs: Date.now() - started,
            costEur: cout.eur,
          });
        } catch { /* best-effort */ }
        res.write("data: [DONE]\n\n");
        res.end();
        resolve();
      })
      .on("error", (err) => {
        console.error("Claude stream error:", err);
        if (!res.headersSent) res.status(500).json({ error: "Stream error" });
        else res.end();
        reject(err);
      });
  });
}
