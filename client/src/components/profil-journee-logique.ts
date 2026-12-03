// Logique pure du profil de journée (testée sans rendu : le JSX n'est pas compilé par vitest ici).
import { NATURES, type Moment, type Nature, type ProfilJournee } from "@shared/profil-journee";

/** Change le moment d'une seule nature. */
export function changerMoment(p: ProfilJournee, n: Nature, m: Moment): ProfilJournee {
  return { ...p, [n]: m };
}

/** La question de l'accueil : une seule fois (profil jamais donné), et seulement si le placement est actif. */
export function doitDemanderProfil(prefs: { placementActif?: boolean; profilJournee?: ProfilJournee | null } | undefined): boolean {
  return prefs?.placementActif === true && prefs.profilJournee == null;
}

export interface CorrectionProfil { nature: Nature; moment: "matin" | "apres_midi"; n: number; total: number }

/** Les arguments d'une proposition `corriger_profil`, ou null s'ils sont illisibles. */
export function lireCorrectionProfil(a: unknown): CorrectionProfil | null {
  if (!a || typeof a !== "object") return null;
  const { nature, moment, n, total } = a as Record<string, unknown>;
  if (!(NATURES as readonly unknown[]).includes(nature)) return null;
  if (moment !== "matin" && moment !== "apres_midi") return null;
  if (typeof n !== "number" || typeof total !== "number") return null;
  return { nature: nature as Nature, moment, n, total };
}

/** Les paramètres du texte de la carte (« Tu fais {nature} plutôt {moment}… »). */
export function paramsCarteProfil(c: CorrectionProfil, t: (k: string) => string) {
  return { nature: t(`profilJournee.articles.${c.nature}`), moment: t(`profilJournee.momentsPhrase.${c.moment}`), n: c.n, total: c.total };
}
