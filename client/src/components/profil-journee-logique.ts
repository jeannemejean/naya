// Logique pure du profil de journée (testée sans rendu : le JSX n'est pas compilé par vitest ici).
import type { Moment, Nature, ProfilJournee } from "@shared/profil-journee";

/** Change le moment d'une seule nature. */
export function changerMoment(p: ProfilJournee, n: Nature, m: Moment): ProfilJournee {
  return { ...p, [n]: m };
}

/** La question de l'accueil : une seule fois (profil jamais donné), et seulement si le placement est actif. */
export function doitDemanderProfil(prefs: { placementActif?: boolean; profilJournee?: ProfilJournee | null } | undefined): boolean {
  return prefs?.placementActif === true && prefs.profilJournee == null;
}
