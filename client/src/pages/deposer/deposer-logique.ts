// Page « Déposer dans Naya » (connecteur, 9 déc. 2026) : lecture du lien et tri des fichiers.
import { typeAccepte } from "@shared/livrables";

const entier = (v: string | null): number | null => {
  const n = Number(v);
  return v && Number.isInteger(n) && n > 0 ? n : null;
};

export function lireParams(search: string): { tache: number | null; projet: number | null; note: string } {
  const q = new URLSearchParams(search);
  return { tache: entier(q.get("tache")), projet: entier(q.get("projet")), note: (q.get("note") ?? "").slice(0, 300) };
}

export function kindDe(type: string): "media" | "fichier" | null {
  if (typeAccepte("media", type)) return "media";
  if (typeAccepte("fichier", type)) return "fichier";
  return null;
}
