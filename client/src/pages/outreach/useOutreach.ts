// Hooks react-query pour le workspace Outreach — wrappers fins sur useQuery/useMutation,
// alignés sur les patterns réels du client (voir client/src/lib/queryClient.ts et
// client/src/pages/outreach.tsx) : queryKey[0] == URL fetchée (cookie auth), apiRequest(method,
// url, data?) pour les mutations.
import { useQuery, useMutation } from "@tanstack/react-query";
import { apiRequest, queryClient } from "@/lib/queryClient";
import type { Lead } from "@shared/schema";
import {
  lotsDe, urlSuppressionCampagne, issueSuppressionCampagneDepuisErreur, type IssueSuppressionCampagne,
} from "./dialogs/suppression-messages";
import type { SequenceStepDTO, StepAnalytics } from "./types";
import type { ProspectionStatusDTO } from "@/lib/prospection-widget";
import type { Suivi } from "./suivi-affichage";
import { estCleReponses } from "./useReponses";

// ─── Lectures de suivi : le fil des campagnes et celui d'une personne ───────
// Elles résument tout le reste : n'importe quelle modification (valider, inscrire, salve,
// réponse, déplacement…) peut les changer. Plutôt que de les invalider mutation par mutation,
// on les relit après chaque mutation terminée — seules celles affichées repartent.
const estLectureDeSuivi = (cle: unknown) => {
  const url = String(cle);
  return /^\/api\/leads\/\d+\/suivi$/.test(url) || /^\/api\/prospection\/campaigns\/\d+\/relire$/.test(url)
    || url.startsWith("/api/prospection/fil") || url.startsWith("/api/suites");
};
export const invaliderLecturesDeSuivi = () =>
  queryClient.invalidateQueries({ predicate: (q) => estLectureDeSuivi(q.queryKey[0]) });
queryClient.getMutationCache().subscribe((ev) => {
  if (ev.type === "updated" && (ev.action.type === "success" || ev.action.type === "error")) void invaliderLecturesDeSuivi();
});

/**
 * Relu à chaque ouverture (le serveur change tout sans mutation de l'écran : envois, réponses,
 * acceptations), et une erreur reste locale au lieu de remplacer la page entière.
 */
export const OPTIONS_LECTURE_SUIVI = { staleTime: 0, throwOnError: false } as const;
export const useSuivi = (leadId: number) =>
  useQuery<Suivi>({ queryKey: [`/api/leads/${leadId}/suivi`], ...OPTIONS_LECTURE_SUIVI });

// Écrire d'avance les messages manquants d'un prospect (aucun envoi).
export interface BilanPreparation { ecrits: number; tropProches: number; rates: number; briefIncomplet: boolean }
export const usePreparerMessages = () =>
  useMutation<BilanPreparation, Error, number>({
    meta: { erreurGeree: true }, // part tout seul à l'ouverture de la fiche ; le clic, lui, le dit
    mutationFn: (leadId) => apiRequest("POST", `/api/leads/${leadId}/preparer-messages`).then((r) => r.json()),
    onSettled: (_r, _e, leadId) => {
      queryClient.invalidateQueries({ queryKey: [`/api/leads/${leadId}/step-messages`] });
    },
  });

/** Langue des messages d'un prospect. `remplacer` : les textes écrits à la main dans l'autre langue aussi. */
export const useChoisirLangue = () =>
  useMutation<{ retires: number; gardes: number }, Error, { leadId: number; langue: "fr" | "en"; remplacer: boolean }>({
    meta: { erreurGeree: true },
    mutationFn: ({ leadId, langue, remplacer }) =>
      apiRequest("PATCH", `/api/leads/${leadId}/langue`, { langue, ...(remplacer ? { remplacer: true } : {}) }).then((r) => r.json()),
    onSuccess: (_r, { leadId }) => {
      queryClient.invalidateQueries({ queryKey: [`/api/leads/${leadId}/step-messages`] });
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
    },
  });


// ─── Queries ────────────────────────────────────────────────────────────────

export const useCampaigns = () => useQuery<any[]>({ queryKey: ["/api/prospection/campaigns"] });

export const useLeads = () => useQuery<Lead[]>({ queryKey: ["/api/leads"] });

export const useProspectionStatus = () =>
  useQuery<ProspectionStatusDTO>({ queryKey: ["/api/prospection/status"] });

