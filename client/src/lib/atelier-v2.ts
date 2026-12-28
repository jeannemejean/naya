// Atelier v2 (spec 2026-12-06-atelier-board) : interrupteur, « Ce qui marche », « Tes envies ».
import { useQuery } from "@tanstack/react-query";
import type { PropositionVue } from "@shared/agent";
import type { PostBoard } from "@shared/atelier-board";
import type { ChiffresLinkedin, ChiffresPostLinkedin } from "@shared/chiffres-linkedin";

/** Léger : l'interrupteur seul, pour choisir l'écran de l'atelier. undefined tant qu'on ne sait pas. */
export function useAtelierV2Actif(): boolean | undefined {
  const { data } = useQuery<{ actif: boolean }>({
    queryKey: ["/api/atelier-v2/actif"],
    queryFn: async () => { const r = await fetch("/api/atelier-v2/actif", { credentials: "include" }); return r.ok ? r.json() : { actif: false }; },
    staleTime: 5 * 60_000,
  });
  return data?.actif;
}

export type GroupeConstat = { dimension: "format" | "pilier" | "reseau" | "essai"; valeur: string };
export type Constat = { cle: string; sens: "suivre" | "eviter"; groupe: GroupeConstat; n: number; engagement: number; moyenne: number; comparaison: { libelle: string; engagement: number } | null };
export type EtatCeQuiMarche =
  | { statut: "ok"; mesures: number; constats: Constat[] }
  | { statut: "pas_assez"; mesures: number }
  | { statut: "rien_de_net"; mesures: number }
  | { statut: "illisible" }
  | { statut: "non_connecte" };
export type BlocCeQuiMarche = { projectId: number; nom: string; etat: EtatCeQuiMarche; linkedin: boolean };

export const cleCeQuiMarche = (projet: number | "tout") => ["/api/atelier-v2/ce-qui-marche", String(projet)];

export function useCeQuiMarche(projet: number | "tout") {
  return useQuery<{ blocs: BlocCeQuiMarche[] }>({
    queryKey: cleCeQuiMarche(projet),
    queryFn: async () => {
      const r = await fetch(`/api/atelier-v2/ce-qui-marche?projet=${projet}`, { credentials: "include" });
      if (!r.ok) throw new Error(`ce_qui_marche_${r.status}`);
      return r.json();
    },
    // Une panne se dit dans le bloc : elle ne remplace jamais l'atelier par un écran d'erreur.
    staleTime: 10 * 60_000, retry: 1, throwOnError: false,
  });
}

export const cleChiffresLinkedin = (projet: number | "tout") => ["/api/atelier-v2/chiffres-linkedin", String(projet)];

/** Les chiffres de chaque post LinkedIn : la liste sous « Ce qui marche » et les cartes lisent la même réponse. */
export function useChiffresLinkedin(projet: number | "tout") {
  return useQuery<ChiffresLinkedin>({
    queryKey: cleChiffresLinkedin(projet),
    queryFn: async () => {
      const r = await fetch(`/api/atelier-v2/chiffres-linkedin?projet=${projet}`, { credentials: "include" });
      if (!r.ok) throw new Error(`chiffres_linkedin_${r.status}`);
      return r.json();
    },
    // Une panne de LinkedIn se dit dans son bloc : elle ne remplace jamais l'atelier par un écran d'erreur.
    staleTime: 10 * 60_000, retry: 1, throwOnError: false,
  });
}

/**
 * Ce qu'une carte dit de ses chiffres LinkedIn. Des vues à null : publié, mais non mesuré (« non
 * données »). null : rien à dire (pas publié, autre réseau, compte non lu, post trop ancien).
 */
export function chiffresDeLaCarte(p: PostBoard, d: ChiffresLinkedin | undefined): ChiffresPostLinkedin | null {
  if (!d || p.etat !== "publie" || p.platform.toLowerCase() !== "linkedin") return null;
  const lus = d.parPost[p.id];
  if (lus) return lus;
  const compteLu = d.comptes.some((c) => c.projectId === p.projectId && c.statut === "ok");
  return compteLu && Date.parse(p.scheduledFor) >= Date.parse(d.depuis) ? { vues: null, personnes: null, moyenne: null } : null;
}

export type StatutEssai = "propose" | "en_cours" | "bilan" | "garde" | "arrete" | "annule";
export type BilanEssai = { publies: number; prevus: number; engagement: number | null; moyenne: number | null; verdict: "mieux" | "pareil" | "moins" | "sans_chiffres" };
export interface Essai {
  id: number; projectId: number; envie: string; titre: string; format: string; reseau: string; pilier: string | null;
  consigne: string; statut: StatutEssai; lundiDebut: string | null; semaines: number; reprendDe: number | null; bilan: BilanEssai | null;
  /** Posts que l'écriture de la semaine lui a posés (moins que de semaines commencées : budget plein). */
  postsPlaces?: number;
}
export const CLE_ESSAIS = ["/api/essais"];

export function useEssais(actif: boolean) {
  return useQuery<Essai[]>({
    queryKey: CLE_ESSAIS,
    queryFn: async () => { const r = await fetch("/api/essais", { credentials: "include" }); if (!r.ok) throw new Error(`essais_${r.status}`); return r.json(); },
    enabled: actif, staleTime: 60_000,
  });
}

async function envoyer<T>(method: string, url: string, body?: unknown): Promise<T> {
  const r = await fetch(url, {
    method, credentials: "include",
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.message ?? `http_${r.status}`);
  return data as T;
}

export const essaisApi = {
  proposer: (projectId: number, envie: string) => envoyer<{ essai: Essai; mesurable: boolean }>("POST", "/api/essais", { projectId, envie }),
  modifier: (id: number, patch: Partial<Pick<Essai, "titre" | "consigne" | "reseau">>) => envoyer<Essai>("PATCH", `/api/essais/${id}`, patch),
  lancer: (id: number) => envoyer<Essai>("POST", `/api/essais/${id}/lancer`),
  annuler: (id: number) => envoyer<{ ok: true }>("POST", `/api/essais/${id}/annuler`),
  bilan: (id: number, choix: "garder" | "adapter" | "arreter", consigne?: string) =>
    envoyer<{ statut: string; proposition?: PropositionVue | null }>("POST", `/api/essais/${id}/bilan`, { choix, consigne }),
};

/** « Oui » sur un constat : la règle à confirmer, ou rien à confirmer (déjà retenue). */
export type ReponseRetenir = PropositionVue | { deja: true };
export const estDejaRetenu = (r: ReponseRetenir): r is { deja: true } => "deja" in r && r.deja === true;

/** Le message (clé `atelierV2.ceQuiMarche.*`) d'un « Oui » refusé par le serveur. */
export function cleErreurConstat(message: string): "erreurPlafond" | "erreurPerime" | "erreurAction" {
  if (message === "plafond_atteint") return "erreurPlafond";
  if (message === "constat_introuvable") return "erreurPerime";
  return "erreurAction";
}

export const constatsApi = {
  retenir: (projetId: number, cle: string) => envoyer<ReponseRetenir>("POST", "/api/atelier-v2/constats/retenir", { projetId, cle }),
  masquer: (projetId: number, cle: string) => envoyer<{ ok: true }>("POST", "/api/atelier-v2/constats/masquer", { projetId, cle }),
};
