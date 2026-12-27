// Projets et Stratégie : l'interrupteur, les clés de lecture, et de quoi tout rafraîchir après un geste.
import { useQuery, type QueryClient } from "@tanstack/react-query";
import type { Geste } from "@shared/strategie/etat";
import type { Tableau, VueStrategie } from "@shared/strategie/vue";

export const CLE_TABLEAU = ["/api/strategies/tableau"];
/** La page du projet ; `?geste=` y ouvre directement ce que le bouton annonce. */
export const lienGeste = (projectId: number, geste: Geste = "ouvrir") => (geste === "ouvrir" ? `/projects/${projectId}` : `/projects/${projectId}?geste=${geste}`);
export const cleStrategie = (projectId: number) => [`/api/projects/${projectId}/strategie`];

// Même raison que pour l'accueil : sans mémoire, l'ancien écran s'afficherait avant de sauter au nouveau.
const MEMOIRE = "naya_strategies";
const enMemoire = (): boolean => { try { return localStorage.getItem(MEMOIRE) === "1"; } catch { return false; } };

/** Lève sur une réponse en erreur : un 502 n'est pas « désactivé ». */
export async function lireStrategiesActif(): Promise<{ actif: boolean }> {
  const r = await fetch("/api/strategies/actif", { credentials: "include" });
  if (!r.ok) throw new Error(`${r.status}: strategies/actif`);
  const etat = await r.json() as { actif: boolean };
  try { localStorage.setItem(MEMOIRE, etat.actif ? "1" : "0"); } catch { /* stockage bloqué : on s'en passe */ }
  return etat;
}

export function useStrategiesActif(): boolean {
  const { data } = useQuery<{ actif: boolean }>({
    queryKey: ["/api/strategies/actif"], queryFn: lireStrategiesActif, staleTime: Infinity, throwOnError: false,
    refetchInterval: (q) => (q.state.data === undefined ? 30_000 : false),
  });
  return data ? data.actif === true : enMemoire();
}

/** Après un geste : tout ce qui montre des projets, des tâches ou des campagnes se relit. */
const TOUCHES = ["/api/strategies", "/api/projects", "/api/tasks", "/api/accueil", "/api/planning", "/api/preferences", "/api/prospection", "/api/fil"];
export const rafraichir = (qc: QueryClient) =>
  qc.invalidateQueries({ predicate: ({ queryKey: [k] }) => typeof k === "string" && k !== "/api/strategies/actif" && TOUCHES.some((x) => k.startsWith(x)) });

/** Le tableau des projets : une lecture partagée par la page et le menu. */
export function useTableau(frais = false) {
  return useQuery<Tableau>({ queryKey: CLE_TABLEAU, staleTime: frais ? 0 : 60_000, throwOnError: false });
}
export function useStrategie(projectId: number) {
  return useQuery<VueStrategie>({ queryKey: cleStrategie(projectId), staleTime: 30_000, throwOnError: false });
}
