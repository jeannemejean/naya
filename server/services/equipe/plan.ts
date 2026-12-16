// Ce que l'équipe ajoute à une tâche générée, et les objectifs numérotés donnés au modèle. PUR.
import { lireResultat, type ResultatAttendu } from "@shared/equipe";
import { etapesActives, type CarteFil } from "../fil/carte";
import { estCleChef, type CleChef } from "./roles";

export type EtapesParObjectif = Map<number, Array<{ id: number; titre: string; pourquoi: string | null }>>;

/** Les étapes en cours de chaque objectif (jamais une étape verrouillée), dans l'ordre donné au modèle. */
export function etapesDuPlan(objectifs: { id: number }[], carte: CarteFil | null): EtapesParObjectif {
  const m: EtapesParObjectif = new Map();
  for (const g of objectifs) {
    const o = carte?.objectifs.find((x) => x.id === g.id);
    m.set(g.id, o ? etapesActives(o.etapes).map((e) => ({ id: e.id, titre: e.titre, pourquoi: e.pourquoi })) : []);
  }
  return m;
}

/** `actionData` d'une tâche de l'équipe : qui la porte (jamais montré) et ce qu'elle doit rapporter. */
export function donneesEquipe(tache: { chef?: unknown; resultat?: unknown }): { actionData: { chef?: CleChef; resultat?: ResultatAttendu } } | Record<string, never> {
  const resultat = lireResultat(tache.resultat);
  const chef = estCleChef(tache.chef) ? tache.chef : null;
  return resultat || chef ? { actionData: { ...(chef ? { chef } : {}), ...(resultat ? { resultat } : {}) } } : {};
}
