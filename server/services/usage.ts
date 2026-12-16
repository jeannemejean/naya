/**
 * Compteur de dépense IA par utilisateur + plafond.
 * Mesure le coût des appels Claude (tokens) et du scraping Bright Data (par requête),
 * accumule par utilisateur, et bloque l'IA au-delà du plafond.
 */

import { db } from "../db";
import { userPreferences, users } from "@shared/schema";
import { eq, sql } from "drizzle-orm";

export const AI_BUDGET_EUR = 2;
const USD_TO_EUR = 0.92;

// Prix Claude approximatifs (USD / million de tokens) — garde-fou, pas comptabilité exacte.
// `relu` : part du tarif d'entrée payée pour relire le cache (0,1 par défaut).
const CLAUDE_PRICES: Record<string, { in: number; out: number; relu?: number }> = {
  "claude-haiku-4-5-20251001": { in: 1, out: 5 },
  "claude-sonnet-4-6": { in: 3, out: 15 },
  "claude-opus-5-5": { in: 4, out: 20, relu: 0.05 },
  "claude-sonnet-5-5": { in: 2, out: 10, relu: 0.05 },
};
const DEFAULT_PRICE = { in: 3, out: 15 };

export function estimateClaudeCostEur(model: string, inputTokens: number, outputTokens: number): number {
  const p = CLAUDE_PRICES[model] || DEFAULT_PRICE;
  const usd = (inputTokens / 1e6) * p.in + (outputTokens / 1e6) * p.out;
  return usd * USD_TO_EUR;
}

type UsageAnthropic = { input_tokens?: number | null; output_tokens?: number | null; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null };

/**
 * Coût et tokens d'entrée d'une réponse Anthropic, cache compris : `input_tokens` n'est que le reste
 * HORS cache. Écrire dans le cache coûte 1,25 fois le tarif d'entrée, le relire 0,1 fois.
 */
export function coutReponseClaude(model: string, u: UsageAnthropic | null | undefined): { entree: number; sortie: number; eur: number } {
  const [neuf, ecrit, relu, sortie] = [u?.input_tokens ?? 0, u?.cache_creation_input_tokens ?? 0, u?.cache_read_input_tokens ?? 0, u?.output_tokens ?? 0];
  return { entree: neuf + ecrit + relu, sortie, eur: estimateClaudeCostEur(model, neuf + ecrit * 1.25 + relu * (CLAUDE_PRICES[model]?.relu ?? 0.1), sortie) };
}

// Bright Data SERP API : ~$1.50 / 1000 requêtes.
export const SERP_COST_EUR = (1.5 / 1000) * USD_TO_EUR;
// Bright Data Web Unlocker (lecture d'une page) : même ordre de prix que la SERP API.
export const SCRAPE_COST_EUR = (1.5 / 1000) * USD_TO_EUR;
// Une réponse d'IA avec recherche web (veille GEO) : estimation prudente (outil de recherche + tokens).
export const GEO_COST_EUR = 0.03;

/** Mois courant au format "YYYY-MM" (UTC). Sert au reset mensuel automatique. */
function currentPeriod(): string {
  return new Date().toISOString().slice(0, 7);
}

/**
 * Ajoute une dépense (EUR) au compteur du MOIS COURANT de l'utilisateur (atomique).
 * Reset mensuel automatique : si le compteur date d'un mois antérieur, il repart de zéro.
 */
export async function recordSpend(userId: string, eur: number): Promise<void> {
  if (!userId || !(eur > 0)) return;
  const period = currentPeriod();
  try {
    await db.insert(userPreferences)
      .values({ userId, aiSpendEur: eur, aiSpendPeriod: period })
      .onConflictDoUpdate({
        target: userPreferences.userId,
        set: {
          aiSpendEur: sql`CASE WHEN ${userPreferences.aiSpendPeriod} = ${period} THEN ${userPreferences.aiSpendEur} + ${eur} ELSE ${eur} END`,
          aiSpendPeriod: period,
        },
      });
  } catch (e: any) {
    console.error("[usage] recordSpend:", e.message);
  }
}

/** Dépense du mois courant. Renvoie 0 si le compteur stocké date d'un mois antérieur (reset auto). */
export async function getSpend(userId: string): Promise<number> {
  const [p] = await db.select({ s: userPreferences.aiSpendEur, period: userPreferences.aiSpendPeriod })
    .from(userPreferences).where(eq(userPreferences.userId, userId));
  if (!p) return 0;
  if (p.period !== currentPeriod()) return 0; // nouveau mois → compteur logiquement remis à zéro
  return p.s ?? 0;
}

/** Vrai si l'utilisateur a dépassé le plafond IA (l'owner n'est jamais bloqué). */
export async function isAiBlocked(userId: string): Promise<boolean> {
  const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
  if (u?.role === "owner") return false;
  return (await getSpend(userId)) >= AI_BUDGET_EUR;
}

/**
 * Le modèle de pilotage coûte environ six fois le modèle rapide : avec le plafond de 2 € par mois, il
 * viderait le budget d'un compte en quelques jours. Réservé au compte propriétaire, non plafonné.
 */
export async function pilotageOuvertA(userId: string): Promise<boolean> {
  try {
    const [u] = await db.select({ role: users.role }).from(users).where(eq(users.id, userId));
    return u?.role === "owner";
  } catch { return false; }
}

/** Erreur typée levée quand le plafond est atteint. */
export class AiBudgetError extends Error {
  constructor() {
    super("ai_budget_exceeded");
    this.name = "AiBudgetError";
  }
}
