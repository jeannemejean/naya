// Règles d'affichage des suites de la prospection, sans React (types : shared/suites.ts).
import type { BilanSuites, SensChoisi, SuiteAVenir, SuiteSequence, VueSuiteReponse } from "@shared/suites";

export function compterSuites(suites: SuiteAVenir[]): Record<SuiteSequence["type"], number> {
  const n = { autre_canal: 0, reposer: 0, clore: 0 };
  for (const { suite } of suites) n[suite.type]++;
  return n;
}

/** Le sens d'une réponse quand il est clair (lu par Naya, ou choisi). */
export const sensClair = (suite: VueSuiteReponse | null | undefined): SensChoisi | null =>
  (suite && suite.sens !== "incertain" ? suite.sens : null);

/**
 * Le sens pour lequel écrire une réponse sans qu'on la demande, ou null si ce n'est pas le moment.
 * Valider la suite n'envoie pas la réponse : tant que rien n'est parti, le message l'attend, même
 * après un « non », qui range la conversation.
 */
export function brouillonAPreparer(o: { statut: string; suite: VueSuiteReponse | null | undefined; relancePrete: boolean; repondu: boolean }): SensChoisi | null {
  if (o.relancePrete || o.repondu) return null;
  if (o.statut !== "a_traiter" && !(o.suite?.faite && o.suite.sens === "non")) return null;
  return sensClair(o.suite);
}

/** La proposition d'un client qui vient de signer s'écrit en quelques secondes : on la guette, pas sans fin. */
export const attendreAccueil = (o: { signe: boolean; arrivee: boolean; lectures: number }): number | false =>
  (o.signe && !o.arrivee && o.lectures < 12 ? 3_000 : false);

/** Le texte de la zone de réponse quand un brouillon arrive : un texte commencé n'est jamais écrasé. */
export const texteAvecBrouillon = (avant: string, dernierBrouillon: string | null, nouveau: string) =>
  !avant.trim() || avant === dernierBrouillon ? nouveau : avant;

const RAISONS = ["deja_decidee", "desinscrit", "date_invalide", "limite_ia"] as const;
/** Clé du message d'erreur d'une suite ; raison inconnue : « echec ». */
export const cleErreurSuite = (raison: unknown) =>
  `suites.erreurs.${(RAISONS as readonly unknown[]).includes(raison) ? raison : "echec"}`;

/** La première raison d'un refus, quand une seule suite était demandée. */
export const raisonDuRefus = (b: BilanSuites) => (b.faites.length ? null : b.refus[0]?.raison ?? "echec");
