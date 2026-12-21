// Ce que l'utilisatrice lit après une suppression (pur, testé).
import type { ResultatSuppression } from '../useOutreach';

/** Plafond serveur par requête (MAX_SUPPRESSION_GROUPEE) : au-delà, la sélection part en lots. */
export const LOT_SUPPRESSION = 100;

/** Découpe une sélection en lots successifs. */
export function lotsDe<T>(ids: T[], taille = LOT_SUPPRESSION): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < ids.length; i += taille) out.push(ids.slice(i, i + taille));
  return out;
}

export interface MessageSuppression { cle: string; count: number; erreur?: boolean }

export function messagesSuppression(res: Pick<ResultatSuppression, 'supprimes' | 'refuses'>): MessageSuppression[] {
  const out: MessageSuppression[] = [];
  if (res.supprimes === 1) out.push({ cle: 'outreach.suppression.succesUn', count: 1 });
  else if (res.supprimes > 1) out.push({ cle: 'outreach.suppression.succesPlusieurs', count: res.supprimes });
  const compte = (r: string) => res.refuses.filter((x) => x.raison === r).length;
  if (compte('envoi_en_cours')) out.push({ cle: 'outreach.suppression.envoiEnCours', count: compte('envoi_en_cours'), erreur: true });
  if (compte('introuvable')) out.push({ cle: 'outreach.suppression.introuvables', count: compte('introuvable'), erreur: true });
  if (compte('erreur')) out.push({ cle: 'outreach.suppression.erreur', count: compte('erreur'), erreur: true });
  return out;
}

// ─── Suppression d'une campagne de prospection ────────────────────────────────
// Serveur : server/routes-suppression-campagne.ts. Par défaut ses prospects sont archivés ;
// case cochée, ils sont supprimés, et la campagne seulement si aucun n'a été refusé.

export type IssueSuppressionCampagne =
  | { ok: true; prospects: 'archives' }
  | { ok: true; prospects: 'supprimes'; supprimes: number; bloques: number }
  | { ok: false; raison: 'prospects_restants'; supprimes: number; refuses: { id: number; raison: string }[] }
  | { ok: false; raison: 'echec' };

export function urlSuppressionCampagne(id: number, supprimerProspects: boolean): string {
  return `/api/prospection/campaigns/${id}${supprimerProspects ? '?prospects=supprimer' : ''}`;
}

/** Erreur d'apiRequest (« 409: {json} ») → issue : seul le refus « prospects_restants » est lu, le reste est un échec. */
export function issueSuppressionCampagneDepuisErreur(err: unknown): IssueSuppressionCampagne {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const m = msg.match(/^409:\s*(\{[\s\S]*\})$/);
  if (m) {
    try {
      const corps = JSON.parse(m[1]);
      if (corps?.message === 'prospects_restants') {
        return { ok: false, raison: 'prospects_restants', supprimes: Number(corps.supprimes) || 0, refuses: Array.isArray(corps.refuses) ? corps.refuses : [] };
      }
    } catch { /* corps illisible : échec */ }
  }
  return { ok: false, raison: 'echec' };
}

export function messageSuppressionCampagne(r: IssueSuppressionCampagne): MessageSuppression {
  if (r.ok) {
    return r.prospects === 'archives'
      ? { cle: 'outreach.suppressionCampagne.succesArchives', count: 0 }
      : { cle: 'outreach.suppressionCampagne.succesSupprimes', count: r.supprimes };
  }
  return r.raison === 'prospects_restants'
    ? { cle: 'outreach.suppressionCampagne.restants', count: r.refuses.length, erreur: true }
    : { cle: 'outreach.suppressionCampagne.erreur', count: 0, erreur: true };
}
