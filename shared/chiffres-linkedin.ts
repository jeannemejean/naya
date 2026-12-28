// Les chiffres de chaque post LinkedIn, lus par Metricool (spec 2026-12-28-chiffres-linkedin).
// null : aucun chiffre reçu. Metricool n'écrit pas les zéros (vérifié le 28 déc. 2026 avec la vraie clé) :
// c'est peut-être zéro, peut-être un chiffre que LinkedIn ne donne pas. Jamais affiché comme un zéro.

export const METRIQUES_LINKEDIN = ["personnes", "reactions", "commentaires", "partages"] as const;
export type MetriqueLinkedin = (typeof METRIQUES_LINKEDIN)[number];

/** Le post face à la moyenne de son compte. null : pas de vues ou pas de moyenne. */
export type LectureLinkedin = "au_dessus" | "proche" | "en_dessous" | "trop_peu_vu" | "trop_tot" | null;

/** Sous ce nombre de vues, un post ou un compte ne permet aucune conclusion. */
export const VUES_MIN_LINKEDIN = 50;

export type PostLinkedin = Record<MetriqueLinkedin, number | null> & {
  cle: string; publieLe: string; titre: string; url: string | null;
  /** Le post de Naya qui lui correspond, s'il vient de Naya. */
  contentId: number | null;
  vues: number | null; lecture: LectureLinkedin;
};

export interface CompteLinkedin {
  cle: string; projectId: number; nom: string;
  /** « absent » : Metricool ne donne pas LinkedIn pour ce compte. « illisible » : panne passagère. */
  statut: "ok" | "absent" | "illisible";
  moyenne: number | null;
  /** Ce qui n'est reçu pour aucun post de ce compte : dit une fois, pas à chaque ligne. */
  nonDonnes: MetriqueLinkedin[];
  /** Les 30 derniers jours, le plus récent d'abord. */
  posts: PostLinkedin[];
}

export interface ChiffresPostLinkedin { vues: number | null; personnes: number | null; moyenne: number | null }

export interface ChiffresLinkedin {
  /** Début de la période lue : avant, une carte sans chiffres ne dit rien. */
  depuis: string;
  comptes: CompteLinkedin[];
  /** Par id de contenu Naya, pour les cartes de l'Atelier. */
  parPost: Record<number, ChiffresPostLinkedin>;
}
