// Les suites de la prospection (spec 2026-12-16 « suites de la prospection ») : types et constantes
// partagés par le serveur et l'écran. Naya prépare, l'utilisatrice valide ; aucun message ne part seul.

export type CanalSuite = "email" | "linkedin" | "instagram";

/** Ce que Naya propose quand une séquence s'est finie sans réponse. Dates YYYY-MM-DD. */
export type SuiteSequence =
  | { type: "autre_canal"; canal: CanalSuite; date: string }
  | { type: "reposer"; canal: CanalSuite; date: string }
  /** « injoignable » : plus aucune coordonnée ne marche. « sans_reponse » : rien, même après un repos. */
  | { type: "clore"; raison: "injoignable" | "sans_reponse" };

/** Sens d'une réponse de prospect. « incertain » : l'utilisatrice choisit entre les trois autres. */
export type SensReponse = "oui" | "pas_maintenant" | "non" | "incertain";
export const SENS_CHOISIS = ["oui", "pas_maintenant", "non"] as const;
export type SensChoisi = (typeof SENS_CHOISIS)[number];

/** Une suite à valider, telle que la voient la fiche et le bandeau de campagne. */
export interface SuiteAVenir {
  leadId: number;
  nom: string;
  entreprise: string | null;
  campagneId: number | null;
  suite: SuiteSequence;
}

/** Les trois premières tâches d'un nouveau client, dans l'ordre. */
export type CleTacheAccueil = "bienvenue" | "lancement" | "acces";

/** Une ligne de la proposition « Claire a signé ». L'ordre est fixe : c'est l'indice qu'on coche. */
export type LigneAccueil =
  | { genre: "client"; nom: string; contact: string | null }
  | { genre: "projet"; nom: string }
  | { genre: "tache"; cle: CleTacheAccueil; jour: string | null };

/** La proposition ouverte d'un prospect signé, aux dates du jour. */
export interface VueAccueil { propositionId: number; leadId: number; nom: string; lignes: LigneAccueil[] }

export interface Brouillon {
  sujet: string | null; texte: string;
  /** Corrigé de sa main : Naya ne le réécrit plus. */
  main?: true;
}

/** Une suite validée, en attente de son jour ou du geste de l'utilisatrice. */
export interface VueTacheSuite {
  id: number;
  type: "autre_canal" | "reposer";
  canal: CanalSuite;
  date: string | null;
  /** Le jour est venu : Naya écrit le message à l'ouverture de la fiche. */
  prete: boolean;
  brouillon: Brouillon | null;
}

/** GET /api/suites/leads/:id — ce que la fiche d'un prospect a à montrer. */
export interface SuitesDuProspect { accueil: VueAccueil | null; suite: SuiteSequence | null; tache: VueTacheSuite | null }

export interface DemandeValidation { leadId: number; type: SuiteSequence["type"]; date?: string }
export type RaisonRefusSuite =
  | "introuvable" | "deja_decidee" | "desinscrit" | "pas_proposee" | "date_invalide" | "tache_refusee" | "echec";
/** POST /api/suites/valider */
export interface BilanSuites {
  faites: { leadId: number; type: SuiteSequence["type"]; date?: string }[];
  refus: { leadId: number; raison: RaisonRefusSuite }[];
}

/** Ce que Naya propose après une réponse : le bon brouillon et la bonne suite selon son sens. */
export interface VueSuiteReponse {
  messageId: number;
  sens: SensReponse;
  /** Le sens vient de l'utilisatrice, pas de la lecture de Naya. */
  choisi: boolean;
  /** Suite validée : la tâche est créée (oui), la date prise (pas maintenant) ou le prospect clos (non). */
  faite: boolean;
  /** Le jour de retour proposé si ce n'est pas le moment. Null : aucun jour travaillé. */
  dateRetour: string | null;
}
