/**
 * Budget de production d'une semaine (spec 2026-12-04-campagnes-budget-design). PUR.
 * Une SOURCE est un contenu à produire ; une déclinaison (`sourceId`) et un message privé de
 * prospection (`instagram-dm`) n'en sont pas. Le budget est un maximum, jamais une cible.
 */
import { parisTodayString } from "../../../utils/timezone";

export type Budget = { habituel: number; max: number };

const entier = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

export function budgetValide(v: unknown): v is Budget {
  if (!v || typeof v !== "object") return false;
  const { habituel, max } = v as Record<string, unknown>;
  return entier(habituel) && entier(max) && habituel >= 0 && habituel <= max && max <= 7;
}

const JOUR = 86400000;
const plus = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR).toISOString().slice(0, 10);

/** Le lundi de la semaine d'un jour "YYYY-MM-DD". */
export function lundiDe(jour: string): string {
  const iso = (new Date(jour + "T12:00:00Z").getUTCDay() + 6) % 7;
  return plus(jour, -iso);
}

export function estSource(p: { sourceId?: number | null; platform?: string | null }): boolean {
  return p.sourceId == null && (p.platform ?? "").trim().toLowerCase() !== "instagram-dm";
}

/** Nombre de sources prévues dans la semaine qui commence `lundi` (jour de Paris). */
export function sourcesDeLaSemaine(
  posts: { scheduledFor: Date | string | null; sourceId?: number | null; platform?: string | null }[],
  lundi: string,
): number {
  const dimanche = plus(lundi, 6);
  return posts.filter((p) => {
    if (!p.scheduledFor || !estSource(p)) return false;
    const jour = parisTodayString(new Date(p.scheduledFor));
    return jour >= lundi && jour <= dimanche;
  }).length;
}

export function plafondDeLaSemaine(b: Budget, o: { enLancement: boolean; essaiEnCours: boolean }): number {
  return o.enLancement || o.essaiEnCours ? b.max : b.habituel;
}

export type Priorite = "essai" | "prioritaire" | "campagne" | "presence";
/** `enRetard` : un sujet d'une semaine passée ; il n'a que les places que la semaine laisse. */
export interface Demande { cle: string; priorite: Priorite; ordre: number; enRetard?: boolean }

const RANG: Record<Priorite, number> = { essai: 0, prioritaire: 1, campagne: 2, presence: 3 };

/** Les `places` premières demandes : la semaine avant le retard, puis essai > prioritaire > campagne > présence, puis `ordre`. */
export function choisirPieces<D extends Demande>(demandes: D[], places: number): D[] {
  if (places <= 0) return [];
  return [...demandes]
    .sort((a, b) => Number(!!a.enRetard) - Number(!!b.enRetard) || RANG[a.priorite] - RANG[b.priorite] || a.ordre - b.ordre)
    .slice(0, places);
}

/**
 * PURE. La règle de rythme du plan de campagne sous budget : un plan semaine par semaine, avec
 * exactement le nombre d'originaux voulus (Naya les décline elle-même sur les autres réseaux).
 * Sans budget : null, le plan reste « représentatif » comme avant.
 */
export function regleRythmePlan(budget: Budget | null, semaines: number): string | null {
  if (!budget) return null;
  const lancement = budget.max > budget.habituel ? ` (${budget.max} in Week 1 and Week 2, the launch)` : "";
  return [
    "PUBLISHING RHYTHM (set by the user — it overrides the channel frequencies above):",
    `- Cover EVERY week from Week 1 to Week ${semaines}: exactly ${budget.habituel} ORIGINAL pieces per week${lancement}.`,
    "- Originals go on publishing networks only (Instagram, LinkedIn, Facebook, TikTok…), alternating between them over the weeks.",
    "- Do NOT add repurposing or adaptation pieces: Naya automatically adapts each original to the other networks.",
    "- Do NOT put prospection messages (email, direct message, proposals) in the content plan: they live in the prospection pipeline.",
  ].join("\n");
}
