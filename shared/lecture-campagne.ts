// Lot 2 des campagnes (spec 2026-12-09) : ce que Naya a retenu de la réception avant d'écrire une semaine.
export type DecisionPiece = "adapter" | "avancer";

export interface LectureCampagne {
  /** Lundi de la semaine écrite après cette lecture. */
  lundi: string;
  /** 2 ou 3 phrases ; vide quand il n'y avait pas assez de recul. */
  texte: string;
  /** Pièces retouchées : leur sujet final et la raison citant le signal. */
  changements: { angle: string; decision: DecisionPiece; pourquoi: string }[];
  /** Posts publiés lus avec au moins un signal ; et l'état des chiffres Metricool. */
  postsLus: number;
  metricool: "ok" | "illisible" | "non_connecte";
  /** Pas assez de posts mesurés : rien n'a été retouché. */
  sansRecul?: boolean;
}

export const LECTURES_GARDEES = 12;