export const useCampaign = (id: number) =>
  useQuery<any[], Error, any>({
    queryKey: ["/api/prospection/campaigns"],
    select: (all) => all.find((c: any) => c.id === id),
  });

export const useSequence = (id: number) =>
  useQuery<SequenceStepDTO[]>({ queryKey: [`/api/prospection/campaigns/${id}/sequence`] });

export const useAnalytics = (id: number) =>
  useQuery<StepAnalytics>({ queryKey: [`/api/prospection/campaigns/${id}/analytics`] });

// Consignes de rédaction GLOBALES (toutes campagnes) — stockées sur userPreferences.
export const useWritingInstructions = () =>
  useQuery<{ global: string }>({ queryKey: ["/api/prospection/writing-instructions"] });

// ─── Mutations ──────────────────────────────────────────────────────────────

// Génère le plan de séquence par IA — le backend renvoie { rationale, steps } (steps déjà
// persistées côté serveur), PAS un tableau nu.
export const useGenerateSequence = (id: number) =>
  useMutation<{ rationale: string; steps: SequenceStepDTO[] }, Error, void>({
    mutationFn: () =>
      apiRequest("POST", `/api/prospection/campaigns/${id}/generate-sequence`).then((r) => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/prospection/campaigns/${id}/sequence`] });
    },
  });

// Remplace toute la séquence — le PUT serveur sanitize channel (email|linkedin) et
// re-numérote stepOrder à partir des steps envoyées (server/routes.ts ~L6996).
export const useSaveSequence = (id: number) =>
  useMutation<SequenceStepDTO[], Error, Partial<SequenceStepDTO>[]>({
    mutationFn: (steps) =>
      apiRequest("PUT", `/api/prospection/campaigns/${id}/sequence`, { steps }).then((r) => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [`/api/prospection/campaigns/${id}/sequence`] });
    },
  });

export const useUpdateLead = () =>
  useMutation<Response, Error, { id: number; updates: Partial<Lead> }>({
    mutationFn: ({ id, updates }) => apiRequest("PATCH", `/api/leads/${id}`, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
    },
  });

// Enrichissement IA d'un prospect (audit + messages) — voir ancien outreach.tsx (git show
// 80a5a90) enrichMutation. Invalide aussi le statut de prospection (compteur hebdo LinkedIn).
export const useEnrichLead = () =>
  useMutation<Lead, Error, number>({
    mutationFn: (id) => apiRequest("POST", `/api/leads/${id}/enrich`).then((r) => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
      queryClient.invalidateQueries({ queryKey: ["/api/prospection/status"] });
    },
  });

// Déplacement groupé de prospects vers une autre campagne (barre d'actions du Pipeline).
export const useBulkMoveLeads = () =>
  useMutation<{ moved: number }, Error, { ids: number[]; campaignId: number }>({
    mutationFn: ({ ids, campaignId }) =>
      apiRequest("POST", "/api/leads/bulk-move", { ids, campaignId }).then((r) => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
    },
  });

// Suppression DÉFINITIVE (un ou plusieurs prospects) — fiche + tout l'historique côté serveur.
export interface ResultatSuppression {
  supprimes: number;
  ids: number[];
  refuses: { id: number; raison: "introuvable" | "envoi_en_cours" | "erreur" }[];
  bloques: number;
}
export { LOT_SUPPRESSION } from "./dialogs/suppression-messages";
export const useDeleteLeads = () =>
  useMutation<ResultatSuppression, Error, number[]>({
    // Lots de 100, l'un après l'autre : chaque prospect a de toute façon sa propre transaction.
    mutationFn: async (ids) => {
      const total: ResultatSuppression = { supprimes: 0, ids: [], refuses: [], bloques: 0 };
      for (const lot of lotsDe(ids)) {
        const r: ResultatSuppression = await apiRequest("POST", "/api/leads/bulk-delete", { ids: lot }).then((x) => x.json());
        total.supprimes += r.supprimes; total.ids.push(...r.ids); total.refuses.push(...r.refuses); total.bloques += r.bloques;
      }
      return total;
    },
    onSuccess: () => {
      // Le prospect disparaît de partout : listes, campagnes (inscriptions, aperçu, brouillons), réponses.
      queryClient.invalidateQueries({
        predicate: (q) => {
          const k = q.queryKey[0];
          // /api/tasks : les tâches « Répondre à X » du prospect sont supprimées avec lui.
          return typeof k === "string" && (k.startsWith("/api/leads") || k.startsWith("/api/prospection") || k.startsWith("/api/reponses") || k.startsWith("/api/tasks"));
        },
      });
    },
  });

// Suppression d'une campagne de prospection : ses prospects archivés, ou supprimés avec elle
// (case cochée). Ne lève jamais : un refus ou un échec revient comme une issue, que la boîte de
// confirmation dit elle-même (pas de toast générique en plus).
export const useDeleteProspectionCampaign = () =>
  useMutation<IssueSuppressionCampagne, Error, { id: number; supprimerProspects: boolean }>({
    mutationFn: async ({ id, supprimerProspects }) => {
      try {
        return await apiRequest("DELETE", urlSuppressionCampagne(id, supprimerProspects)).then((r) => r.json());
      } catch (e) {
        return issueSuppressionCampagneDepuisErreur(e);
      }
    },
    // Même un refus a pu supprimer une partie des prospects : tout se relit.
    onSettled: () => {
      queryClient.invalidateQueries({
        predicate: (q) => {
          const k = q.queryKey[0];
          return typeof k === "string" && (k.startsWith("/api/leads") || k.startsWith("/api/prospection") || k.startsWith("/api/reponses") || k.startsWith("/api/tasks"));
        },
      });
    },
  });

// Sauvegarde les consignes de rédaction GLOBALES (toutes campagnes).
export const useSaveWritingInstructions = () =>
  useMutation<Response, Error, { global: string }>({
    mutationFn: (payload) => apiRequest("PUT", "/api/prospection/writing-instructions", payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/prospection/writing-instructions"] });
    },
  });

// Mise à jour partielle d'une campagne (ex: messageInstructions par campagne).
export const useUpdateCampaign = (id: number) =>
  useMutation<Response, Error, Record<string, any>>({
    mutationFn: (updates) => apiRequest("PATCH", `/api/prospection/campaigns/${id}`, updates),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/prospection/campaigns"] });
    },
  });

// LinkedIn à envoyer à la main : « Je l'ai envoyé » ou « Passer cette étape ».
export const useLinkedInTaskAction = () =>
  useMutation<Response, Error, { id: number; quoi: "sent" | "skip" }>({
    mutationFn: ({ id, quoi }) => apiRequest("POST", `/api/outreach/${id}/linkedin-${quoi}`),
  });

// ─── Invitation LinkedIn acceptée à la main ─────────────────────────────────
export const useInvitationAcceptee = () =>
  useMutation<{ linkedinConnectedAt: string | null }, Error, number>({
    mutationFn: (leadId) => apiRequest("POST", `/api/leads/${leadId}/invitation-acceptee`).then((r) => r.json()),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
      queryClient.invalidateQueries({ queryKey: ["/api/prospection/status"] });
      queryClient.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith("/api/prospection/campaigns") });
    },
  });

// Mode test : un email test part tout de suite (prospect test créé, étape 1 seulement).
export interface ResultatEnvoiTest { ok: true; leadId: number; subject: string; body: string; secours: boolean }
export const useEnvoyerTest = (campaignId: number) =>
  useMutation<ResultatEnvoiTest, Error, { nom: string; email: string }>({
    mutationFn: (corps) =>
      apiRequest("POST", `/api/prospection/campaigns/${campaignId}/test-email`, corps).then((r) => r.json()),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/leads"] });
      queryClient.invalidateQueries({ predicate: (q) => estCleReponses(q.queryKey) });
    },
  });

// ─── Recherche d'e-mail (Icypeas) ─────────────────────────────────────────────
export const useEmailFinder = () =>
  useQuery<{ disponible: boolean }>({ queryKey: ["/api/prospection/email-finder"] });

export type IssueRechercheEmail =
  | { statut: "trouve"; email: string; fiabilite: "verifie" | "probable"; domaine: string }
  | { statut: "introuvable"; domaine: string };

export const useTrouverEmail = () =>
  useMutation<IssueRechercheEmail, Error, { id: number; domaine?: string }>({
    mutationFn: async ({ id, domaine }) =>
      (await apiRequest("POST", `/api/leads/${id}/find-email`, domaine ? { domaine } : {})).json(),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["/api/leads"] }),
  });
