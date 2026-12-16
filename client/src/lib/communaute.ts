// Communauté (chantier 4) : données et actions de l'écran /communaute.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { PropositionVue } from "@shared/agent";
import { apiRequest } from "@/lib/queryClient";

export type OngletCommunaute = "a_toi" | "journal" | "tout";

export interface VueMessage {
  id: number; socialAccountId: number; type: "commentaire" | "reponse_commentaire" | "message_prive"; auteurHandle: string; auteurNom: string | null;
  texte: string; recuLe: string; categorie: string | null; categorieCorrigee: string | null; motif: string | null; raison: string | null;
  prospect: boolean; important: boolean; statut: string; brouillon: string | null; texteEnvoye: string | null; envoyerApres: string | null;
  leadId: number | null; legendePost: string | null; finFenetre: string | null;
}
export interface VueCompte {
  id: number; nom: string; projectId: number | null; projetNom: string | null;
  reglage: { repondSeule: boolean; pauseJusqua: string | null; rodageJusqua: string | null };
  permissions: { commentaires: boolean; messages: boolean };
}
export interface DonneesCommunaute { comptes: VueCompte[]; messages: VueMessage[] }

const PREFIXE = "/api/communaute/messages";
export const cleCommunaute = (onglet: OngletCommunaute, compte: number | null) =>
  [`${PREFIXE}?onglet=${onglet}${compte != null ? `&compte=${compte}` : ""}`];

export function useCommunaute(onglet: OngletCommunaute, compte: number | null) {
  return useQuery<DonneesCommunaute>({ queryKey: cleCommunaute(onglet, compte) });
}

export function useRafraichirCommunaute() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0] ?? "").startsWith(PREFIXE) });
}

const poster = async <T = { ok: true }>(chemin: string, corps?: unknown): Promise<T> =>
  (await apiRequest("POST", `${PREFIXE}/${chemin}`, corps)).json();

export const communauteApi = {
  envoyer: (id: number, texte: string) => poster<{ ok: true; proposition: PropositionVue | null }>(`${id}/envoyer`, { texte }),
  ignorer: (id: number) => poster(`${id}/ignorer`),
  annuler: (id: number) => poster(`${id}/annuler`),
  supprimerReponse: (id: number) => poster(`${id}/supprimer-reponse`),
  reafficher: (id: number) => poster(`${id}/reafficher`),
  reclasser: (id: number, categorie: "simple" | "a_toi") => poster(`${id}/reclasser`, { categorie }),
  prospect: (id: number) => poster<{ ok: true; leadId: number; existait: boolean }>(`${id}/prospect`),
  reglages: async (compteId: number, patch: { projectId?: number | null; repondSeule?: boolean; pause24h?: boolean }) =>
    (await apiRequest("PATCH", `/api/communaute/reglages/${compteId}`, patch)).json(),
};

/** Temps avant la fermeture de la fenêtre de 24 h d'un message privé : « 3 h 12 », « 25 min », « fermée ». */
export function tempsRestant(finFenetre: string, maintenant: Date): string {
  const ms = new Date(finFenetre).getTime() - maintenant.getTime();
  if (ms <= 0) return "fermée";
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/** « @handle » pour un identifiant Instagram ; un nom avec espace (LinkedIn, page) reste tel quel. */
export const arobase = (nom: string): string => (/\s/.test(nom) ? nom : `@${nom}`);
