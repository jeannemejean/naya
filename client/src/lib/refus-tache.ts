// Pourquoi le serveur a refusé un geste sur une tâche, en une phrase. apiRequest lève « 409: {json} » :
// ce texte ne doit jamais arriver tel quel à l'écran.
import type { TFunction } from "i18next";

export function raisonRefusTache(t: TFunction, erreur: unknown): string {
  const brut = erreur instanceof Error ? erreur.message : String(erreur ?? "");
  if (/is not one of your work days/.test(brut)) return t("planning.refus.jourNonTravaille");
  if (/ritual_already_that_day/.test(brut)) return t("planning.refus.rituelDejaCeJour");
  if (/task_locked/.test(brut)) {
    try {
      const etapes = JSON.parse(brut.slice(brut.indexOf("{"))).bloqueePar as { titre?: string }[] | undefined;
      const titres = (etapes ?? []).map((e) => e?.titre).filter(Boolean).join(", ");
      if (titres) return t("planning.refus.etapePrecedente", { titres });
    } catch { /* corps illisible : la phrase générale */ }
  }
  return t("planning.failedToUpdate");
}
