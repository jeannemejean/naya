// L'image de couverture importée pour un Reel ou une vidéo (colonne `content.couverture_url`). PUR,
// partagé : la carte la prépare avant l'envoi, le serveur la contrôle, l'envoi à Metricool la lit.

/** Metricool ne prend qu'un jpg, un jpeg ou un png ; Instagram, un jpeg. */
export const COUVERTURE_IMAGE = /\.(jpe?g|png)(\?|#|$)/i;

/** YouTube refuse une miniature de plus de 2 Mo (Instagram : 8 Mo). */
export const COUVERTURE_OCTETS_MAX = 2 * 1024 * 1024;
const COTE_MAX = 1920;

/** La taille de l'image préparée : ses proportions, 1920 px au plus grand côté, jamais agrandie. */
export function tailleCouverture(largeur: number, hauteur: number): { largeur: number; hauteur: number } {
  const k = Math.min(1, COTE_MAX / Math.max(largeur, hauteur, 1));
  return { largeur: Math.max(1, Math.round(largeur * k)), hauteur: Math.max(1, Math.round(hauteur * k)) };
}
