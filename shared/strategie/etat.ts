// PUR. Où en est une stratégie, et le geste qui aide. Un seul état à la fois, dans l'ordre de la spec
// (« État, dans cet ordre »). Un résultat lent avant le point d'arrêt n'alerte pas : le chiffre se montre.
import { ecart } from "./jours";
import type { MiseEnPlace } from "./mise-en-place";
import type { JourISO, Mesure, Rattrapage } from "./types";

export const CODES_ETAT = [
  "vacances", "a_poser", "a_finir", "a_completer", "but_atteint", "a_conclure", "arret_atteint",
  "chiffre_attendu", "rattrapage", "a_surveiller", "sans_nouvelles", "trop_tot", "en_bonne_voie",
] as const;
export type CodeEtat = (typeof CODES_ETAT)[number];
export type Geste = "poser" | "finir" | "completer" | "conclure" | "donner_chiffre" | "replacer" | "decaler" | "ouvrir";
export type Etat = { code: CodeEtat; besoin: boolean; geste: Geste | null; jours?: number };

export type EntreeEtat = {
  aujourdhui: JourISO;
  vacancesJusquau: JourISO | null;
  brouillon: boolean;
  strategie: null | {
    mesure: Mesure | null; cible: number | null; valeur: number | null;
    echeance: JourISO; poseeLe: JourISO; etapesFinies: boolean;
    arret: { date: JourISO; seuil: number; valeur: number | null } | null;
    chiffreAttendu: boolean; rattrapage: Rattrapage | null; mep: MiseEnPlace;
  };
  joursSansNouvelles: number | null;
};

export const RETARD_MIN = 2;
export const PART_SURVEILLER = 0.85;
export const JOURS_SANS_NOUVELLES = 10;
export const JOURS_TROP_TOT = 14;

/** Assez en retard pour le dire. */
export const enRetard = (m: MiseEnPlace): boolean => m.retard >= RETARD_MIN && m.faites <= PART_SURVEILLER * (m.prevues - m.laissees);

export function etatStrategie(e: EntreeEtat): Etat {
  const besoin = (code: CodeEtat, geste: Geste): Etat => ({ code, besoin: true, geste });
  const calme = (code: CodeEtat): Etat => ({ code, besoin: false, geste: "ouvrir" });
  if (e.vacancesJusquau) return calme("vacances");
  const s = e.strategie;
  if (!s) return e.brouillon ? besoin("a_finir", "finir") : besoin("a_poser", "poser");
  if (s.mesure === null || s.cible === null) return besoin("a_completer", "completer");
  if (s.valeur !== null && s.valeur >= s.cible) return besoin("but_atteint", "conclure");
  if (s.echeance < e.aujourdhui || s.etapesFinies) return besoin("a_conclure", "conclure");
  if (s.arret && s.arret.date <= e.aujourdhui && s.arret.valeur !== null && s.arret.valeur < s.arret.seuil) return besoin("arret_atteint", "conclure");
  if (s.chiffreAttendu) return besoin("chiffre_attendu", "donner_chiffre");
  if (s.rattrapage && s.rattrapage.jusquau >= e.aujourdhui) return calme("rattrapage");
  if (enRetard(s.mep)) return besoin("a_surveiller", s.mep.bloquees * 2 > s.mep.retard ? "decaler" : "replacer");
  if (e.joursSansNouvelles !== null && e.joursSansNouvelles >= JOURS_SANS_NOUVELLES) {
    return { ...besoin("sans_nouvelles", "ouvrir"), jours: e.joursSansNouvelles };
  }
  return calme(ecart(s.poseeLe, e.aujourdhui) < JOURS_TROP_TOT ? "trop_tot" : "en_bonne_voie");
}
