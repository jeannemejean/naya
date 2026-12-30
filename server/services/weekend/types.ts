// Types du week-end décidé le vendredi : ce que le service demande (base, agenda, horloge) et rend.
import type { ProfilViePerso } from "@shared/vie-perso";
import type { apprentissage, Carte, Instant, Reponse, Statut, Weekend } from "@shared/weekend";
import type { Occupes, TachePlacee } from "../vie-perso/placement";

export interface TacheWeekend { id: number; cle: "principal" | "courses"; jour: string; heure: string; duree: number; completed: boolean; archivee: boolean; titre: string }
export type Moment = { jour: string; heure: string };

/** Ce que la ligne doit encore porter pour être écrite. Absent : pas de condition. `reponse: null` : aucune réponse. */
export interface Attendu { reponse?: Reponse | null; decision?: string }

export interface DepsWeekend {
  lire(userId: string, samedi: string): Promise<Weekend | null>;
  /** Les `n` week-ends décidés d'avant `avant` (exclu), du plus récent au plus ancien. */
  passes(userId: string, avant: string, n: number): Promise<Weekend[]>;
  creerSiAbsent(userId: string, samedi: string): Promise<Weekend>;
  /**
   * Écrit seulement si le statut est encore l'un de `depuis` ; faux sinon. `modif.detail` est FUSIONNÉ
   * clé par clé (une clé à `undefined` est retirée) : une recette écrite en fond n'est jamais écrasée.
   */
  ecrire(userId: string, samedi: string, depuis: Statut[], modif: Partial<Weekend>, si?: Attendu): Promise<boolean>;
  /** Les tâches de cette décision seulement (`detail.decision`). */
  taches(userId: string, samedi: string, decision: string): Promise<TacheWeekend[]>;
  creerTaches(userId: string, samedi: string, decision: string, t: TachePlacee[], projectId: number | null): Promise<number>;
  /** Supprime les tâches NON FAITES de cette décision (toutes, ou ces clés). */
  retirerTaches(userId: string, samedi: string, decision: string, cles?: string[]): Promise<number>;
  cocher(userId: string, tacheId: number, fait: boolean): Promise<void>;
  /** Coche ou décoche UN article en une seule requête. */
  basculerCourse(userId: string, samedi: string, index: number, coche: boolean): Promise<boolean>;
  /** Plages occupées ; un jour de vacances est entièrement pris. */
  occupes(userId: string, de: string, a: string): Promise<Occupes>;
  /** Les prochaines courses du plan de repas, non faites, entre ces jours. */
  coursesDeRepas(userId: string, de: string, a: string): Promise<Moment | null>;
  /** Samedi et dimanche, moins les vacances. */
  joursLibres(userId: string, samedi: string): Promise<string[]>;
  aPublierALaMain(userId: string, samedi: string): Promise<Moment[]>;
  profil(userId: string): Promise<ProfilViePerso>;
  projetCuisine(userId: string): number | null;
  maintenant(): Instant;
}

export type Erreur = "introuvable" | "trop_tard" | "invalide" | "prise" | "passee";
export type Issue = { ok: true } | { ok: false; erreur: Erreur; proposition?: Moment | null };
export type Geste = "pas_maintenant" | "pas_cette_fois" | "changer" | "annuler" | "flemme";
/** Ce que « annuler » doit défaire : un second appui ne défait pas le geste d'avant. */
export type CibleAnnuler = "reponse" | "statut" | "flemme";
export interface VueWeekend {
  carte: Carte; weekend: Weekend | null; joursLibres: string[]; derniersBouger: string[];
  rappel: ReturnType<typeof apprentissage>["rappel"]; flemmeDabord: boolean;
  /** Rempli seulement après « Ne rien faire, exprès » : la seule carte qui le dit. */
  aPublier: Moment[];
  courses: Moment | null; projetCuisine: number | null;
  /** « Changer d'avis » serait accepté à cet instant. */
  peutChanger: boolean;
  /** Le jour à Paris. */
  aujourdhui: string;
}
