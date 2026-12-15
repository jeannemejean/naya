// Écrire toute la séquence d'un prospect d'avance (aucun envoi) : l'aperçu de campagne le faisait
// en passant ; depuis le 15 déc., la fiche le demande pour un prospect à valider, pour que
// l'utilisatrice relise TOUS les messages avant de valider. Chaque texte voit ceux écrits avant lui
// (messages distincts) ; une étape ratée n'arrête pas les suivantes. Le cache et les règles
// d'écriture restent ceux de generateStepMessage, appelé par l'appelant.

export interface TexteEtape { subject: string | null; body: string; tropProche?: boolean; aRevoir?: boolean; defauts?: unknown[] }
export interface EtapePreparee {
  stepId: number; subject: string | null; body: string | null;
  erreur: boolean; briefIncomplet: boolean; tropProche: boolean; aRevoir?: boolean; defauts?: unknown[];
}

export async function preparerSequence<S extends { id: number }>(
  steps: S[],
  generer: (step: S, textesAvant: string[]) => Promise<TexteEtape>,
  BriefIncomplet: new (...a: any[]) => Error,
): Promise<EtapePreparee[]> {
  const produits: string[] = [];
  const out: EtapePreparee[] = [];
  for (const step of steps) {
    try {
      const m = await generer(step, [...produits]);
      produits.push(m.body);
      out.push({
        stepId: step.id, subject: m.subject, body: m.body, erreur: false, briefIncomplet: false, tropProche: !!m.tropProche,
        ...(m.aRevoir ? { aRevoir: true, defauts: m.defauts ?? [] } : {}),
      });
    } catch (e) {
      const briefIncomplet = e instanceof BriefIncomplet;
      out.push({ stepId: step.id, subject: null, body: null, erreur: !briefIncomplet, briefIncomplet, tropProche: false });
    }
  }
  return out;
}

export function bilanPreparation(etapes: EtapePreparee[]) {
  return {
    ecrits: etapes.filter((e) => e.body != null && !e.tropProche).length,
    tropProches: etapes.filter((e) => e.tropProche).length,
    rates: etapes.filter((e) => e.erreur || e.briefIncomplet).length,
    briefIncomplet: etapes.some((e) => e.briefIncomplet),
  };
}
