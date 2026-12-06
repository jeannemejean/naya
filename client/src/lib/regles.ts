// Règles de contenu (spec 2026-12-06, « Naya t'écoute ») : appels au serveur (server/routes-regles.ts)
// et réponses aux propositions (routes existantes de l'agent).
import type { Changement, PropositionVue } from "@shared/agent";

export type Sens = "suivre" | "eviter";
export interface RegleVue { id: number; projectId: number | null; texte: string; sens: Sens; source: string }
export interface PropositionRegle { id: number; outil: "retenir_regle" | "reprendre_regles"; changements: Changement[]; expireA: string }
export type ReponseRegles =
  | { actif: false }
  | { actif: true; projets: { id: number; nom: string }[]; regles: RegleVue[]; rythme: string | null; propositions: PropositionRegle[] };

export const CLE_REGLES = "/api/regles";
export const cleRegles = (projet: number | "tous") => [CLE_REGLES, projet];

async function envoyer(method: string, url: string, body?: unknown): Promise<any> {
  const res = await fetch(url, {
    method, credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data?.message || `http_${res.status}`);
  return data;
}

export const lireRegles = (projet: number | "tous"): Promise<ReponseRegles> => envoyer("GET", `/api/regles?projet=${projet}`);
export const modifierRegle = (id: number, texte: string) => envoyer("PATCH", `/api/regles/${id}`, { texte });
export const retirerRegle = (id: number) => envoyer("DELETE", `/api/regles/${id}`);
export const changerRythme = (projectId: number, postsParSemaine: number) => envoyer("PUT", `/api/regles/rythme/${projectId}`, { postsParSemaine });
export const validerProposition = (id: number, lignes?: number[]) =>
  envoyer("POST", `/api/agent/propositions/${id}/valider`, lignes ? { lignes } : {});
export const annulerProposition = (id: number) => envoyer("POST", `/api/agent/propositions/${id}/annuler`, {});

/** Les indices des règles cochées dans la carte de reprise. */
export function lignesCochees(coches: boolean[]): number[] {
  return coches.flatMap((c, i) => (c ? [i] : []));
}

/** Le texte d'une règle proposée et, le cas échéant, celle qu'elle remplace. */
export function texteProposition(p: Pick<PropositionVue, "changements">): { texte: string; remplace: string | null } {
  const c = p.changements?.[0];
  return { texte: c?.apres ?? "", remplace: c?.avant ?? null };
}
