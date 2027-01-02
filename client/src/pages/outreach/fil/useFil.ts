// Lectures et gestes du fil (routes de server/routes-prospection-fil.ts). Après chaque geste terminé,
// les lectures affichées se refont d'elles-mêmes (useOutreach.ts).
import { useMutation, useQuery } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { AcceptationEnvoi, BilanProgrammation, EtapeFil, VueFil, VueRelire } from "@shared/fil-prospection";
import { invaliderLecturesDeSuivi } from "../useOutreach";

const LECTURE = { staleTime: 0, throwOnError: false } as const;
/** L'écran dit lui-même ce qui n'a pas marché, avec ses mots. */
const ERREUR_GEREE = { erreurGeree: true };
const campagne = (id: number, fin: string) => `/api/prospection/campaigns/${id}/${fin}`;
export const cleFil = (campagneId?: number) => (campagneId ? `/api/prospection/fil?campagneId=${campagneId}` : "/api/prospection/fil");
export const cleRelire = (campagneId: number) => campagne(campagneId, "relire");

/** Sans campagne : les comptes de toutes. Les réponses et les envois arrivent sans clic de l'écran. */
export const useFil = (campagneId?: number) =>
  useQuery<VueFil>({ queryKey: [cleFil(campagneId)], ...LECTURE, refetchInterval: 60_000 });
export const useRelire = (campagneId: number, actif = true) =>
  useQuery<VueRelire>({ queryKey: [cleRelire(campagneId)], enabled: actif, ...LECTURE });

const poster = async <T>(url: string, corps: unknown): Promise<T> => (await apiRequest("POST", url, corps)).json();
/** Les fiches affichées portent l'étape et l'adresse ; le serveur tient à jour la tâche « Valider les messages ». */
const relireFiches = () => Promise.all(["/api/leads", "/api/tasks", "/api/tasks/range"].map((cle) => queryClient.invalidateQueries({ queryKey: [cle] })));

export const useProgrammer = (campagneId: number) =>
  useMutation<BilanProgrammation, Error, { leadIds: number[]; accepter?: AcceptationEnvoi[] }>({
    meta: ERREUR_GEREE, mutationFn: (corps) => poster(campagne(campagneId, "programmer"), corps), onSettled: relireFiches,
  });
/** Hors composant : « Annuler » doit marcher même quand l'écran d'où il vient est refermé. */
export async function deprogrammer(campagneId: number, leadIds: number[]): Promise<{ retires: number[]; partis: number[] }> {
  try { return await poster(campagne(campagneId, "deprogrammer"), { leadIds }); }
  finally { void invaliderLecturesDeSuivi(); void relireFiches(); }
}
export const useTrier = (campagneId: number) =>
  useMutation<{ gardes: number[]; ecartes: number[] }, Error, { garder: number[]; ecarter: number[] }>({
    meta: ERREUR_GEREE, mutationFn: (corps) => poster(campagne(campagneId, "tri"), corps), onSettled: relireFiches,
  });
export const useRythme = (campagneId: number) =>
  useMutation<{ parJour: number }, Error, number>({ mutationFn: (parJour) => poster(campagne(campagneId, "rythme"), { parJour }) });
export const useRajouter = () =>
  useMutation<{ etape: EtapeFil }, Error, { id: number; raison?: string; email?: string }>({
    meta: ERREUR_GEREE, mutationFn: ({ id, ...corps }) => poster(`/api/leads/${id}/rajouter`, corps), onSettled: relireFiches,
  });
/** Écarter, ou revenir à l'étape d'avant. */
export async function changerEtape(leadId: number, stage: string): Promise<void> {
  try { await apiRequest("PATCH", `/api/leads/${leadId}`, { stage }); }
  finally { void invaliderLecturesDeSuivi(); void relireFiches(); }
}

/** La raison d'un refus : apiRequest lève « 409: {"message":"campagne_en_pause"} ». */
export function codeRefus(erreur: unknown): string | null {
  const brut = erreur instanceof Error ? erreur.message : "";
  try { const m = JSON.parse(brut.slice(brut.indexOf("{"))).message; return typeof m === "string" ? m : null; } catch { return null; }
}
