// Branchement réel de l'écriture hebdomadaire (spec 2026-12-04). La logique est dans ecrire-semaine.ts.
import { and, eq, gte, inArray, isNotNull, isNull, lt, notInArray, or } from "drizzle-orm";
import { campaigns, content, essais, plansObjectif, projectGoals, projects } from "@shared/schema";
import { db } from "../../../db";
import { storage } from "../../../storage";
import { placerPostsCampagne } from "../placement";
import { projetsDuWeekend } from "../../weekend/hors-semaine";
import { budgetValide, lundiDe } from "./budget";
import { parisTodayString } from "../../../utils/timezone";
import {
  campagnesPrioritaires, ecrireSemaine, ecrireSemainesCourantes, lundiAEcrire, lundiARattraper, placesRestantes,
  type CampagneSemaine, type DepsSemaine, type OptionsSemaine,
} from "./ecrire-semaine";
import type { PiecePlan } from "./pieces";

const JOUR = 86400000;
const instant = (j: string, n: number) => new Date(Date.parse(j + "T00:00:00Z") + n * JOUR);

export const depsSemaine: DepsSemaine = {
  projetsAvecBudget: async (userId) => {
    const lignes = await db.select({ id: projects.id, budget: projects.budgetProduction }).from(projects)
      .where(and(eq(projects.userId, userId), isNotNull(projects.budgetProduction)));
    return lignes.flatMap((l) => (budgetValide(l.budget) ? [{ id: l.id, budget: l.budget }] : []));
  },
  campagnesActives: async (userId, projectId) => {
    const lignes = await db.select().from(campaigns)
      .where(and(eq(campaigns.userId, userId), eq(campaigns.projectId, projectId), eq(campaigns.status, "active")));
    return lignes.flatMap((c): CampagneSemaine[] => c.startDate ? [{
      id: c.id, projectId, startDate: String(c.startDate).slice(0, 10), endDate: c.endDate ? String(c.endDate).slice(0, 10) : null,
      channels: c.channels, contentPlan: (Array.isArray(c.contentPlan) ? c.contentPlan : []) as PiecePlan[], phases: c.phases,
    }] : []);
  },
  postsDeLaSemaine: async (userId, projectId, lundi, avecCorbeille = false) => db.select({ scheduledFor: content.scheduledFor, sourceId: content.sourceId, platform: content.platform })
    .from(content)
    .where(and(eq(content.userId, userId), eq(content.projectId, projectId),
      // Les posts qu'une campagne en pause a mis de côté n'ont pas servi la semaine.
      avecCorbeille
        ? or(isNull(content.supprimeLe), isNull(content.campaignId), notInArray(content.campaignId,
            db.select({ id: campaigns.id }).from(campaigns).where(and(eq(campaigns.userId, userId), eq(campaigns.status, "paused")))))
        : isNull(content.supprimeLe),
      gte(content.scheduledFor, instant(lundi, -1)), lt(content.scheduledFor, instant(lundi, 8)))),
  objectifPrioritaire: async (userId, projectId) => {
    const [plan] = await db.select({ id: plansObjectif.id }).from(plansObjectif)
      .innerJoin(projectGoals, eq(projectGoals.id, plansObjectif.goalId))
      .where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.statut, "valide"), eq(projectGoals.projectId, projectId)))
      .limit(1);
    const cs = await db.select({ id: campaigns.id, campaignType: campaigns.campaignType, linkedProspectionCampaignId: campaigns.linkedProspectionCampaignId })
      .from(campaigns).where(and(eq(campaigns.userId, userId), eq(campaigns.projectId, projectId)));
    return { campaignIds: campagnesPrioritaires(cs, !!plan) };
  },
  titresPrevus: async (userId, campaignId) => new Set((await db.select({ title: content.title }).from(content)
    .where(and(eq(content.userId, userId), eq(content.campaignId, campaignId), isNotNull(content.scheduledFor))))
    .map((l) => l.title ?? "")),
  placer: async (userId, campaign, plan, lundi, apartirDe) => {
    const r = await placerPostsCampagne(storage as any, {
      userId, campaign: { id: campaign.id, projectId: campaign.projectId, contentPlan: plan.map((p) => ({ ...p, week: "Week 1" })) } as any,
      debut: new Date(lundi + "T00:00:00"), apartirDe, plafondParSemaine: null,
    });
    return { ids: r.idsParIndex };
  },
  // Atelier v2 : les essais en cours de la semaine, et s'ils ont déjà leur post ce lundi-là.
  essaisDeLaSemaine: async (userId, projectId, lundi) => {
    const [{ essaiActifSemaine }, lignes] = await Promise.all([
      import("../../essais/pur"),
      db.select().from(essais).where(and(eq(essais.userId, userId), eq(essais.projectId, projectId), eq(essais.statut, "en_cours"))),
    ]);
    const actifs = lignes.filter((e) => essaiActifSemaine({ statut: e.statut, lundiDebut: e.lundiDebut ? String(e.lundiDebut) : null, semaines: e.semaines }, lundi));
    if (actifs.length === 0) return [];
    // Un post d'essai mis à la corbeille compte comme posé : sa semaine a eu sa place, il ne revient pas.
    const places = await db.select({ essaiId: content.essaiId }).from(content)
      .where(and(eq(content.userId, userId), inArray(content.essaiId, actifs.map((e) => e.id)),
        gte(content.scheduledFor, instant(lundi, -1)), lt(content.scheduledFor, instant(lundi, 8))));
    const deja = new Set(places.map((p) => p.essaiId));
    return actifs.map((e) => ({ id: e.id, titre: e.titre, consigne: e.consigne, format: e.format, reseau: e.reseau, pilier: e.pilier, dejaPlace: deja.has(e.id) }));
  },
  // Le post de l'essai : même placement qu'une pièce de campagne (jour libre, heure du réseau, tâches
  // de tournage pour une vidéo), sans campagne ni déclinaison ; son texte est la consigne, rédigée par Naya.
  placerEssai: async (userId, projectId, essai, lundi, apartirDe) => {
    const FORMATS: Record<string, string> = { carrousel: "Carousel", reel: "Reel", image: "Image", texte: "Text" };
    const r = await placerPostsCampagne(storage as any, {
      userId, campaign: { id: 0, projectId, contentPlan: [{
        phase: 1, week: "Week 1", platform: essai.reseau, format: FORMATS[essai.format] ?? essai.format,
        angle: essai.titre, pillar: essai.pilier ?? "", goal: "", copyDirections: essai.consigne, essaiId: essai.id,
      }] } as any,
      debut: new Date(lundi + "T00:00:00"), apartirDe, plafondParSemaine: null,
    });
    return r.idsParIndex[0] ?? null;
  },
  marquerMaterialisees: async (campaignId, index, lundi) => {
    if (index.length === 0) return;
    await db.transaction(async (tx) => {
      const [c] = await tx.select({ plan: campaigns.contentPlan }).from(campaigns).where(eq(campaigns.id, campaignId)).for("update");
      const plan = Array.isArray(c?.plan) ? [...(c!.plan as any[])] : [];
      for (const i of index) if (plan[i]) plan[i] = { ...plan[i], materialisee: lundi };
      await tx.update(campaigns).set({ contentPlan: plan } as any).where(eq(campaigns.id, campaignId));
    });
  },
};


