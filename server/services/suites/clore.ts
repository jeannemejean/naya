// « Sans suite » : plus rien ne part vers ce prospect, et rien ne reste à faire pour lui.
// Réversible : changer son étape sur sa fiche suffit.
import { storage } from "../../storage";
import { RAISON_SANS_SUITE } from "../prospection-validation";
import { synchroniserValidationsProspection } from "../prospection-verification";
import { archiverTachesDuProspect } from "./taches";

/** La séquence d'un prospect « Sans suite » s'arrête. Le robot le revérifie aussi avant chaque envoi. */
export async function arreterSansSuite(leadId: number): Promise<void> {
  const st = await storage.getLeadSequenceState(leadId);
  if (st && ["active", "awaiting_linkedin"].includes(st.status)) await storage.suspendreSequence(leadId, RAISON_SANS_SUITE);
}

export async function cloreProspect(userId: string, leadId: number): Promise<boolean> {
  const lead = await storage.updateLead(leadId, userId, { stage: "no_follow" } as any);
  if (!lead) return false;
  await arreterSansSuite(leadId);
  await archiverTachesDuProspect(leadId, userId);
  if (lead.prospectionCampaignId) {
    synchroniserValidationsProspection(userId, undefined, { campaignId: lead.prospectionCampaignId })
      .catch((e: any) => console.error("[suites] synchro tâche de validation :", e?.message ?? e));
  }
  return true;
}
