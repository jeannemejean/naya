// Chantier D : formats vidéo qui ont un script tourné (partagé client / serveur).
export const FORMATS_A_SCRIPT = ["reel", "trial_reel", "short", "feed_video"] as const;

export const peutAvoirScript = (postFormat: string | null | undefined): boolean =>
  (FORMATS_A_SCRIPT as readonly string[]).includes((postFormat ?? "").toLowerCase());

/** Longueur maximale du texte d'un post : un article (1 200 à 2 000 mots) a besoin de plus. */
export const texteMax = (postFormat?: string | null): number => (postFormat === "article" ? 30000 : 5000);
