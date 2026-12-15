// Écrire toute la séquence d'un prospect d'avance (cache lead_step_messages), AUCUN envoi.
// Partagé par l'aperçu, la fiche (« préparer les messages ») et la préparation automatique.
// Même résolution de signature et de consignes que l'envoi : le texte écrit d'avance est
// exactement celui qui partira. SignatureClientManquanteError si la signature manque.
import { storage } from "../../storage";
import { identiteCampagne, signatureCampagne } from "../connexions/resolution";
import { resolveFounderName } from "../prospection-pipeline";
import { generateStepMessage, combineInstructions, BriefIncompletError } from "../sequence-message";
import { preparerSequence } from "./preparer-sequence";

export async function contexteRedaction(userId: string, campaign: any) {
  const dna = await storage.getBrandDna(userId);
  const user = await storage.getUser(userId);
  const prefs = await storage.getUserPreferences(userId);
  const founderName = signatureCampagne(await identiteCampagne(userId, campaign.id, prefs), () => resolveFounderName(user, dna as any));
  return {
    campaignWithFounder: { ...campaign, founderName },
    instructions: combineInstructions((prefs as any)?.messageInstructions, (campaign as any)?.messageInstructions),
    senderLastName: (user as any)?.lastName ?? null,
  };
}

export async function ecrireSequence(userId: string, campaign: any, lead: any, force: boolean) {
  const steps = await storage.getSequenceSteps(campaign.id);
  const ctx = await contexteRedaction(userId, campaign);
  const allSteps = steps.map((s) => ({
    id: s.id, channel: s.channel, intention: s.intention ?? null,
    condition: s.condition ?? "always", bodyTemplate: (s as any).bodyTemplate ?? null,
    role: (s as any).role ?? null,
  }));
  const etapes = await preparerSequence(allSteps, (step, avant) => generateStepMessage(userId, {
    lead, campaign: ctx.campaignWithFounder, step, steps: allSteps, previousTexts: avant,
    senderLastName: ctx.senderLastName, useCache: !force, instructions: ctx.instructions,
  }), BriefIncompletError);
  for (const e of etapes) if (e.erreur) console.error('[prospection/ecrire-sequence] step failed', e.stepId);
  return { steps, etapes };
}
