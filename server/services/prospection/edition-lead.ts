/**
 * Éditions et validations faites depuis la fiche prospect (champs linkedinMessage et
 * emailMessage) : elles sont recopiées dans le cache de la première touche du canal (ce qui
 * est validé est ce qui part) et tracées comme matière d'apprentissage.
 * Ne fait jamais échouer la requête appelante : les erreurs sont journalisées.
 */
import { storage } from "../../storage";
import { roleDeTouche } from "../sequence-message";
import { extraireSiPret } from "./regles-apprises";
import { estBloquant, rejuger, resteARevoir } from "./qualite";
import { estLeadTest } from "../prospection-mode-test";
import { messageHorsLangue, raisonHorsLangue } from "@shared/language";
import { langueDuProspect } from "@shared/langue-prospect";

const CHAMPS = [
  { champ: "linkedinMessage", canal: "linkedin" },
  { champ: "emailMessage", canal: "email" },
] as const;

async function contexte(userId: string, lead: any) {
  if (!lead?.prospectionCampaignId) return null;
  // Un prospect test (mode test) n'est jamais matière d'apprentissage.
  if (estLeadTest(lead)) return null;
  const campaign: any = await storage.getProspectionCampaign(lead.prospectionCampaignId);
  if (!campaign || campaign.userId !== userId) return null;
  const steps: any[] = await storage.getSequenceSteps(campaign.id);
  return { campaign, steps, projectId: (campaign.projectId ?? null) as number | null };
}

export async function tracerEditionMessages(userId: string, avant: any, updates: Record<string, any>): Promise<void> {
  try {
    const modifs = CHAMPS.filter(({ champ }) =>
      typeof updates?.[champ] === "string" && updates[champ].trim() && updates[champ].trim() !== String(avant?.[champ] ?? "").trim());
    if (modifs.length === 0) return;
    const c = await contexte(userId, avant);
    if (!c) return;
    for (const { champ, canal } of modifs) {
      const index = c.steps.findIndex((s) => s.channel === canal);
      if (index < 0) continue;
      const step = c.steps[index];
      const cache: any = await storage.getLeadStepMessage(avant.id, step.id);
      const body = updates[champ].trim();
      await storage.upsertLeadStepMessage({ leadId: avant.id, stepId: step.id, subject: cache?.subject ?? null, body, edited: true, qualite: "ok" } as any);
      await storage.addMessageFeedback({
        userId, projectId: c.projectId, campaignId: c.campaign.id, leadId: avant.id, stepId: step.id,
        role: roleDeTouche(c.steps, index), action: "modifie", original: avant?.[champ] ?? cache?.body ?? null, final: body,
      });
    }
    void extraireSiPret(userId, c.projectId);
  } catch (e: any) {
    console.error("[prospection/edition] traçage échoué :", e?.message);
  }
}

export async function tracerValidation(userId: string, lead: any): Promise<void> {
  try {
    const c = await contexte(userId, lead);
    if (!c) return;
    for (const { canal } of CHAMPS) {
      const index = c.steps.findIndex((s) => s.channel === canal);
      if (index < 0) continue;
      const step = c.steps[index];
      const cache: any = await storage.getLeadStepMessage(lead.id, step.id);
      if (!cache?.body || cache.edited) continue; // une édition est déjà tracée comme « modifié »
      // Un message fautif, ou sur lequel la relecture garde une réserve, ne devient jamais un exemple.
      if (cache.qualite === "a_revoir" || cache.defauts?.length) continue;
      await storage.addMessageFeedback({
        userId, projectId: c.projectId, campaignId: c.campaign.id, leadId: lead.id, stepId: step.id,
        role: roleDeTouche(c.steps, index), action: "valide_tel_quel", original: cache.body, final: cache.body,
      });
    }
  } catch (e: any) {
    console.error("[prospection/validation] traçage échoué :", e?.message);
  }
}

export interface TouchesARevoir { stepId: number; canal: string; defauts: Array<{ code: string; raison: string }> }

/**
 * Premières touches générées encore « à revoir » (non éditées) : elles ne partiront pas. Et tout
 * message pas encore parti, même écrit à la main, qui n'est pas dans la langue du prospect. PURE.
 */
export function touchesARevoir(c: {
  lead: any; campaign: any; steps: any[]; messageDe: (stepId: number) => any; partis: ReadonlySet<number>;
}): TouchesARevoir[] {
  const out: TouchesARevoir[] = [];
  const { langue } = langueDuProspect(c.lead, c.campaign);
  const premieres = new Set(CHAMPS.map(({ canal }) => c.steps.find((s) => s.channel === canal)?.id));
  for (const [i, step] of c.steps.entries()) {
    const cache: any = rejuger(c.messageDe(step.id), {
      role: roleDeTouche(c.steps, i), canal: step.channel === "linkedin" ? "linkedin" : "email", entreprise: c.lead.company,
    });
    if (!cache?.body) continue;
    const signales = premieres.has(step.id) && resteARevoir(cache);
    const defauts = signales && Array.isArray(cache.defauts) ? cache.defauts.filter(estBloquant) : [];
    const horsLangue = !!langue && !c.partis.has(step.stepOrder) && messageHorsLangue(cache.body, langue);
    if (horsLangue && !defauts.some((d: any) => d?.code === "langue")) defauts.push({ code: "langue", raison: raisonHorsLangue(langue!) });
    if (signales || horsLangue) out.push({ stepId: step.id, canal: step.channel, defauts });
  }
  return out;
}

export async function messagesARevoir(userId: string, lead: any): Promise<TouchesARevoir[]> {
  try {
    const c = await contexte(userId, lead);
    if (!c) return [];
    const partis = new Set((await storage.getStepSendsForLead(lead.id)).map((e) => e.stepOrder));
    const textes = new Map<number, any>();
    for (const s of c.steps) textes.set(s.id, await storage.getLeadStepMessage(lead.id, s.id));
    return touchesARevoir({ lead, campaign: c.campaign, steps: c.steps, messageDe: (id) => textes.get(id), partis });
  } catch (e: any) {
    console.error("[prospection/validation] lecture des messages à revoir échouée :", e?.message);
    return [];
  }
}

/**
 * « Valider quand même » : l'utilisatrice accepte ces textes tels quels. Ils deviennent des
 * textes choisis par elle (edited), donc envoyables, sans servir d'exemple de style.
 */
export async function accepterMessagesARevoir(userId: string, lead: any): Promise<number> {
  const touches = await messagesARevoir(userId, lead);
  for (const t of touches) {
    const cache: any = await storage.getLeadStepMessage(lead.id, t.stepId);
    if (!cache?.body) continue;
    await storage.upsertLeadStepMessage({
      leadId: lead.id, stepId: t.stepId, subject: cache.subject ?? null, body: cache.body, edited: true,
      qualite: "ok", defauts: t.defauts.length ? t.defauts : null,
    } as any);
  }
  return touches.length;
}