/** Le budget du projet si l'utilisatrice est sous drapeau et qu'il est réglé ; sinon null (ancien comportement). */
export async function budgetSiActif(userId: string, projectId: number | null | undefined): Promise<import("./budget").Budget | null> {
  if (projectId == null) return null;
  const { budgetProductionActifPour } = await import("../../fil/interrupteur");
  if (!budgetProductionActifPour(userId)) return null;
  const [p] = await db.select({ budget: projects.budgetProduction }).from(projects)
    .where(and(eq(projects.id, projectId), eq(projects.userId, userId))).limit(1);
  return budgetValide(p?.budget) ? p!.budget : null;
}

/**
 * Sous budget : écrit la semaine en cours (et la suivante à partir du jeudi) ; null sinon. Un projet qui se
 * fait le week-end n'est écrit que s'il est demandé (`projectId`, ou `demandes` quand il y en a plusieurs).
 */
export async function ecrireDansLeBudget(
  userId: string, projectId: number | null | undefined, aujourdhui = parisTodayString(new Date()), demandes: number[] = [],
): Promise<{ sources: number; declinaisons: number } | null> {
  if (!(await budgetSiActif(userId, projectId))) return null;
  const sauf = await projetsDuWeekend(userId);
  for (const id of [projectId!, ...demandes]) sauf.delete(id);
  return ecrireSemainesCourantes(userId, aujourdhui, depsSemaine, { sauf });
}

