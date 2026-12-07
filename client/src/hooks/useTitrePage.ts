import { useEffect } from "react";

// Le titre posé par la page affichée : le réglage de langue (useLanguageSync), qui réécrit le
// titre après la page, le reprend au lieu de remettre le titre général.
let titrePage: string | null = null;

/** Le titre de l'onglet : celui de la page affichée s'il y en a un, sinon le titre général. */
export function titreDeLOnglet(general: string): string {
  return titrePage ?? general;
}

/** Pose un titre d'onglet et renvoie de quoi remettre l'ancien. */
export function poserTitre(doc: { title: string }, titre: string): () => void {
  const avant = doc.title;
  titrePage = titre;
  doc.title = titre;
  return () => { titrePage = null; doc.title = avant; };
}

/** Titre d'onglet propre à une page ; l'ancien titre revient quand on la quitte. */
export function useTitrePage(titre: string): void {
  useEffect(() => poserTitre(document, titre), [titre]);
}
