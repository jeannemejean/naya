// Prolonger la session sans écrire en base à chaque requête (16 déc. 2026).
//
// La session est « glissante » : chaque requête la prolonge d'une semaine. express-session
// ATTEND cette écriture avant de terminer la réponse. Un écran de Naya lance des dizaines de
// requêtes : autant d'UPDATE, chacun ajoutant un aller-retour vers la base à une réponse déjà
// prête. Repousser l'échéance une fois par heure suffit (elle est à 7 jours) ; le cookie, lui,
// reste renvoyé à chaque réponse.
import type { Store } from "express-session";

export const ECART_PROLONGATION_MS = 60 * 60_000;
const MAX_SUIVIES = 5000;

/** Remplace `touch` du magasin : au plus une écriture par session et par heure. Un échec n'est pas retenu. */
export function espacerProlongations<M extends Store>(magasin: M, maintenant: () => number = Date.now): M {
  const reelle = (magasin as any).touch?.bind(magasin);
  if (!reelle) return magasin;
  const derniere = new Map<string, number>();
  (magasin as any).touch = (sid: string, sess: unknown, fin?: (err?: unknown) => void) => {
    const t = maintenant();
    const vue = derniere.get(sid);
    if (vue !== undefined && t - vue < ECART_PROLONGATION_MS) { fin?.(); return; }
    if (derniere.size >= MAX_SUIVIES) derniere.clear();
    derniere.set(sid, t);
    reelle(sid, sess, (err?: unknown) => {
      if (err) derniere.delete(sid);
      fin?.(err);
    });
  };
  return magasin;
}
