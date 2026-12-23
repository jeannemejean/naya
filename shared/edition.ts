// L'édito (spec 2026-12-23-edition-du-matin) : les types partagés entre le serveur et l'écran.
export type EtapeEdition = "collecte" | "choix" | "prete";
export type EtatSujet = "en_cours" | "a_relire" | "valide" | "ecarte" | "a_suivre" | "importe" | "remplacant";
export const STADES = ["annonce", "accessible", "lance", "deploye"] as const;
export type Stade = (typeof STADES)[number];

/**
 * Un titre du tour du matin. `flux` : RSS ou Atom ; `une` : sa page d'accueil ; `instagram` : son profil public ;
 * `recherche` : il refuse les lectures automatiques, ses titres viennent de la recherche Google.
 */
export type TypeMagazine = "flux" | "une" | "instagram" | "recherche";
export interface Magazine {
  nom: string;
  url: string;
  type: TypeMagazine;
  langue: string;
  actif: boolean;
}

export interface SourceSujet { titre: string; url: string; magazine: string; date: string | null }

export interface SujetVue {
  id: number;
  rang: number;
  etat: EtatSujet;
  marque: string;
  campagne: string;
  mecanisme: string;
  these: string;
  hypothese: string;
  decision: string;
  stade: Stade | null;
  dates: string;
  sources: SourceSujet[];
  raisonEcart: string | null;
}

/** `arretee` : commencée, pas finie, et plus rien ne la fera avancer. */
export type StatutEdition = "absente" | "en_preparation" | "arretee" | "prete";

export interface EditionVue {
  jour: string;
  /** Faux : aucun projet n'est réglé pour L'édito. */
  reglee: boolean;
  statut: StatutEdition;
  /** Pourquoi il manque des sujets, ou pourquoi il n'y en a pas. */
  raison: string | null;
  sujets: SujetVue[];
  remplacants: SujetVue[];
  ecartes: SujetVue[];
  /** `muet` : n'a pas répondu ce matin-là. */
  magazines: (Magazine & { muet: boolean })[];
  /** Nombre d'articles lus ce matin-là. */
  lus: number;
  /** Les autres jours qui ont une édition, du plus récent au plus ancien. */
  precedents: string[];
}
