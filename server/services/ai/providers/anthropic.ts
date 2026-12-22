import Anthropic from "@anthropic-ai/sdk";
import type { ChatMessage, NayaModelProvider, GenerateInput, GenerateResult, TaskKind } from "../types";
import { accepteTemperature } from "../modeles";
import { fetchCorpsSain } from "../texte-sain";

// Client Anthropic partagé (clé lue depuis l'env uniquement).
export const anthropic = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
  fetch: fetchCorpsSain(),
  // 2 tentatives par défaut ne couvrent pas une surcharge de quelques secondes (429, 529) : le
  // travail était alors perdu. 4 reprises, attente croissante gérée par le SDK (≈ 8 s au plus,
  // ou le délai demandé par l'API).
  maxRetries: 4,
});

/**
 * Délai d'UNE tentative (ms), selon la longueur demandée. Par défaut le SDK attend 10 minutes, quatre
 * reprises en plus : une connexion muette bloquait un geste (ou le passage du matin) près d'une heure.
 * 90 s, plus 25 ms par token demandé (deux fois le temps d'une génération lente), 10 min au plus.
 */
export const delaiReponse = (maxTokens: number): number => Math.min(600_000, 90_000 + maxTokens * 25);

/** PURE : un message tel quel, ou ses images (chacune après sa légende) suivies du texte. */
export function contenuMessage(m: ChatMessage): Anthropic.MessageParam["content"] {
  if (!m.images?.length) return m.content;
  return [
    ...m.images.flatMap((i): Anthropic.ContentBlockParam[] => [
      { type: "text", text: i.legende },
      { type: "image", source: { type: "base64", media_type: i.mediaType, data: i.base64 } },
    ]),
    { type: "text", text: m.content },
  ];
}

export class AnthropicProvider implements NayaModelProvider {
  readonly name = "anthropic";

  supports(task: TaskKind): boolean {
    // Anthropic gère toutes les tâches de génération/raisonnement, pas l'embedding.
    return task !== "embedding";
  }

  async generate(input: GenerateInput, model: string): Promise<GenerateResult> {
    const { system, messages, maxTokens = 1024, temperature, schema, effort } = input;

    const response = await anthropic.messages.create({
      model,
      max_tokens: maxTokens,
      ...(system ? { system } : {}),
      ...(temperature !== undefined && accepteTemperature(model) ? { temperature } : {}),
      ...(schema || effort ? { output_config: { ...(schema ? { format: { type: "json_schema" as const, schema } } : {}), ...(effort ? { effort } : {}) } } : {}),
      messages: messages.map((m) => ({ role: m.role, content: contenuMessage(m) })),
    }, { timeout: input.delaiMs ?? delaiReponse(maxTokens), ...(input.reprises !== undefined ? { maxRetries: input.reprises } : {}) });

    const text = response.content
      .filter((block): block is Anthropic.TextBlock => block.type === "text")
      .map((block) => block.text)
      .join("");

    return {
      text,
      model,
      provider: this.name,
      usage: response.usage
        ? { inputTokens: response.usage.input_tokens || 0, outputTokens: response.usage.output_tokens || 0 }
        : undefined,
      stopReason: response.stop_reason ?? undefined, // "max_tokens" = tronqué
    };
  }
}
