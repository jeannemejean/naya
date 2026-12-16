import { MutationCache, QueryClient, QueryFunction } from "@tanstack/react-query";
import i18next from "i18next";
import { toast } from "@/hooks/use-toast";

export async function throwIfResNotOk(res: Response) {
 if (!res.ok) {
 const text = (await res.text()) || res.statusText;
 throw new Error(`${res.status}: ${text}`);
 }
}

// Vrai si l'erreur est un 401 (message « 401: … »). Exporté pour que les queryFn custom
// ET le mécanisme global d'exclusion (throwOnError) utilisent la MÊME détection.
export function is401(error: unknown): boolean {
 const msg = error instanceof Error ? error.message : String(error ?? "");
 return /^401\b/.test(msg);
}

/**
 * Faut-il remplacer l'écran par l'écran d'erreur ? Seulement quand il n'y a RIEN à montrer : un
 * rafraîchissement de fond raté (une mise en ligne, un réseau qui tousse) garde les données déjà
 * affichées. `null` est une réponse (« rien »), seul `undefined` veut dire « jamais chargé ».
 */
export function erreurBloquante(error: unknown, query: { state: { data: unknown } }): boolean {
 return !is401(error) && query.state.data === undefined;
}

export async function apiRequest(
 method: string,
 url: string,
 data?: unknown | undefined,
 opts?: { timeoutMs?: number },
): Promise<Response> {
 // Timeout optionnel (AbortController) pour les requêtes longues (ex. génération de campagne
 // ~135s) : au-delà de timeoutMs, on abandonne proprement (AbortError) au lieu d'attendre à l'infini.
 const controller = opts?.timeoutMs ? new AbortController() : undefined;
 const timer = opts?.timeoutMs ? setTimeout(() => controller!.abort(), opts.timeoutMs) : undefined;
 try {
 const res = await fetch(url, {
 method,
 headers: data ? { "Content-Type": "application/json" } : {},
 body: data ? JSON.stringify(data) : undefined,
 credentials: "include",
 signal: controller?.signal,
 });

 await throwIfResNotOk(res);
 return res;
 } finally {
 if (timer) clearTimeout(timer);
 }
}

type UnauthorizedBehavior = "returnNull" | "throw";
export const getQueryFn: <T>(options: {
 on401: UnauthorizedBehavior;
}) => QueryFunction<T> =
 ({ on401: unauthorizedBehavior }) =>
 async ({ queryKey }) => {
 const res = await fetch(queryKey[0] as string, {
 credentials: "include",
 });

 if (unauthorizedBehavior === "returnNull" && res.status === 401) {
 return null;
 }

 await throwIfResNotOk(res);
 // Un 200 au corps vide (ex. `res.json(undefined)` côté Express quand la ressource
 // n'existe pas) veut dire « rien » : `res.json()` lèverait « Unexpected end of JSON
 // input » et renverrait toute l'app sur l'ErrorBoundary. Un JSON invalide non vide,
 // lui, reste une vraie anomalie et lève.
 const text = await res.text();
 return text.trim() === "" ? null : JSON.parse(text);
 };

/**
 * Filet : un geste refusé par le serveur se voit toujours. Se tait quand le geste a son propre message
 * (`onError` de la mutation) ou quand l'écran montre déjà l'erreur à sa place (`meta.erreurGeree`). Un
 * toast d'échec posé par l'appelant (`mutate(x, { onError })`) remplace celui-ci : TOAST_LIMIT vaut 1.
 */
const mutationCache = new MutationCache({
 onError: (_erreur, _variables, _contexte, mutation) => {
 if (mutation.options.onError || mutation.meta?.erreurGeree) return;
 const secours = "Ça n'a pas marché. Réessaie dans un instant.";
 toast({ title: i18next.isInitialized ? i18next.t("common.gesteRate") : secours, variant: "destructive" });
 },
});

export const queryClient = new QueryClient({
 mutationCache,
 defaultOptions: {
 queries: {
 queryFn: getQueryFn({ on401: "throw" }),
 refetchInterval: false,
 refetchOnWindowFocus: false,
 staleTime: Infinity,
 retry: 1, // un retry pour absorber les aléas transitoires avant d'afficher une erreur
 // Les erreurs persistantes non-401 remontent à l'ErrorBoundary au lieu de laisser une UI
 // cassée/blanche, mais seulement au premier chargement (voir erreurBloquante). Le 401 reste
 // géré par le flux d'auth (pas d'écran d'erreur quand on est simplement déconnecté).
 throwOnError: erreurBloquante,
 },
 mutations: {
 retry: false,
 },
 },
});
