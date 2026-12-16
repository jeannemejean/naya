// Règles d'affichage des suites de la prospection, sans React (types : shared/suites.ts).
import type { BilanSuites, SensChoisi, SuiteAVenir, SuiteSequence, VueSuiteReponse } from "@shared/suites";

export function compterSuites(suites: SuiteAVenir[]): Record<SuiteSequence["type"], number> {
  const n = { autre_canal: 0, reposer: 0, clore: 0 };
  for (const { suite } of suites) n[suite.type]++;
  return n;
}

/** Le sens pour lequel écrire une réponse sans qu'on la demande, ou null si ce n'est pas le moment. */
export function brouillonAPreparer(o: { statut: string; suite: VueSuiteReponse | null | undefined; relancePrete: boolean }): SensChoisi | null {
  if (o.statut !== "a_traiter" || o.relancePrete || !o.suite || o.suite.faite || o.suite.sens === "incertain") return null;
  return o.suite.sens;
}

/** Le texte de la zone de réponse quand un brouillon arrive : un texte commencé n'est jamais écrasé. */
export const texteAvecBrouillon = (avant: string, dernierBrouillon: string | null, nouveau: string) =>
  !avant.trim() || avant === dernierBrouillon ? nouveau : avant;

const RAISONS = ["deja_decidee", "desinscrit", "date_invalide", "limite_ia"] as const;
/** Clé du message d'erreur d'une suite ; raison inconnue : « echec ». */
export const cleErreurSuite = (raison: unknown) =>
  `suites.erreurs.${(RAISONS as readonly unknown[]).includes(raison) ? raison : "echec"}`;

/** La première raison d'un refus, quand une seule suite était demandée. */
export const raisonDuRefus = (b: BilanSuites) => (b.faites.length ? null : b.refus[0]?.raison ?? "echec");
