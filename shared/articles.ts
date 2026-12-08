// Chantier D : formats vidéo qui ont un script tourné (partagé client / serveur).
export const FORMATS_A_SCRIPT = ["reel", "short", "feed_video"] as const;

export const peutAvoirScript = (postFormat: string | null | undefined): boolean =>
  (FORMATS_A_SCRIPT as readonly string[]).includes((postFormat ?? "").toLowerCase());
