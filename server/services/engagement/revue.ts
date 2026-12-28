/**
 * Chantier C : la revue de la semaine, en atelier. L'utilisatrice voit chaque personne en attente
 * avec ses messages déjà écrits (modifiables par PATCH /api/leads/:id), coche celles qu'elle retient,
 * peut changer leur campagne, puis valide la sélection. Cocher vaut accord pour la personne ET
 * ses messages ; une personne non cochée est écartée. Rien ne part d'ici : l'envoi (une salve) se
 * lance à la main dans la campagne.
 */
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { engagementPersonnes, engagementPosts, leads, prospectionCampaigns, tasks } from "@shared/schema";
import { cochee } from "../taches/jour-fait";
import { rejuger, resteARevoir } from "../prospection/qualite";

export type MessageRevue = { canal: "linkedin" | "email"; stepId: number | null; texte: string; aRevoir: boolean };
export type LigneRevue = {
  id: number; nom: string | null; titre: string | null; profilUrl: string | null;
  reseau: string; compte: string; reaction: string; postExtrait: string | null; postForme: string | null;
  raison: string | null; campagneId: number | null; leadId: number; messages: MessageRevue[]; dejaValide: boolean;
};

type Attente = {
  id: number; cle: string; nom: string | null; titre: string | null; profilUrl: string | null; reseau: string; compte: string;
  reaction: string; postCle: string | null; postForme: string | null; raison: string | null; campagneId: number | null; leadId: number | null;
};

export interface DepsRevue {
  enAttente(userId: string): Promise<Attente[]>;
  leads(userId: string, ids: number[]): Promise<Map<number, any>>;
  messages(userId: string, lead: any): Promise<MessageRevue[]>;
  campagnes(userId: string): Promise<{ id: number; nom: string }[]>;
  extraits(userId: string, cles: string[]): Promise<Map<string, string>>;
  majPersonne(id: number, patch: Record<string, unknown>): Promise<void>;
  /** Change la campagne du prospect et refait ses messages ; false si impossible. */
  deplacer(userId: string, leadId: number, campagneId: number): Promise<boolean>;
  accepterARevoir(userId: string, leadId: number): Promise<void>;
  valider(userId: string, leadId: number): Promise<void>;
  archiverLead(userId: string, leadId: number): Promise<void>;
  cocherRevue(userId: string): Promise<void>;
}

/** Les lignes visibles : en attente, avec un prospect toujours là (ni supprimé, ni archivé). */
async function visibles(userId: string, deps: DepsRevue): Promise<{ a: Attente; lead: any }[]> {
  const attente = (await deps.enAttente(userId)).filter((a) => a.leadId != null);
  const ls = await deps.leads(userId, attente.map((a) => a.leadId!));
  return attente.map((a) => ({ a, lead: ls.get(a.leadId!) })).filter((x) => x.lead && !x.lead.archivedAt);
}

export async function vueRevue(userId: string, deps: DepsRevue): Promise<{ personnes: LigneRevue[]; campagnes: { id: number; nom: string }[] }> {
  const vis = await visibles(userId, deps);
  const extraits = await deps.extraits(userId, vis.map((x) => x.a.postCle).filter((c): c is string => !!c));
  const personnes: LigneRevue[] = [];
  for (const { a, lead } of vis) {
    personnes.push({
      id: a.id, nom: a.nom, titre: a.titre, profilUrl: a.profilUrl, reseau: a.reseau, compte: a.compte, reaction: a.reaction,
      postExtrait: a.postCle ? extraits.get(a.postCle) ?? null : null, postForme: a.postForme, raison: a.raison,
      campagneId: lead.prospectionCampaignId ?? a.campagneId, leadId: lead.id,
      messages: await deps.messages(userId, lead), dejaValide: !!lead.validatedAt,
    });
  }
  return { personnes, campagnes: await deps.campagnes(userId) };
}

/** `campagnes` : celles des personnes retenues, où l'envoi reste à lancer. */
export interface BilanRevue { retenus: number; ecartes: number; aRelire: number; campagnes: { id: number; nom: string }[] }

export async function validerRevue(
  userId: string, corps: { retenus: number[]; campagnes?: Record<number, number> }, deps: DepsRevue,
): Promise<BilanRevue> {
  const vis = await visibles(userId, deps);
  const coches = new Set((corps.retenus ?? []).map(Number));
  const campagnes = await deps.campagnes(userId);
  const campagnesValides = new Set(campagnes.map((c) => c.id));
  const bilan = { retenus: 0, ecartes: 0, aRelire: 0 };
  const aLancer = new Set<number>();
  for (const { a, lead } of vis) {
    if (!coches.has(a.id)) {
      // Validée ailleurs (page de la campagne) : déjà retenue, on ne l'écarte pas.
      if (lead.validatedAt) { await deps.majPersonne(a.id, { statut: "retenu" }); continue; }
      await deps.archiverLead(userId, lead.id);
      await deps.majPersonne(a.id, { statut: "ecarte" });
      bilan.ecartes++;
      continue;
    }
    const voulue = corps.campagnes?.[a.id];
    if (voulue != null && campagnesValides.has(voulue) && voulue !== lead.prospectionCampaignId) {
      // Nouvelle campagne = nouveaux messages, que l'utilisatrice n'a pas lus : la personne reste
      // dans la revue, à relire. Valider, c'est avoir vu les messages qui partiront.
      if (await deps.deplacer(userId, lead.id, voulue)) await deps.majPersonne(a.id, { campagneId: voulue });
      bilan.aRelire++;
      continue;
    }
    await deps.accepterARevoir(userId, lead.id);
    await deps.valider(userId, lead.id);
    await deps.majPersonne(a.id, { statut: "retenu" });
    bilan.retenus++;
    if (lead.prospectionCampaignId != null) aLancer.add(lead.prospectionCampaignId);
  }
  await deps.cocherRevue(userId);
  return { ...bilan, campagnes: campagnes.filter((c) => aLancer.has(c.id)) };
}

