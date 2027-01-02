const CLES: Record<string, string> = {
  post_deja_publie_ou_en_cours: "contentCalendar.dejaPublie",
  publiee_par_metricool: "atelier.erreurs.publiee_par_metricool",
};

/** Pourquoi le serveur a refusé de modifier un post (calendrier) : la clé du texte à montrer. */
export function cleRefusModification(message: string): string {
  return CLES[message] ?? "contentCalendar.failedToUpdate";
}
