/**
 * Lien interne porté par une tâche (`tasks.actionData.lien`), ex. la tâche « Valider les
 * messages préparés par Naya » qui ouvre l'onglet Prospects de sa campagne.
 * Seuls les chemins internes (« /… », pas « //… ») sont suivis.
 */
export function lienInterneDeTache(task: { actionData?: unknown } | null | undefined): string | null {
  const lien = (task?.actionData as any)?.lien;
  if (typeof lien !== "string") return null;
  if (!lien.startsWith("/") || lien.startsWith("//")) return null;
  return lien;
}

/** La fiche d'un prospect, dans sa campagne ou sans campagne (lue par l'accueil de la prospection). */
export const lienProspect = (id: number): string => `/outreach?lead=${id}`;

/** Prospect demandé par `?lead=` ; null si absent ou illisible. */
export function prospectDepuisRecherche(search: string): number | null {
  const id = Number(new URLSearchParams(search).get("lead"));
  return Number.isInteger(id) && id > 0 ? id : null;
}

/** Onglet demandé par `?onglet=` s'il fait partie des onglets permis, sinon le défaut. */
export function ongletDepuisRecherche<T extends string>(search: string, permis: readonly T[], defaut: T): T {
  const v = new URLSearchParams(search).get("onglet");
  return (permis as readonly string[]).includes(v ?? "") ? (v as T) : defaut;
}
