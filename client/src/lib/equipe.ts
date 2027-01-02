// L'équipe de chefs de projet, côté écran : envoyer une réponse, et demander ce qu'une tâche a donné.
import type { QueryClient } from "@tanstack/react-query";
import { resultatAttendu, type QuestionNaya } from "@shared/equipe";
import { apiRequest } from "./queryClient";
import { cleLivrablesTache } from "./livrables-api";

const EVENEMENT = "naya:resultat";
export type DemandeResultat = { tacheId: number; titre: string; question: string };

/** Demande ce que la tâche a donné, sans rien bloquer. Rien si elle n'a rien à rapporter ou a déjà répondu. */
export function demanderResultat(qc: QueryClient, tache: { id: number; title: string; actionData?: unknown }): void {
  const attendu = resultatAttendu(tache);
  if (!attendu || (qc.getQueryData<unknown[]>(cleLivrablesTache(tache.id))?.length ?? 0) > 0) return;
  window.dispatchEvent(new CustomEvent<DemandeResultat>(EVENEMENT, { detail: { tacheId: tache.id, titre: tache.title, question: attendu.question } }));
}

export function surDemande(f: (d: DemandeResultat) => void): () => void {
  const h = (e: Event) => f((e as CustomEvent<DemandeResultat>).detail);
  window.addEventListener(EVENEMENT, h);
  return () => window.removeEventListener(EVENEMENT, h);
}

/** La file des demandes : la même tâche n'y est qu'une fois, la plus récente est montrée. PURE. */
export const ajouterDemande = (file: DemandeResultat[], d: DemandeResultat): DemandeResultat[] =>
  [d, ...file.filter((x) => x.tacheId !== d.tacheId)].slice(0, 5);

export async function envoyerResultat(qc: QueryClient, tacheId: number, texte: string): Promise<void> {
  await apiRequest("POST", `/api/tasks/${tacheId}/resultat`, { texte });
  await qc.invalidateQueries({ queryKey: cleLivrablesTache(tacheId) });
}

const corps = (q: QuestionNaya) => ({ projetId: q.projetId, cle: q.cle, objectifId: q.objectifId });
export const repondre = (q: QuestionNaya, texte: string) => apiRequest("POST", "/api/equipe/reponse", { ...corps(q), texte });
/** « L'objectif a changé » : son nouveau texte, et sa date si elle la connaît. */
export const changerObjectif = (q: QuestionNaya, titre: string, echeance: string | null) =>
  apiRequest("POST", "/api/equipe/objectif-change", { projetId: q.projetId, objectifId: q.objectifId, titre, echeance });
export const plusTard = (q: QuestionNaya) => apiRequest("POST", "/api/equipe/plus-tard", corps(q));

export const cleRelais = (tacheId: number) => ["/api/tasks", tacheId, "relais"] as const;
export type Relais = { titre: string; texte: string };
