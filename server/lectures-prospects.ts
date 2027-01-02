// Lectures légères des prospects (21 déc. 2026).
//
// Ouvrir la page d'une campagne de 32 prospects lançait trois lectures de TOUTES les fiches du
// compte, colonnes comprises : 312 lignes, ≈ 2,5 Mo, dont 1,6 Mo de profils LinkedIn bruts
// (`enriched_profile.linkedin`). Mesuré en production : 7,7 s pour /api/leads (2,6 Mo envoyés au
// navigateur), 8,7 s pour /api/prospection/a-faire, 7,9 s pour /api/suites. Chaque requête ne lit
// ici que ce dont elle se sert. Les requêtes sont exportées pour être vérifiées sans base (toSQL).
import { and, asc, desc, eq, getTableColumns, isNotNull, isNull, ne, sql } from "drizzle-orm";
import {
  campaignSequenceSteps, inboxConversations, leads, leadSequenceState, leadStepMessages, outreachMessages, outreachStepSends, prospectionCampaigns,
} from "@shared/schema";
import { db } from "./db";

/** Ce qui décide de l'état d'un prospect dans « À toi de jouer » : ni profil, ni messages, ni audit. */
export function requeteEtatsProspects(userId: string, campagneId?: number) {
  return db.select({
    id: leads.id, prospectionCampaignId: leads.prospectionCampaignId, stage: leads.stage,
    validatedAt: leads.validatedAt, archivedAt: leads.archivedAt, tags: leads.tags,
  }).from(leads)
    .where(and(
      eq(leads.userId, userId),
      isNull(leads.archivedAt),
      ...(campagneId !== undefined ? [eq(leads.prospectionCampaignId, campagneId)] : []),
    ))
    .orderBy(desc(leads.updatedAt));
}

/** Les champs que lisent les règles des suites (`FicheLue`), archivées comprises : voir suites/lecture.ts. */
export function requeteFichesSuites(userId: string) {
  return db.select({
    id: leads.id, name: leads.name, company: leads.company, email: leads.email, linkedinUrl: leads.linkedinUrl,
    linkedinProviderId: leads.linkedinProviderId, instagramUrl: leads.instagramUrl, stage: leads.stage,
    archivedAt: leads.archivedAt, prospectionCampaignId: leads.prospectionCampaignId, projectId: leads.projectId, tags: leads.tags,
  }).from(leads).where(eq(leads.userId, userId));
}

/**
 * La liste des prospects (/api/leads) : toutes les colonnes, sauf le profil LinkedIn brut que ni
 * la page ni le connecteur ne lisent dans la liste. Les autres clés du profil restent
 * (`rechercheEmail`, `nayaSequence`). Un profil qui n'est pas un objet est rendu tel quel.
 */
export function requeteListeProspects(userId: string) {
  const profilSansLinkedIn = sql`case when jsonb_typeof(${leads.enrichedProfile}) = 'object' then ${leads.enrichedProfile} - 'linkedin' else ${leads.enrichedProfile} end`
    .mapWith(leads.enrichedProfile);
  return db.select({ ...getTableColumns(leads), enrichedProfile: profilSansLinkedIn })
    .from(leads)
    .where(and(eq(leads.userId, userId), isNull(leads.archivedAt)))
    .orderBy(desc(leads.updatedAt));
}

/**
 * Les prospects aux messages prêts, acceptés ou non, avec leur campagne et leur séquence : la liste
 * « À valider » du téléphone. Le texte des messages se lit à l'ouverture (step-messages).
 */
export function requeteProspectsAValider(userId: string) {
  return db.select({
    id: leads.id, name: leads.name, company: leads.company, role: leads.role, stage: leads.stage, validatedAt: leads.validatedAt,
    archivedAt: leads.archivedAt, tags: leads.tags, campagne: prospectionCampaigns.name, statutCampagne: prospectionCampaigns.status, sequence: leadSequenceState.status,
  }).from(leads)
    .innerJoin(prospectionCampaigns, and(eq(prospectionCampaigns.id, leads.prospectionCampaignId), eq(prospectionCampaigns.userId, userId)))
    .leftJoin(leadSequenceState, eq(leadSequenceState.leadId, leads.id))
    .where(and(eq(leads.userId, userId), isNull(leads.archivedAt), eq(leads.stage, "messages_ready")))
    .orderBy(asc(leads.prospectionCampaignId), asc(leads.id));
}

const texteDe = (chemin: ReturnType<typeof sql>) => sql<string | null>`nullif(btrim(${chemin}), '')`;

/**
 * Le fil de la prospection (services/prospection/fil-vue.ts) : sept lectures, lancées ensemble. Du
 * profil et du brief, seulement les morceaux qui décident de l'étape.
 */