export const depsRevue: DepsRevue = {
  async enAttente(userId) {
    return db.select({
      id: engagementPersonnes.id, cle: engagementPersonnes.cle, nom: engagementPersonnes.nom, titre: engagementPersonnes.titre,
      profilUrl: engagementPersonnes.profilUrl, reseau: engagementPersonnes.reseau, compte: engagementPersonnes.compte,
      reaction: engagementPersonnes.reaction, postCle: engagementPersonnes.postCle, postForme: engagementPersonnes.postForme,
      raison: engagementPersonnes.raison, campagneId: engagementPersonnes.campagneId, leadId: engagementPersonnes.leadId,
    }).from(engagementPersonnes).where(and(eq(engagementPersonnes.userId, userId), eq(engagementPersonnes.statut, "en_attente")));
  },
  async leads(userId, ids) {
    if (!ids.length) return new Map();
    const l = await db.select().from(leads).where(and(eq(leads.userId, userId), inArray(leads.id, ids)));
    return new Map(l.map((x) => [x.id, x]));
  },
  async messages(userId, lead) {
    const [{ storage }, { roleDeTouche }] = await Promise.all([import("../../storage"), import("../sequence-message")]);
    const steps: any[] = lead.prospectionCampaignId ? await storage.getSequenceSteps(lead.prospectionCampaignId).catch(() => []) : [];
    const out: MessageRevue[] = [];
    for (const canal of ["linkedin", "email"] as const) {
      const step = steps.find((s) => s.channel === canal);
      const cache: any = step ? await storage.getLeadStepMessage(lead.id, step.id).catch(() => undefined) : undefined;
      const texte = cache?.body ?? (canal === "linkedin" ? lead.linkedinMessage : lead.emailMessage);
      if (texte) out.push({ canal, stepId: step?.id ?? null, texte, aRevoir: !!step && resteARevoir(rejuger(cache, { role: roleDeTouche(steps, steps.indexOf(step)), canal, entreprise: lead.company })) });
    }
    return out;
  },
  async campagnes(userId) {
    const l = await db.select({ id: prospectionCampaigns.id, nom: prospectionCampaigns.name }).from(prospectionCampaigns)
      .where(and(eq(prospectionCampaigns.userId, userId), eq(prospectionCampaigns.status, "active")));
    return l;
  },
  async extraits(userId, cles) {
    if (!cles.length) return new Map();
    const l = await db.select({ cle: engagementPosts.cle, texte: engagementPosts.texte }).from(engagementPosts)
      .where(and(eq(engagementPosts.userId, userId), inArray(engagementPosts.cle, cles)));
    return new Map(l.map((x) => [x.cle, (x.texte ?? "").replace(/\s+/g, " ").trim().slice(0, 160)]));
  },
  // Sans toucher à updatedAt : c'est la date de la réaction, pas celle de la revue.
  async majPersonne(id, patch) {
    await db.update(engagementPersonnes).set(patch as any).where(eq(engagementPersonnes.id, id));
  },
  async deplacer(userId, leadId, campagneId) {
    const [{ storage }, { enrichProspects }] = await Promise.all([import("../../storage"), import("../prospection-pipeline")]);
    const campagne: any = await storage.getProspectionCampaign(campagneId);
    if (!campagne || campagne.userId !== userId) return false;
    await storage.purgeUneditedLeadStepMessages(leadId).catch(() => {});
    await storage.updateLead(leadId, userId, { prospectionCampaignId: campagneId, linkedinMessage: null, emailMessage: null } as any);
    await enrichProspects(userId, campagne, [leadId]).catch((e: any) => console.error("[engagement] déplacement", leadId, e?.message));
    const lead: any = await storage.getLead(leadId, userId);
    return !!lead && lead.prospectionCampaignId === campagneId && !!(lead.linkedinMessage || lead.emailMessage);
  },
  async accepterARevoir(userId, leadId) {
    const [{ storage }, { accepterMessagesARevoir }] = await Promise.all([import("../../storage"), import("../prospection/edition-lead")]);
    const lead = await storage.getLead(leadId, userId);
    if (lead) await accepterMessagesARevoir(userId, lead);
  },
  async valider(userId, leadId) {
    const [{ storage }, { tracerValidation }] = await Promise.all([import("../../storage"), import("../prospection/edition-lead")]);
    const lead = await storage.updateLead(leadId, userId, { validatedAt: new Date() } as any);
    if (lead) await tracerValidation(userId, lead).catch(() => {});
  },
  async archiverLead(userId, leadId) {
    await db.update(leads).set({ archivedAt: new Date() } as any).where(and(eq(leads.id, leadId), eq(leads.userId, userId)));
  },
  async cocherRevue(userId) {
    await db.update(tasks).set(cochee() as any)
      .where(and(eq(tasks.userId, userId), eq(tasks.source, "engagement"), eq(tasks.completed, false)));
  },
};

