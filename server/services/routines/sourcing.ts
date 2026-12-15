/**
 * Routine `sourcing_prospects` : chaque jour, pour une campagne active, Naya cherche des
 * prospects (Bright Data, requêtes dérivées de l'objectif de la campagne) jusqu'à la cible,
 * puis prépare tous les prospects neufs (audit, brief, tous les messages) à valider.
 *
 * Rien ne part sans la validation de l'utilisatrice : cette routine n'enrôle jamais.
 * Coûts bornés : un passage par jour, plafond d'appels SERP de sourcerCampagne, préparation
 * limitée par la limite LinkedIn hebdomadaire.
 */
import type { Routine } from "@shared/schema";
import { storage } from "../../storage";
import { sourcerCampagne } from "../prospection-pipeline";
import { preparerCampagne } from "../prospection/preparation-auto";
import { serpConfigured } from "../serp";
import { gardeDepense } from "./garde";
import { resumeSourcing, rechercheEnPanne } from "./sourcing-resume";
import type { ResultatPassage } from "./types";

export const KIND_SOURCING = "sourcing_prospects";
export const cleSourcing = (campaignId: number) => `campaign:${campaignId}`;

export async function executerSourcing(routine: Routine): Promise<ResultatPassage> {
  const campaignId = Number((routine.cible as any)?.campaignId);
  const campaign: any = Number.isInteger(campaignId) ? await storage.getProspectionCampaign(campaignId) : null;
  if (!campaign || campaign.userId !== routine.userId) {
    return { statut: "rien_a_faire", resume: "Cette campagne n'existe plus : routine arrêtée.", desactiver: true };
  }
  if (campaign.status !== "active") {
    return { statut: "rien_a_faire", resume: "Campagne en pause : aucune recherche aujourd'hui." };
  }
  // Jamais de dépense pour un compte sans accès actif, ni au-delà du budget IA du mois :
  // mêmes règles que les recherches lancées à la main.
  const refus = await gardeDepense(routine.userId);
  if (refus) return refus;
  if (!serpConfigured()) {
    return { statut: "erreur", resume: "Bright Data n'est pas configuré (clé absente) : aucune recherche lancée." };
  }

  const s = await sourcerCampagne(routine.userId, campaign);
  if (rechercheEnPanne(s.appels, s.erreursRecherche ?? 0)) {
    // Panne côté plateforme (clé, zone, service) : l'utilisatrice n'y peut rien. On le journalise
    // pour l'exploitation, sans la notifier chaque jour.
    console.error(`[routines/sourcing] recherche en panne (campagne ${campaign.id}) : ${s.derniereErreurRecherche ?? "raison inconnue"}`);
    return {
      statut: "erreur",
      resume: "La recherche automatique est indisponible pour le moment : Naya réessaiera demain.",
      details: { appels: s.appels, erreurs: s.erreursRecherche, raison: s.derniereErreurRecherche ?? null },
    };
  }

  // Préparation : TOUS les prospects neufs de la campagne (y compris ceux importés avant et pas
  // encore préparés), avec tous leurs messages, dans la limite LinkedIn de la semaine. Le passage
  // automatique (toutes les 5 min) fait de même pour les prospects ajoutés autrement.
  const { prepares, etat: enrichissement } = await preparerCampagne(routine.userId, campaign);

  const details = {
    importes: s.imported, prepares, cible: s.cible, reserve: s.reserve, appels: s.appels,
    erreursRecherche: s.erreursRecherche ?? 0,
  };
  const nom = campaign.name ? `${campaign.name} : ` : "";
  if (s.imported === 0 && prepares === 0) {
    const pause = enrichissement === "limite" ? " Préparation en pause : limite LinkedIn de la semaine atteinte."
      : enrichissement === "erreur" ? " La préparation des messages a échoué, elle sera retentée demain." : "";
    const base = s.reserveSuffisante
      ? `Réserve suffisante : ${s.reserve} prospects attendent déjà d'être contactés.`
      : resumeSourcing({ importes: 0, prepares: 0, enrichissement: "ok" });
    return { statut: "rien_a_faire", resume: `${nom}${base}${pause}`, details };
  }
  return { statut: "ok", resume: `${nom}${resumeSourcing({ importes: s.imported, prepares, enrichissement })}`, details, notifier: true };
}
