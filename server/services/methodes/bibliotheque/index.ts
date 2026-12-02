/**
 * La bibliothèque de méthodes, partagée par tous les utilisateurs. Une méthode invalide
 * empêche le chargement du module : mieux vaut un démarrage refusé qu'un plan faux.
 */
import type { Famille, Methode } from "../types";
import { validerMethode } from "../valider";
import { premierClientAgenceCreative } from "./premier-client-agence-creative";

const METHODES: Methode[] = [premierClientAgenceCreative];

for (const m of METHODES) {
  const v = validerMethode(m);
  if (!v.ok) throw new Error(`Méthode « ${m.id} » invalide : ${v.erreurs.join(" ; ")}`);
}

export const BIBLIOTHEQUE: readonly Methode[] = Object.freeze(METHODES);

export function methodesDeLaFamille(f: Famille): Methode[] {
  return BIBLIOTHEQUE.filter((m) => m.famille === f);
}
