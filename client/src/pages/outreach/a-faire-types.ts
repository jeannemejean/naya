// Réponse de GET /api/prospection/a-faire — reprend server/services/prospection/a-faire.ts : les garder identiques.
import type { EtatListe } from "./filtres-prospects";

export type TypeAFaire = "a_valider" | "linkedin_a_envoyer" | "reponses_a_traiter" | "retenus_sans_validation" | "prets_pour_salve" | "a_preparer";
export interface LigneAFaire { type: TypeAFaire; campagneId: number; campagneNom: string; nombre: number; prospectIds: number[] }
export interface SalveEnCours { campagneId: number; campagneNom: string; salveId: number; parJour: number; enAttente: number; prochainEnvoi: string | null }
export interface AFaire {
  lignes: LigneAFaire[];
  comptes: Record<number, Record<EtatListe, number>>;
  etats: Record<number, EtatListe>;
  salvesEnCours: SalveEnCours[];
  sansCampagne: number;
}
