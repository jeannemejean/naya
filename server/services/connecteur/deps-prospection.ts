// Connecteur Naya : branchements réels de la prospection (voir prospection.ts).
import { and, eq, inArray } from "drizzle-orm";
import { db } from "../../db";
import { campaignSequenceSteps, leadSequenceState, leadStepMessages } from "@shared/schema";
import { storage } from "../../storage";
import { prospectsParJourDerive } from "../prospection-pipeline";
import { routineSourcingPour } from "../routines/ordonnanceur";
import { synchroniserValidationsProspection } from "../prospection-verification";
import { CLE_LANGUE } from "@shared/langue-prospect";
import type { DepsProspection, EtapeVue } from "./prospection";

export const depsProspection: DepsProspection = {
  async projets(userId) {
    return (await storage.getProjects(userId, 200)).map((p: any) => ({ id: p.id, nom: p.name }));
  },
  async campagnes(userId) {
    return (await storage.getProspectionCampaigns(userId)).map((c: any) => ({
      id: c.id, nom: c.name, statut: c.status, projectId: c.projectId ?? null, canal: c.channel ?? null, audience: c.audience ?? null,
      marche: c.marche ?? null, langue: c.langue ?? null, offre: c.offer ?? null, angle: c.messageAngle ?? null, consignes: c.messageInstructions ?? null,
      cible: c.targetSector ?? null, brief: c.campaignBrief ?? null, signaux: c.buyingSignals ?? null,
    }));
  },
  async etapes(campagneId) {
    return (await storage.getSequenceSteps(campagneId)).map((s: any): EtapeVue => ({
      id: s.id, ordre: s.stepOrder, canal: s.channel === "linkedin" ? "linkedin" : "email", role: s.role ?? null,
      condition: s.condition ?? "always", delaiJours: s.delayDays ?? 0, intention: s.intention ?? null, objet: s.subjectTemplate ?? null,
    })).sort((a, b) => a.ordre - b.ordre);
  },
  async prospects(userId) {
    const [leads, etats] = await Promise.all([
      storage.getLeads(userId),
      db.select({ leadId: leadSequenceState.leadId }).from(leadSequenceState).where(eq(leadSequenceState.userId, userId)),
    ]);
    const enSequence = new Set(etats.map((e) => e.leadId));
    return leads.map((l: any) => ({
      id: l.id, nom: l.name, entreprise: l.company ?? null, linkedin: l.linkedinUrl ?? null, email: l.email ?? null,
      campagneId: l.prospectionCampaignId ?? null, etape: l.stage ?? null, valide: !!l.validatedAt, enSequence: enSequence.has(l.id),
      profil: l.enrichedProfile ?? null,
    }));
  },
  async consignesGlobales(userId) {
    const prefs: any = await storage.getUserPreferences(userId);
    return prefs?.messageInstructions || "";
  },
  async creerCampagne(userId, c) {
    // Même création que l'écran Naya (POST /api/prospection/campaigns).
    const prospectsPerDay = await prospectsParJourDerive(userId, c.projectId);
    const campagne: any = await storage.createProspectionCampaign({
      userId, projectId: c.projectId, name: c.nom, status: "active", targetSector: c.cible, channel: c.canal, audience: c.audience,
      offer: c.offre, prospectsPerDay, buyingSignals: c.signaux, campaignBrief: c.brief, messageAngle: c.angle,
      messageInstructions: c.consignes, marche: c.marche, langue: c.langue,
    } as any);
    await storage.ensureRoutine(routineSourcingPour(campagne, new Date()) as any)
      .catch((e: any) => console.error("[connecteur] routine de sourcing :", e?.message));
    return { id: campagne.id };
  },
  async ecrireEtapes(campagneId, userId, etapes) {
    await storage.replaceSequenceSteps(campagneId, userId, etapes);
  },
  async creerProspect(p) {
    const lead: any = await storage.createLead({
      userId: p.userId, projectId: p.projectId, prospectionCampaignId: p.campagneId, name: p.nom, company: p.entreprise, role: p.poste,
      sector: p.secteur, platform: p.linkedin ? "linkedin" : "email", linkedinUrl: p.linkedin, profileUrl: p.linkedin, email: p.email,
      status: "discovered", stage: p.complet ? "messages_ready" : "identified", score: "cold", notes: p.notes, tags: ["claude"],
      // Le robot d'envoi lit le pays ici (heures ouvrées du prospect) ; à défaut, le marché de la campagne.
      ...(p.pays || p.langue ? { enrichedProfile: {
        ...(p.langue ? { [CLE_LANGUE]: p.langue } : {}), ...(p.pays ? { linkedin: { raw: { country_code: p.pays } } } : {}),
      } } : {}),
    } as any);
    return { id: lead.id };
  },
  async majProspect(userId, id, p) {
    const avant: any = await storage.getLead(id, userId);
    if (!avant) return;
    const profil = avant.enrichedProfile && typeof avant.enrichedProfile === "object" ? avant.enrichedProfile : {};
    // Seulement ce qui est fourni : un second appel sans e-mail n'efface pas l'e-mail connu.
    const champs = Object.fromEntries(Object.entries({
      name: p.nom, company: p.entreprise, role: p.poste, sector: p.secteur, linkedinUrl: p.linkedin, profileUrl: p.linkedin, email: p.email, notes: p.notes,
    }).filter(([, v]) => v != null && v !== ""));
    await storage.updateLead(id, userId, {
      ...champs,
      ...(p.complet ? { stage: "messages_ready" } : {}),
      ...(p.pays || p.langue ? { enrichedProfile: {
        ...profil, ...(p.langue ? { [CLE_LANGUE]: p.langue } : {}),
        ...(p.pays ? { linkedin: { ...(profil.linkedin ?? {}), raw: { ...(profil.linkedin?.raw ?? {}), country_code: p.pays } } } : {}),
      } } : {}),
    } as any);
  },
  async ecrireMessage(m) {
    // edited : un texte écrit avec elle n'est jamais réécrit par Naya (comme une édition à la main).
    await storage.upsertLeadStepMessage({ leadId: m.leadId, stepId: m.stepId, subject: m.subject, body: m.body, edited: true, qualite: "ok", defauts: null } as any);
  },
  async nomStructure(userId, projectId) {
    if (projectId == null) return null;
    const p: any = await storage.getProject(projectId, userId);
    return p?.name ?? null;
  },
  async synchroValidation(userId, campagneId) {
    await synchroniserValidationsProspection(userId, undefined, { campaignId: campagneId })
      .catch((e: any) => console.error("[connecteur] synchro validation :", e?.message));
  },
  async majCampagne(userId, id, c) {
    const colonnes: Record<string, string> = {
      nom: "name", projectId: "projectId", offre: "offer", cible: "targetSector", canal: "channel", audience: "audience", marche: "marche",
      langue: "langue", angle: "messageAngle", brief: "campaignBrief", consignes: "messageInstructions", signaux: "buyingSignals", statut: "status",
    };
    const maj = Object.fromEntries(Object.entries(c).filter(([k]) => k in colonnes).map(([k, v]) => [colonnes[k], v]));
    if (Object.keys(maj).length) await storage.updateProspectionCampaign(id, userId, maj as any);
  },
  async remplacerEtapes(campagneId, userId, etapes, garder) {
    // Les messages des étapes inchangées survivent au remplacement (qui recrée les lignes d'étapes).
    const anciens = garder.length
      ? await db.select().from(leadStepMessages).where(inArray(leadStepMessages.stepId, garder.map((g) => g.ancienId)))
      : [];
    const nouvelles = await storage.replaceSequenceSteps(campagneId, userId, etapes);
    const parOrdre = new Map(nouvelles.map((s: any) => [s.stepOrder, s.id]));
    const versOrdre = new Map(garder.map((g) => [g.ancienId, g.ordre]));
    const reportes = anciens.flatMap((m) => {
      const stepId = parOrdre.get(versOrdre.get(m.stepId)!);
      return stepId ? [{ leadId: m.leadId, stepId, subject: m.subject, body: m.body, edited: m.edited, qualite: m.qualite, defauts: m.defauts }] : [];
    });
    if (reportes.length) await db.insert(leadStepMessages).values(reportes as any);
  },
  async perimerMessages(campagneId, o) {
    const etapes = (await db.select({ id: campaignSequenceSteps.id }).from(campaignSequenceSteps)
      .where(eq(campaignSequenceSteps.campaignId, campagneId))).map((e) => e.id);
    if (!etapes.length) return 0;
    const cible = o.garderEdites
      ? and(inArray(leadStepMessages.stepId, etapes), eq(leadStepMessages.edited, false))
      : inArray(leadStepMessages.stepId, etapes);
    return (await db.delete(leadStepMessages).where(cible).returning({ id: leadStepMessages.id })).length;
  },
};
