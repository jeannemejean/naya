// PUR. Ce qui manque à un but ou à un point d'arrêt pour être posé. Le serveur et l'écran suivent la même
// règle ; l'écran écrit la phrase qui correspond au code.
import type { Arret, JourISO, Mesure } from "./types";

export type CodeBut = "but_vide" | "mesure_manque" | "unite_manque" | "cible_manque" | "cible_atteinte" | "date_manque" | "date_passee";
export type CodeArret = "arret_date" | "arret_seuil";

const positif = (n: number | null): n is number => n !== null && Number.isFinite(n) && n > 0;

export function validerBut(o: {
  but: string; mesure: Mesure | null; unite: string; cible: number | null; valeur: number | null; echeance: JourISO | null; aujourdhui: JourISO;
}): CodeBut | null {
  if (!o.but.trim()) return "but_vide";
  if (!o.mesure) return "mesure_manque";
  if (o.mesure === "main" && !o.unite.trim()) return "unite_manque";
  if (!positif(o.cible)) return "cible_manque";
  if (o.valeur !== null && o.valeur >= o.cible) return "cible_atteinte";
  if (!o.echeance) return "date_manque";
  return o.echeance <= o.aujourdhui ? "date_passee" : null;
}

/** Une date entre demain et la fin, un seuil qui ne dépasse pas le but quand c'est la même mesure. */
export function validerArret(a: Arret | null, o: { aujourdhui: JourISO; echeance: JourISO; mesure: Mesure | null; cible: number | null }): CodeArret | null {
  if (!a) return null;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(a.date) || a.date <= o.aujourdhui || a.date > o.echeance) return "arret_date";
  return !positif(a.seuil) || (a.mesure === o.mesure && o.cible !== null && a.seuil > o.cible) ? "arret_seuil" : null;
}
