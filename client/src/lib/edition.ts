// L'édito : données et actions de l'écran /edito.
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { EditionVue, SujetVue } from "@shared/edition";
import { apiRequest } from "@/lib/queryClient";

const PREFIXE = "/api/edition";
export const cleEdition = (jour?: string) => [`${PREFIXE}${jour ? `?jour=${encodeURIComponent(jour)}` : ""}`];

export function useEdition(jour?: string) {
  return useQuery<EditionVue>({
    queryKey: cleEdition(jour),
    // Pendant la préparation, la page se met à jour seule ; ensuite, plus rien à attendre.
    refetchInterval: (q) => (q.state.data?.statut === "en_preparation" ? 30_000 : false),
  });
}

export function useRafraichirEdition() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ predicate: (q) => { const c = String(q.queryKey[0] ?? ""); return c.startsWith(PREFIXE) && c !== `${PREFIXE}/actif`; } });
}

export const editionApi = {
  ecarter: (id: number, raison?: string) => apiRequest("POST", `${PREFIXE}/sujets/${id}/ecarter`, raison ? { raison } : {}),
  reprendre: (id: number) => apiRequest("POST", `${PREFIXE}/sujets/${id}/reprendre`),
  ajouterMagazine: (url: string, nom: string) => apiRequest("POST", `${PREFIXE}/magazines`, { url, nom }, { timeoutMs: 45_000 }),
  activerMagazine: (url: string, actif: boolean) => apiRequest("PATCH", `${PREFIXE}/magazines`, { url, actif }),
};

/** Les sujets proposés et ceux qu'elle a écartés, à leur place : un geste ne fait pas sauter la page. */
export const sujetsAffiches = (e: Pick<EditionVue, "sujets" | "ecartes">): SujetVue[] => [...e.sujets, ...e.ecartes].sort((a, b) => a.rang - b.rang);

/** « Mixa, Crème Niacinamide », sans répéter la marque quand la campagne la nomme déjà. */
export const nomSujet = (s: Pick<SujetVue, "marque" | "campagne">): string =>
  !s.marque || s.campagne.toLowerCase().includes(s.marque.toLowerCase()) ? s.campagne : `${s.marque}, ${s.campagne}`;

/** « : », « ; », « ? » et les guillemets ne se retrouvent pas seuls en début ou en fin de ligne. */
export const insecables = (t: string): string => t.replace(/ (?=[:;?!»])/g, "\u00a0").replace(/« /g, "«\u00a0");

const ERREURS = ["adresse", "deja", "illisible"] as const;
/** Le code d'erreur rendu par le serveur (« 422: {"erreur":"illisible"} »), ou null. */
export function erreurMagazine(e: unknown): (typeof ERREURS)[number] | null {
  const lu = String(e instanceof Error ? e.message : e).match(/"erreur"\s*:\s*"(\w+)"/)?.[1];
  return ERREURS.find((x) => x === lu) ?? null;
}
