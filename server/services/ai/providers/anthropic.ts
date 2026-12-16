import Anthropic from "@anthropic-ai/sdk";
import type { NayaModelProvider, GenerateInput, GenerateResult, TaskKind } from "../types";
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

export class AnthropicProvider implements NayaModelProvider {
  readonly name = "anthropic";

  supports(task: TaskKind): boolean {
    // Anthropic gère toutes les tâches de génération/raisonnement, pas l'embedding.
    return task !== "embedding";
  }

  async generate(input: GenerateInput, model: string): Promise<GenerateResult> {
    const { system, messages, maxTokens = 1024, temperature, schema } = input;

    const response = await anthropic.messages.create({
      model,
      max_tokens: maxTokens,
      ...(system ? { system } : {}),
      ...(temperature !== undefined ? { temperature } : {}),
      ...(schema ? { output_config: { format: { type: "json_schema" as const, schema } } } : {}),
      messages: messages.map((m) => ({ role: m.role, content: m.content })),
    });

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
