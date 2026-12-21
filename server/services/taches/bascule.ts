// Coche d'une tâche (POST /api/tasks/:id/toggle). Sans cible, elle bascule comme toujours. Avec une
// cible (`completed` dans le corps : le glisser-déposer de l'atelier), elle ne bascule que si elle n'y
// est pas déjà : une tâche cochée ailleurs entre-temps n'est jamais décochée par erreur.
export function basculerVers(cible: unknown, coche: boolean | null | undefined): boolean {
  return typeof cible !== "boolean" || cible !== (coche === true);
}