export function requetesDuFil(userId: string, campagneId?: number) {
  const profil = leads.enrichedProfile, brief = leads.prospectBrief;
  const deLaCampagne = campagneId === undefined ? [] : [eq(leads.prospectionCampaignId, campagneId)];
  const siennes = and(eq(leads.userId, userId), isNull(leads.archivedAt), ...deLaCampagne);
  return {
    lignes: db.select({
      id: leads.id, campagneId: leads.prospectionCampaignId, nom: leads.name, poste: leads.role, entreprise: leads.company,
      marqueLinkedin: texteDe(sql`coalesce(${profil} #>> '{linkedin,company}', ${profil} #>> '{linkedin,raw,current_company,name}')`),
      posteLinkedin: texteDe(sql`${profil} #>> '{linkedin,headline}'`),
      email: leads.email, linkedinUrl: leads.linkedinUrl, stage: leads.stage, validatedAt: leads.validatedAt, archivedAt: leads.archivedAt,
      tags: leads.tags, enriched: leads.enriched, enrichedAt: leads.enrichedAt, connecteLe: leads.linkedinConnectedAt,
      rechercheEmail: sql<unknown>`${profil} -> 'rechercheEmail'`, attention: sql<string | null>`${profil} #>> '{nayaSequence,attention}'`,
      briefPresent: sql<boolean>`${brief} is not null`, declencheur: sql<unknown>`${brief} -> 'declencheur'`,
      briefEdite: sql<boolean | null>`(${brief} ->> 'edite')::boolean`, briefGenereLe: sql<string | null>`${brief} ->> 'genereLe'`,
      briefRaison: sql<string | null>`${brief} ->> 'raison'`,
      verdict: leads.qualificationVerdict, confiance: leads.qualificationConfiance, verdictRaison: leads.qualificationRaison,
      exclusionRaison: leads.exclusionRaison,
      messageFiche: sql<boolean>`coalesce(${leads.linkedinMessage}, '') <> '' or coalesce(${leads.emailMessage}, '') <> ''`,
    }).from(leads).where(siennes),
    etapes: db.select({
      campagneId: campaignSequenceSteps.campaignId, stepOrder: campaignSequenceSteps.stepOrder, channel: campaignSequenceSteps.channel,
      delayDays: campaignSequenceSteps.delayDays, condition: campaignSequenceSteps.condition,
    }).from(campaignSequenceSteps)
      .where(and(eq(campaignSequenceSteps.userId, userId), ...(campagneId === undefined ? [] : [eq(campaignSequenceSteps.campaignId, campagneId)])))
      .orderBy(asc(campaignSequenceSteps.campaignId), asc(campaignSequenceSteps.stepOrder)),
    // Comptés, pas lus. Un message d'une ancienne campagne n'en est pas un de celle-ci.
    messages: db.select({
      leadId: leadStepMessages.leadId, n: sql<number>`count(*)::int`, edites: sql<number>`count(*) filter (where ${leadStepMessages.edited})::int`,
    }).from(leadStepMessages)
      .innerJoin(leads, eq(leads.id, leadStepMessages.leadId))
      .innerJoin(campaignSequenceSteps, and(eq(campaignSequenceSteps.id, leadStepMessages.stepId), eq(campaignSequenceSteps.campaignId, leads.prospectionCampaignId)))
      .where(siennes).groupBy(leadStepMessages.leadId),
    sequences: db.select({
      leadId: leadSequenceState.leadId, status: leadSequenceState.status, nextRunAt: leadSequenceState.nextRunAt, lastStepSentAt: leadSequenceState.lastStepSentAt,
    }).from(leadSequenceState).innerJoin(leads, eq(leads.id, leadSequenceState.leadId)).where(siennes),
    touches: db.selectDistinctOn([outreachMessages.leadId], { leadId: outreachMessages.leadId, platform: outreachMessages.platform })
      .from(outreachMessages).innerJoin(leads, eq(leads.id, outreachMessages.leadId))
      .where(and(siennes, isNotNull(outreachMessages.sentAt), isNull(outreachMessages.bouncedAt)))
      .orderBy(outreachMessages.leadId, desc(outreachMessages.sentAt)),
    envois: db.select({ leadId: outreachStepSends.leadId, stepOrder: outreachStepSends.stepOrder })
      .from(outreachStepSends).innerJoin(leads, and(eq(leads.id, outreachStepSends.leadId), eq(leads.prospectionCampaignId, outreachStepSends.campaignId)))
      .where(and(siennes, ne(outreachStepSends.status, "draft"))),
    aTraiter: db.select({ leadId: inboxConversations.leadId }).from(inboxConversations)
      .where(and(eq(inboxConversations.userId, userId), eq(inboxConversations.statut, "a_traiter"))),
  };
}
