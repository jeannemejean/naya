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
export interface Demande { cle: string; priorite: Priorite; ordre: number }

const RANG: Record<Priorite, number> = { essai: 0, prioritaire: 1, campagne: 2, presence: 3 };

/** Les `places` premières demandes : essai > prioritaire > campagne > présence, puis `ordre`. */
export function choisirPieces<D extends Demande>(demandes: D[], places: number): D[] {
  if (places <= 0) return [];
  return [...demandes]
    .sort((a, b) => RANG[a.priorite] - RANG[b.priorite] || a.ordre - b.ordre)
    .slice(0, places);
}
