// Lectures légères des prospects (21 déc. 2026).
//
// Ouvrir la page d'une campagne de 32 prospects lançait trois lectures de TOUTES les fiches du
// compte, colonnes comprises : 312 lignes, ≈ 2,5 Mo, dont 1,6 Mo de profils LinkedIn bruts
// (`enriched_profile.linkedin`). Mesuré en production : 7,7 s pour /api/leads (2,6 Mo envoyés au
// navigateur), 8,7 s pour /api/prospection/a-faire, 7,9 s pour /api/suites. Chaque requête ne lit
// ici que ce dont elle se sert. Les requêtes sont exportées pour être vérifiées sans base (toSQL).
import { and, asc, desc, eq, getTableColumns, isNull, sql } from "drizzle-orm";
import { leads, leadSequenceState, prospectionCampaigns } from "@shared/schema";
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
