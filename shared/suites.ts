// Les suites de la prospection (spec 2026-12-16 « suites de la prospection ») : types et constantes
// partagés par le serveur et l'écran. Naya prépare, l'utilisatrice valide ; aucun message ne part seul.

export type CanalSuite = "email" | "linkedin" | "instagram";

/** Ce que Naya propose quand une séquence s'est finie sans réponse. Dates YYYY-MM-DD. */
export type SuiteSequence =
  | { type: "autre_canal"; canal: CanalSuite; date: string }
  | { type: "reposer"; canal: CanalSuite; date: string }
  | { type: "clore" };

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
