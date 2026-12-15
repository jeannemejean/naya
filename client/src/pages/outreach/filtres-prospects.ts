// Filtres de la liste des prospects d'une campagne. L'état de chaque prospect vient du serveur
// (GET /api/prospection/a-faire, `etats`) : le même calcul que le bandeau « À toi de jouer ».
export type EtatListe = "en_preparation" | "a_valider" | "prets" | "en_cours" | "ont_repondu" | "termines" | "ecartes" | "autres";
export type Filtre = EtatListe | "tous";

export const FILTRES: Filtre[] = ["tous", "a_valider", "prets", "en_cours", "ont_repondu", "termines", "ecartes", "en_preparation", "autres"];

/** `ids` (venus d'une ligne du bandeau) l'emportent sur l'état. */
export function filtrerProspects<T extends { id: number }>(
  prospects: T[], etats: Record<number, EtatListe | undefined>, filtre: Filtre, ids?: number[],
): T[] {
  if (ids) {
    const garder = new Set(ids);
    return prospects.filter((p) => garder.has(p.id));
  }
  return filtre === "tous" ? prospects : prospects.filter((p) => etats[p.id] === filtre);
}

export function filtreDepuisRecherche(search: string): Filtre {
  const v = new URLSearchParams(search).get("filtre");
  return (FILTRES as string[]).includes(v ?? "") ? (v as Filtre) : "tous";
}

/** `?ids=4,2` : la liste d'une ligne du bandeau, ouverte depuis l'accueil de la prospection. */
export function idsDepuisRecherche(search: string): number[] | undefined {
  const v = new URLSearchParams(search).get("ids");
  if (v == null) return undefined;
  return v.split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0);
}

/** Dans une sélection, ceux qu'on peut valider : « à valider » et séquences retenues faute de validation. */
export function idsAValider(selection: number[], etats: Record<number, EtatListe | undefined>, retenus: number[]): number[] {
  const r = new Set(retenus);
  return selection.filter((id) => etats[id] === "a_valider" || r.has(id));
}

/**
 * Suivi d'un prospect et « À toi de jouer » : relus à chaque ouverture (le serveur les change sans
 * mutation de l'écran : envois, réponses, acceptations), et une erreur reste locale au lieu de
 * remplacer la page entière (le défaut global l'envoie à l'ErrorBoundary).
 */
export const OPTIONS_LECTURE_SUIVI = { staleTime: 0, throwOnError: false } as const;
