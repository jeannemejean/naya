import type { Changement } from "./agent";
import type { QuestionNaya } from "./equipe";
// Accueil « ta journée seule » (spec 2026-12-06-accueil-nouveau-look) : types partagés.
export const CLES_CARTES = [
  "abonnes_gagnes", "reseau_interactions", "reseau_portee", "reseau_publies", "reseau_meilleur_post",
  "taches_semaine", "reprises_semaine", "budget_contenu",
  "prospects_interesses", "taux_reponse", "relances_attente", "rendez_vous",
] as const;
export type CleCarte = typeof CLES_CARTES[number];

export type ChoixAccueil = { cartes: CleCarte[]; favori: { projectId: number; reseau: string } | null };

export const CARTES_PAR_DEFAUT: CleCarte[] = ["abonnes_gagnes", "taches_semaine", "prospects_interesses"];

const estCle = (x: unknown): x is CleCarte => typeof x === "string" && (CLES_CARTES as readonly string[]).includes(x);

export function choixAccueilValide(v: unknown): v is ChoixAccueil {
  if (!v || typeof v !== "object") return false;
  const { cartes, favori } = v as Record<string, unknown>;
  if (!Array.isArray(cartes) || cartes.length !== 3 || !cartes.every(estCle) || new Set(cartes).size !== 3) return false;
  if (favori === null) return true;
  if (!favori || typeof favori !== "object") return false;
  const { projectId, reseau } = favori as Record<string, unknown>;
  return typeof projectId === "number" && Number.isInteger(projectId) && projectId > 0 && typeof reseau === "string" && reseau.trim().length > 0;
}

/** Ce que dit le bouton d'une ligne qui mène ailleurs ; « Répondre » par défaut. */
export type MotLien = "valider" | "choisir" | "confirmer" | "noter";
export type ActionLigne =
  | {
      kind: "proposition"; id: number; outil: string;
      /** Règle proposée (retenir_regle) : sa marque (null = toutes), sa portée et son texte, pour l'afficher telle quelle. */
      projetId?: number | null; portee?: "contenu" | "communaute"; changements?: Changement[];
    }
  | { kind: "profil" } | { kind: "cloture" }
  /** Atelier v2 : une question qui se règle ailleurs (bilan d'un essai). */
  | { kind: "lien"; href: string; mot?: MotLien }
  /** Équipe : ce que Naya doit savoir d'un projet pour bien le mener (une question par jour au plus). */
  | { kind: "repondre"; question: QuestionNaya };
export type LigneNaya = { cle: string; genre: "question" | "geste"; titre: string; raison: string; duree: number; action: ActionLigne };

export type FamilleCarte = "reseaux" | "fonctionnement" | "prospection";
export type Carte = { cle: CleCarte; famille: FamilleCarte; libelle: string; valeur: string; evolution: string | null; teinte: "rose" | "sauge" | "sable"; /** Faites sur prévues, de 0 à 1 : tâches de la semaine seulement. */ part?: number };
export type EntreeCatalogue = { cle: CleCarte; famille: FamilleCarte; libelle: string };
export type FavoriAccueil = { projectId: number; nom: string; reseaux: string[] };
