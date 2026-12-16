// Branchement réel de l'accueil d'un client (accueil-client.ts).
import { insertClientSchema } from "@shared/schema";
import { storage } from "../../storage";
import { depot } from "../agent/depot";
import { proposerHorsConversation } from "../agent/propositions";
import { filActifPour } from "../fil/interrupteur";
import { creerProjet } from "../projets/ecrire-projet";
import { creerTache } from "../taches/ecrire-tache";
import { NOM_OUTIL_ACCUEIL, preparerAccueil, type DepsAccueil } from "./accueil-client";
import { redigerBrief } from "./brief-client";
import { joursDe } from "./jours";

export const depsAccueil: DepsAccueil = {
  actif: filActifPour,
  lead: (userId, id) => storage.getLead(id, userId),
  jours: joursDe,
  async projetParent(userId, lead) {
    const campagne = lead.projectId || !lead.prospectionCampaignId ? null : await storage.getProspectionCampaign(lead.prospectionCampaignId);
    for (const id of [lead.projectId, campagne?.projectId]) {
      if (id && await storage.getProject(id, userId)) return id; // jamais le projet d'une autre, ni un projet supprimé
    }
    return (await storage.getPrimaryProject(userId))?.id ?? null;
  },
  projets: (userId) => storage.getProjects(userId),
  clients: (userId, projectId) => storage.getClients(userId, projectId),
  creerProjet: async (userId, donnees) => (await creerProjet(userId, donnees)).projet,
  creerClient: (userId, donnees) => storage.createClient(insertClientSchema.parse({ ...donnees, userId })),
  creerTache,
  rediger: (userId, leadId) => redigerBrief(userId, leadId),
  propositions: (userId) => depot.propositionsCreeesDepuis(userId, [NOM_OUTIL_ACCUEIL], new Date(0)),
  enAttente: (userId, maintenant) => depot.propositionsEnAttente(userId, [NOM_OUTIL_ACCUEIL], maintenant),
  proposer: (userId, args, maintenant) => proposerHorsConversation(userId, NOM_OUTIL_ACCUEIL, args, maintenant),
  completer: (userId, id, args) => depot.completerArguments(id, userId, args),
};

/** À l'arrière-plan : changer l'étape d'un prospect n'attend pas la suite, et n'échoue jamais à cause d'elle. */
export function lancerAccueil(userId: string, leadId: number): void {
  preparerAccueil(userId, leadId, new Date(), depsAccueil)
    .catch((e: any) => console.error(`[suites] accueil du prospect ${leadId} : ${String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 160)}`));
}
