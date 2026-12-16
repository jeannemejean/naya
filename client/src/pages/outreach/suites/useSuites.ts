// Lectures et gestes des suites (routes de server/routes-suites.ts). Hors du fil, elles répondent
// 404 : rien n'est rendu. Après chaque geste, les lectures se refont (voir useOutreach.ts).
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { BilanSuites, Brouillon, DemandeValidation, SuiteAVenir, SuitesDuProspect } from "@shared/suites";
import { lotsDe } from "../dialogs/suppression-messages";
import { attendreAccueil } from "./suites-logique";

/** Les cartes écrivent l'erreur sous le geste : pas de toast en plus (voir queryClient.ts). */
const ERREUR_GEREE = { erreurGeree: true };
const LOT = 500; // maximum accepté par la route

async function lire<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { credentials: "include" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}
const OPTIONS = { retry: false, throwOnError: false, staleTime: 30_000 } as const;

export function useSuitesCampagne(campagneId: number): SuiteAVenir[] {
  const url = `/api/suites?campagneId=${campagneId}`;
  return useQuery<{ suites: SuiteAVenir[] } | null>({ queryKey: [url], queryFn: () => lire(url), ...OPTIONS }).data?.suites ?? [];
}

/** `signe` : la proposition d'accueil s'écrit en quelques secondes, on la guette un moment. */
export function useSuitesProspect(leadId: number, signe: boolean): SuitesDuProspect | null {
  const url = `/api/suites/leads/${leadId}`;
  return useQuery<SuitesDuProspect | null>({
    queryKey: [url], queryFn: () => lire(url), ...OPTIONS,
    refetchInterval: ({ state }) => attendreAccueil({
      signe: signe && !!state.data, arrivee: !!state.data?.accueil, lectures: state.dataUpdateCount + state.errorUpdateCount,
    }),
  }).data ?? null;
}

/** Une suite validée peut créer un client, un projet, des tâches, et changer l'étape du prospect. */
const TOUCHEES = ["/api/leads", "/api/tasks", "/api/projects", "/api/clients"];
const rafraichir = () => queryClient.invalidateQueries({ predicate: (q) => TOUCHEES.some((url) => String(q.queryKey[0]).startsWith(url)) });

export const useValiderSuites = () =>
  useMutation<BilanSuites, Error, DemandeValidation[]>({
    meta: ERREUR_GEREE,
    mutationFn: async (demandes) => {
      const bilan: BilanSuites = { faites: [], refus: [] };
      for (const suites of lotsDe(demandes, LOT)) {
        const b: BilanSuites = await (await apiRequest("POST", "/api/suites/valider", { suites })).json();
        bilan.faites.push(...b.faites);
        bilan.refus.push(...b.refus);
      }
      return bilan;
    },
    onSettled: rafraichir,
  });

export const useRepondreAccueil = (propositionId: number) =>
  useMutation<{ reussis?: string[]; echecs?: string[] }, Error, { lignes: number[] } | "non_merci">({
    meta: ERREUR_GEREE,
    mutationFn: async (r) => (r === "non_merci"
      ? await apiRequest("POST", `/api/agent/propositions/${propositionId}/annuler`)
      : await apiRequest("POST", `/api/agent/propositions/${propositionId}/valider`, r)).json(),
    onSettled: rafraichir,
  });

/** Le message du jour : écrit à la première ouverture, relu ensuite. Un refus rend sa raison. */
export const useBrouillonSuite = () =>
  useMutation<{ ok: true; brouillon: Brouillon } | { ok: false; raison: string }, Error, number>({
    meta: ERREUR_GEREE,
    mutationFn: async (tacheId) => {
      const res = await fetch(`/api/suites/taches/${tacheId}/brouillon`, { method: "POST", credentials: "include" });
      const corps = await res.json().catch(() => null);
      return res.ok ? { ok: true, brouillon: corps } : { ok: false, raison: corps?.message ?? "echec" };
    },
  });

export const useSuiteEnvoyee = () =>
  useMutation<unknown, Error, { tacheId: number; message: Brouillon }>({
    meta: ERREUR_GEREE,
    mutationFn: ({ tacheId, message }) =>
      apiRequest("POST", `/api/suites/taches/${tacheId}/envoyee`, { texte: message.texte, ...(message.sujet ? { sujet: message.sujet } : {}) }),
    onSettled: rafraichir,
  });
