import { useEffect } from "react";

/** Pose un titre d'onglet et renvoie de quoi remettre l'ancien. */
export function poserTitre(doc: { title: string }, titre: string): () => void {
  const avant = doc.title;
  doc.title = titre;
  return () => { doc.title = avant; };
}

/** Titre d'onglet propre à une page ; l'ancien titre revient quand on la quitte. */
export function useTitrePage(titre: string): void {
  useEffect(() => poserTitre(document, titre), [titre]);
}
