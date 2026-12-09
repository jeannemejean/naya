// Lot 2 des campagnes (spec 2026-12-09) : les lectures de la réception, affichées sur la page de la campagne.
import type { LectureCampagne } from "@shared/lecture-campagne";

const estChangement = (c: any): c is LectureCampagne["changements"][number] =>
  c && typeof c.angle === "string" && (c.decision === "adapter" || c.decision === "avancer") && typeof c.pourquoi === "string";

/** La plus récente d'abord ; entrées mal formées écartées. */
export function lecturesAffichees(v: unknown): LectureCampagne[] {
  if (!Array.isArray(v)) return [];
  return v
    .filter((l: any) => l && typeof l.lundi === "string" && /^\d{4}-\d{2}-\d{2}$/.test(l.lundi))
    .map((l: any): LectureCampagne => ({
      lundi: l.lundi, texte: typeof l.texte === "string" ? l.texte : "",
      changements: Array.isArray(l.changements) ? l.changements.filter(estChangement) : [],
      postsLus: Number(l.postsLus) || 0,
      metricool: l.metricool === "illisible" || l.metricool === "non_connecte" ? l.metricool : "ok",
      ...(l.sansRecul ? { sansRecul: true } : {}),
    }))
    .sort((a, b) => b.lundi.localeCompare(a.lundi));
}