/**
 * La semaine qu'il est encore temps d'écrire : celle en cours jusqu'au mercredi, la suivante dès le jeudi
 * (après lecture de la réception, lot 2 de la spec 2026-12-09). `siVide` ne vaut que pour la semaine en
 * cours : la suivante remplit toujours ses places. Sans projet demandé (le passage du matin), ceux qui se
 * font le week-end sont laissés de côté.
 */
export async function ecrireSemaineDuMoment(
  userId: string, o: Pick<OptionsSemaine, "siVide" | "seulement"> = {}, aujourdhui = parisTodayString(new Date()),
): Promise<{ sources: number; declinaisons: number } | null> {
  const enCours = lundiARattraper(aujourdhui);
  const suivante = lundiAEcrire(aujourdhui);
  if (!enCours && !suivante) return null;
  const sauf = o.seulement == null ? await projetsDuWeekend(userId) : undefined;
  if (enCours) return ecrireSemaine(userId, enCours, aujourdhui, depsSemaine, { ...o, sauf });
  const { lectureCampagnesActivePour } = await import("../../fil/interrupteur");
  let relire: OptionsSemaine["relire"];
  if (lectureCampagnesActivePour(userId)) {
    const [{ relireSemaine }, { depsRelecture }] = await Promise.all([import("../lecture/relire"), import("../lecture/relire-deps")]);
    relire = (c, lundi) => relireSemaine(userId, c, lundi, new Date(), depsRelecture);
  }
  return ecrireSemaine(userId, suivante!, aujourdhui, depsSemaine, { seulement: o.seulement, sauf, relire });
}

/** Sous budget : places de sources restantes cette semaine pour le projet ; null sinon. */
export async function placesDeLaSemaine(userId: string, projectId: number | null, aujourdhui: string): Promise<number | null> {
  const budget = await budgetSiActif(userId, projectId);
  if (!budget || projectId == null) return null;
  const lundi = lundiDe(aujourdhui);
  return placesRestantes(budget, await depsSemaine.campagnesActives(userId, projectId), await depsSemaine.postsDeLaSemaine(userId, projectId, lundi), lundi);
}

/** Les pièces du plan redeviennent des sujets (après régénération), sauf celles qu'un post resté en place porte déjà. */
export async function dematerialiserPlan(campaignId: number, portees: ReadonlyMap<number, Date | null> = new Map()): Promise<void> {
  await db.transaction(async (tx) => {
    const [c] = await tx.select({ plan: campaigns.contentPlan }).from(campaigns).where(eq(campaigns.id, campaignId)).for("update");
    const plan = (Array.isArray(c?.plan) ? (c!.plan as any[]) : []).map(({ materialisee, ...p }, i) =>
      portees.has(i) ? { ...p, materialisee: materialisee ?? lundiDe(parisTodayString(portees.get(i) ?? new Date())) } : p);
    await tx.update(campaigns).set({ contentPlan: plan } as any).where(eq(campaigns.id, campaignId));
  });
}
