// L'édito (spec 2026-12-23-edition-du-matin) : les types partagés entre le serveur et l'écran.
export type EtapeEdition = "collecte" | "choix" | "prete";
/** `sans_sources` : proposé, mais Naya ou Claude n'a pas pu en faire un Reel. Il se repose trois jours. */
export type EtatSujet = "en_cours" | "a_relire" | "valide" | "ecarte" | "a_suivre" | "importe" | "remplacant" | "sans_sources";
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
  /** Le jour de son édition. */
  jour: string;
  reel: ReelVue | null;
}

/** « Mixa, Crème Niacinamide », sans répéter la marque quand la campagne la nomme déjà. */
export const nomSujet = (s: Pick<SujetVue, "marque" | "campagne">): string =>
  !s.marque || s.campagne.toLowerCase().includes(s.marque.toLowerCase()) ? s.campagne : `${s.marque}, ${s.campagne}`;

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
  /** Null : les Reels ne sont pas allumés, la page reste comme avant. */
  reels: ReelsVue | null;
}

export interface ReelsVue {
  /** Les Reels des jours d'avant qui attendent encore, ou qui ne sont pas encore partis. */
  avant: SujetVue[];
  /** Les sujets dont Naya ou Claude n'a pas pu faire un Reel. */
  cedes: { id: number; nom: string; raison: string | null }[];
  /** À 8 h passées, Claude n'a commencé aucune vidéo du matin. */
  pasCommence: boolean;
  /** Son prochain passage, ISO. */
  prochainPassage: string;
  /** Celui qui prendra un changement demandé maintenant, ISO. */
  passageDemande: string;
  /** Faux : un Reel validé arrive en brouillon dans Metricool, sans partir seul. */
  direct: boolean;
}

// ── Les Reels de L'édito (spec 2027-01-01) ──

/** Sources des deux tâches que Naya pose et range seule. */
export const SOURCE_REELS_MATIN = "edito_reels";
export const SOURCE_ALERTE_REELS = "edito_reels_alerte";

/** `marque` : son site ou son communiqué ; `presse` : un magazine réglé ou la source du sujet. */
export type NatureSource = "marque" | "presse" | "autre";
export interface SourceReel { n: number; url: string; titre: string; editeur: string; nature: NatureSource }
export interface ImageReel { n: number; url: string; source: number }
/** Un fait lu a l'extrait exact de sa page ; un fait vu a son image. */
export interface FaitReel { n: number; fait: string; extrait: string; source: number; image: number | null }
export interface DossierReel { sources: SourceReel[]; images: ImageReel[]; faits: FaitReel[]; comptes: string[] }

export interface TexteReel { titre: string; sousTitre: string; pages: string[]; fin: { formule: string; lignes: string[] } }
/**
 * `comptes` : les marques nommées dans la légende et le compte Instagram proposé pour chacune.
 * `vu` : retrouvé sur une page lue ; sinon l'IA le cite de mémoire, et il reste à vérifier.
 */
export interface EcritReel { texte: TexteReel; legende: string; motsCles: string[]; comptes: { nom: string; compte: string; vu: boolean }[] }

export type EtatReel = "a_ecrire" | "a_monter" | "en_montage" | "a_regarder" | "a_reprendre" | "valide" | "publie" | "arrete";
/** Ce que dit la carte ; les états rangés en base et l'envoi n'y suffisent pas chacun. */
export const AFFICHAGES_REEL = ["a_regarder", "rate", "texte_en_cours", "texte_pret", "montage", "reprise_texte", "refaire", "envoi", "programme", "en_brouillon", "parti", "publie", "arrete"] as const;
export type AffichageReel = (typeof AFFICHAGES_REEL)[number];
const RANGS: Record<AffichageReel, number> = {
  a_regarder: 0, rate: 0, reprise_texte: 1, refaire: 1, montage: 1, texte_pret: 1, texte_en_cours: 1, envoi: 2, programme: 2, en_brouillon: 2, parti: 2, publie: 3, arrete: 4,
};
/** L'ordre de l'écran : 0 à regarder, 1 en cours, 2 validé, 3 en ligne, 4 arrêté. */
export const rangReel = (a: AffichageReel): number => RANGS[a];
export type GenreDemande = "texte" | "video" | "les_deux";
/** `genre` null : Naya ne l'a pas encore lue. */
export interface DemandeReel { le: string; texte: string; genre: GenreDemande | null; faite: boolean }
/** Une image du montage : l'adresse où elle a été prise, et la page du Reel qui la montre. */
export interface ImageRendue { url: string; page: string }
export type CompteReel = EcritReel["comptes"][number];

export interface ReelVue {
  id: number;
  affichage: AffichageReel;
  raison: string | null;
  texte: TexteReel | null;
  legende: string;
  video: { url: string; dureeS: number | null } | null;
  images: ImageRendue[];
  /** Les comptes identifiés sur la vidéo, sans @. */
  identifications: string[];
  /** Cités de mémoire par Naya, pas encore retrouvés sur Instagram. */
  aVerifier: string[];
  /** Absent : la mieux classée du jour ; null : sans musique. */
  musique?: { titre: string; artiste: string; /** Celle que Naya propose : validée telle quelle. */ audioId?: string } | null;
  /** ISO. `choisi` : par Jeanne, ou retenu à la validation ; sinon c'est une proposition. */
  depart: { le: string; choisi: boolean } | null;
  publieLe: string | null;
  /** La demande de changement en cours. */
  demande: string | null;
}
