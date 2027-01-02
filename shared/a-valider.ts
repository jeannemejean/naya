// Ce qui attend le oui de Jeanne, réuni pour le compagnon (spec 2027-01-02-compagnon-a-valider).
import type { ReelVue } from "./edition";
import type { GenreMedia } from "./programmation";

export type GenreAValider = "reel" | "post" | "prospect";
/** `depart` : ISO, ou null si rien n'est daté (un prospect attend la prochaine salve). */
interface Commun { id: number; depart: string | null }
export interface ReelAValider extends Commun { genre: "reel"; sujetId: number; sujet: string; reel: ReelVue }
/** Par où part un post validé. `brouillon` : il arrive dans Metricool sans partir seul ; `a_la_main` : une tâche « Publier » l'attend ; `client` : il attend l'accord du client. */
export type SortiePost = "seul" | "brouillon" | "a_la_main" | "client";
export interface PostAValider extends Commun {
  genre: "post"; titre: string; texte: string; reseau: string; format: string | null; projet: string | null;
  medias: { id: number; url: string; genre: GenreMedia }[]; couverture: string | null; sortie: SortiePost;
}
export interface ProspectAValider extends Commun { genre: "prospect"; nom: string; entreprise: string | null; poste: string | null; campagne: string }
export type ElementAValider = ReelAValider | PostAValider | ProspectAValider;

export type PartieAValider = "reels" | "posts" | "prospects";
export interface AValiderVue {
  /** Le plus urgent d'abord. */
  aVoir: ElementAValider[];
  /** Messages de prospection qui attendent derrière ceux de `aVoir`. */
  prospectsEnPlus: number;
  /** Déjà acceptés, pas encore partis : chacun peut s'annuler. */
  partent: ElementAValider[];
  /** Acceptés mais pas partis : le réseau ou Metricool a refusé. */
  bloques: (PostAValider & { raison: string })[];
  /** Les vidéos que Claude refait à sa demande. */
  refaits: ReelAValider[];
  /** Quand Claude prendra un changement demandé maintenant, ISO ; null sans les Reels. */
  passageDemande: string | null;
  /** Faux : un Reel accepté arrive en brouillon dans Metricool, sans partir seul. */
  reelsDirects: boolean;
  /** Ce qui n'a pas pu être lu : l'écran le dit au lieu d'afficher « rien ne t'attend ». */
  pannes: PartieAValider[];
}
