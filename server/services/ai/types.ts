// Phase 1 — Abstraction du modèle. Interface unique derrière laquelle vivent les
// fournisseurs (Anthropic aujourd'hui, OpenAI en secours, modèle maison demain).
// L'intelligence vit dans la couche Naya, pas chez le fournisseur.

export type TaskKind =
  | "strategic_reasoning" // → modèle "smart" (Sonnet)
  | "pilotage"            // → le plan du jour par l'équipe de chefs de projet (Opus)
  | "edition"             // → L'édito : choisir et écrire les sujets du matin (Opus)
  | "conversation"        // → le compagnon avec ses outils (Sonnet, dernière génération)
  | "fast_generation"     // → modèle "fast" (Haiku)
  | "extraction"          // → modèle dédié extraction (Haiku pour l'instant)
  | "classification"      // → fast
  | "embedding";          // → provider d'embeddings (OpenAI en Phase 1)

/** Une image jointe à un message, annoncée par sa légende (« Story publiée n° 2 »). */
export interface ImageIa {
  mediaType: "image/jpeg" | "image/png" | "image/webp" | "image/gif";
  base64: string;
  legende: string;
}

export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  /** Jointes avant le texte. Seul Anthropic les prend en charge. */
  images?: ImageIa[];
}

export interface GenerateInput {
  system?: string;
  messages: ChatMessage[];
  maxTokens?: number;
  temperature?: number;
  /** JSON Schema de la réponse (sortie structurée). Le texte rendu est alors un JSON conforme. */
  schema?: Record<string, unknown>;
  /** Profondeur de réflexion, pour les modèles qui réfléchissent (famille 5). */
  effort?: "low" | "medium" | "high";
  /** Attente maximale d'une tentative (ms) et nombre de reprises, quand un repli existe. */
  delaiMs?: number;
  reprises?: number;
}

export interface GenerateResult {
  text: string;
  model: string;
  provider: string;
  usage?: { inputTokens: number; outputTokens: number };
  // Raison d'arrêt du modèle. "max_tokens" (Anthropic) / "length" (OpenAI) = réponse TRONQUÉE
  // (le budget de tokens a été atteint) → le texte est incomplet, ne jamais le parser en JSON.
  stopReason?: string;
}

export interface EmbedInput {
  texts: string[];
}

export interface EmbedResult {
  vectors: number[][];
  model: string;
  provider: string;
}

export interface NayaModelProvider {
  readonly name: string; // "anthropic" | "openai" | "naya-local"
  supports(task: TaskKind): boolean;
  generate(input: GenerateInput, model: string): Promise<GenerateResult>;
  embed?(input: EmbedInput, model: string): Promise<EmbedResult>; // optionnel en Phase 1
  // Le streaming reste géré dans l'adaptateur claude.ts en Phase 1 (pas abstrait ici).
}
