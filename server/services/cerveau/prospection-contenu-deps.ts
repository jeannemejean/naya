/** Cerveau, lot 1 : lecture en base des campagnes de prospection qui nourrissent le contenu. */
import { and, desc, eq, inArray, or } from "drizzle-orm";
import { db } from "../../db";
import { plansObjectif, projectGoals, projectLinks, prospectionCampaigns, prospectionSalves } from "@shared/schema";
import { methodeDuPlan } from "../methodes/preparer";
import { formesDuPlan, type CampagneProspectionContenu } from "./prospection-contenu";

const VAGUES_MAX = 3;
const langue = (v: string | null): "fr" | "en" | null => (v === "fr" || v === "en" ? v : null);

async function campagnesActives(userId: string, projectIds: number[]): Promise<CampagneProspectionContenu[]> {
  if (projectIds.length === 0) return [];
  const campagnes = await db.select().from(prospectionCampaigns).where(and(
    eq(prospectionCampaigns.userId, userId), eq(prospectionCampaigns.status, "active"),
    projectIds.length === 1 ? eq(prospectionCampaigns.projectId, projectIds[0]) : inArray(prospectionCampaigns.projectId, projectIds),
  ));
  if (campagnes.length === 0) return [];
  const vagues = await db.select({ campaignId: prospectionSalves.campaignId, createdAt: prospectionSalves.createdAt })
    .from(prospectionSalves)
    .where(and(eq(prospectionSalves.userId, userId), inArray(prospectionSalves.campaignId, campagnes.map((c) => c.id))))
    .orderBy(desc(prospectionSalves.createdAt));
  return campagnes.map((c) => ({
    nom: c.name, cible: c.targetSector ?? null, offre: c.offer ?? null, brief: c.campaignBrief ?? null,
    angle: c.messageAngle ?? null, marche: c.marche ?? null, langue: langue(c.langue ?? null),
    dernieresVagues: vagues.filter((v) => v.campaignId === c.id && v.createdAt)
      .map((v) => new Date(v.createdAt as Date).toISOString().slice(0, 10)).slice(0, VAGUES_MAX),
  }));
}

/** Les campagnes actives du projet lui-même. */
export async function campagnesProspectionDuProjet(userId: string, projectId: number | null): Promise<CampagneProspectionContenu[]> {
  if (projectId == null) return [];
  return campagnesActives(userId, [projectId]);
}

/** Les campagnes actives des projets liés à celui-ci (dans un sens ou dans l'autre). */
export async function campagnesProspectionLiees(userId: string, projectId: number | null): Promise<CampagneProspectionContenu[]> {
  if (projectId == null) return [];
  const liens = await db.select({ from: projectLinks.fromProjectId, to: projectLinks.toProjectId }).from(projectLinks)
    .where(and(eq(projectLinks.userId, userId), or(eq(projectLinks.fromProjectId, projectId), eq(projectLinks.toProjectId, projectId))));
  const autres = Array.from(new Set(liens.map((l) => (l.from === projectId ? l.to : l.from)).filter((id) => id !== projectId)));
  return campagnesActives(userId, autres);
}

/** Les formes de contenu du plan validé le plus récent d'un objectif de ce projet ; [] sinon. */
export async function formesDuProjet(userId: string, projectId: number | null): Promise<string[]> {
  if (projectId == null) return [];
  const [plan] = await db.select({ methodeId: plansObjectif.methodeId, methode: plansObjectif.methode })
    .from(plansObjectif).innerJoin(projectGoals, eq(projectGoals.id, plansObjectif.goalId))
    .where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.statut, "valide"), eq(projectGoals.projectId, projectId)))
    .orderBy(desc(plansObjectif.createdAt)).limit(1);
  if (!plan) return [];
  return formesDuPlan(methodeDuPlan({ methodeId: plan.methodeId, methode: (plan.methode as any) ?? null }));
}
