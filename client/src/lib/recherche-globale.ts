// La fenêtre « Rechercher » : l'ordre des groupes, le filtre et le clavier.
import type { Task } from "@shared/schema";

export const TYPES_RESULTAT = ["tache", "contenu", "prospect", "reponse", "note", "livrable", "projet", "campagne"] as const;
export type TypeResultat = (typeof TYPES_RESULTAT)[number];
export interface ResultatRecherche {
  type: TypeResultat; id: number; titre: string; extrait: string; projet: string | null;
  jour: string | null; heure?: string | null; fait?: boolean; url: string | null; tache?: Task; texte?: string; score: number;
}
export interface GroupeResultats { type: TypeResultat; resultats: ResultatRecherche[] }

/** Les groupes, le plus pertinent d'abord (son meilleur résultat) ; à égalité, l'ordre de TYPES_RESULTAT. */
export function grouper(resultats: ResultatRecherche[], type: TypeResultat | null = null): GroupeResultats[] {
  return TYPES_RESULTAT.filter((x) => !type || x === type)
    .map((x) => ({ type: x, resultats: resultats.filter((r) => r.type === x) }))
    .filter((g) => g.resultats.length > 0)
    .sort((a, b) => b.resultats[0].score - a.resultats[0].score);
}

export const cleResultat = (r: Pick<ResultatRecherche, "type" | "id">) => `${r.type}-${r.id}`;

/** ↑ / ↓ : d'un résultat à l'autre, sans sortir de la liste. -1 : encore dans le champ. */
export function voisin(index: number, total: number, sens: 1 | -1): number {
  return total === 0 ? -1 : Math.max(0, Math.min(total - 1, index + sens));
}
