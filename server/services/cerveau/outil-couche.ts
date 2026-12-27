/**
 * Cerveau, lot 2 : l'outil à valider « proposer_couche ». Séparé de proposer_plan (qui refuse un
 * objectif dont les étapes sont ouvertes) : le plan validé n'est jamais revalidé, la couche s'y
 * ajoute. Rien n'est créé avant la validation ; une campagne nouvelle reçoit sa routine de sourcing
 * EN PAUSE (activée à J-7 par le placement).
 */
import { and, eq } from "drizzle-orm";
import { db } from "../../db";
import { plansObjectif } from "@shared/schema";
import type { Changement, PropositionVue } from "@shared/agent";
import type { ContexteOutil } from "../agent/registre";
import { depot } from "../agent/depot";
import { outilAValider, proposerHorsConversation, type BilanExecution, type Empreinte, type OutilPropose, type Apercu, type RefusApercu } from "../agent/propositions";
import { DUREE_PROPOSITION_FIL_MS } from "../fil/etapes";
import type { Couche, CampagneCouche } from "./couche";

export type ArgsCouche = { objectifId: number; planId: number; couche: Couche; lignesRetenues?: number[] };

export interface DepsOutilCouche {
  plan(userId: string, planId: number): Promise<{ id: number; goalId: number; statut: string } | undefined>;
  planValide(userId: string, goalId: number): Promise<{ id: number; goalId: number; statut: string } | undefined>;
  projetDeLObjectif(userId: string, objectifId: number): Promise<number | null>;
  /** Un projet en pause ne reçoit ni campagne ni tâche. */
  enPause(userId: string, objectifId: number): Promise<boolean>;
  campagne(userId: string, id: number): Promise<{ id: number; status: string; marche?: string | null; langue?: string | null; userId: string } | undefined>;
  creerCampagne(d: Record<string, unknown>): Promise<{ id: number; userId: string; projectId?: number | null }>;
  majCampagne(id: number, userId: string, patch: Record<string, unknown>): Promise<unknown>;
  ensureRoutine(r: Record<string, unknown>): Promise<unknown>;
  ecrireCouche(userId: string, planId: number, couche: Couche): Promise<void>;
  /** Stratégies : les tâches de la campagne entrent dans la mise en place. */
  noterStrategie?(userId: string, planId: number, couche: Couche, maintenant: Date): Promise<void>;
  placer(userId: string, planId: number, maintenant: Date): Promise<{ creees: number }>;
  enAttente(userId: string, maintenant: Date): Promise<{ id: number; arguments: unknown }[]>;
  preparer(userId: string, objectifId: number, maintenant: Date): Promise<Couche | { erreur: string }>;
  proposer(userId: string, objectifId: number, planId: number, couche: Couche, maintenant: Date): Promise<PropositionVue | { erreur: string }>;
}

const erreur = (code: string) => ({ erreur: code });
const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dateCourte = (iso: string) => `${Number(iso.slice(8, 10))} ${MOIS[Number(iso.slice(5, 7)) - 1]}`;
const LIBELLE_ORIGINE: Record<CampagneCouche["origine"], string> = { existante: "rattachée", nouvelle: "nouvelle campagne", piste: "piste de Naya" };

function ligne(c: CampagneCouche): Changement {
  const vagues = c.origine === "piste" ? "recherche d'abord"
    : c.vagues.length ? c.vagues.map((v) => `${dateCourte(v.date)} (${v.nombre})`).join(", ") : "sans vague prévue";
  return { libelle: `« ${c.nom} » · ${LIBELLE_ORIGINE[c.origine]}`, avant: null, apres: `${vagues} — ${c.raison}` };
}

export async function apercuCouche(ctx: ContexteOutil, args: ArgsCouche, deps: DepsOutilCouche = depsOutilCouche): Promise<Apercu | RefusApercu> {
  if (!args?.couche || !Array.isArray(args.couche.campagnes)) return erreur("couche_invalide");
  if (await deps.enPause(ctx.userId, args.objectifId)) return erreur("projet_en_pause");
  const plan = await deps.plan(ctx.userId, args.planId);
  if (!plan || plan.statut !== "valide" || plan.goalId !== args.objectifId) return erreur("plan_absent");
  const empreinte: Empreinte = [{ table: "plans_objectif", id: plan.id, champs: { statut: "valide" } }];
  return {
    resume: `Prospection de l'objectif : ${args.couche.campagnes.length} campagne${args.couche.campagnes.length > 1 ? "s" : ""}`,
    changements: args.couche.campagnes.map(ligne), empreinte,
  };
}

export async function executerCouche(ctx: ContexteOutil, args: ArgsCouche, deps: DepsOutilCouche = depsOutilCouche): Promise<BilanExecution> {
  const bilan: BilanExecution = { reussis: [], echecs: [] };
  if (await deps.enPause(ctx.userId, args.objectifId)) return { ...bilan, echecs: ["Ce projet est en pause : reprends-le d'abord."] };
  const retenues = args.lignesRetenues ? new Set(args.lignesRetenues) : null;
  const projectId = await deps.projetDeLObjectif(ctx.userId, args.objectifId);
  const gardees: CampagneCouche[] = [];
  for (const [i, c] of args.couche.campagnes.entries()) {
    if (retenues && !retenues.has(i)) continue;
    try {
      if (c.origine === "existante") {
        const ex = c.prospectionCampaignId != null ? await deps.campagne(ctx.userId, c.prospectionCampaignId) : undefined;
        if (!ex || ex.userId !== ctx.userId || ex.status !== "active") { bilan.echecs.push(`« ${c.nom} » : campagne absente ou en pause`); continue; }
        const patch: Record<string, unknown> = {};
        if (!ex.marche && c.marche) patch.marche = c.marche;
        if (!ex.langue && c.langue) patch.langue = c.langue;
        if (Object.keys(patch).length) await deps.majCampagne(ex.id, ctx.userId, patch);
        gardees.push(c);
        bilan.reussis.push(`« ${c.nom} » rattachée`);
      } else if (c.origine === "nouvelle") {
        const cree = await deps.creerCampagne({
          userId: ctx.userId, projectId, name: c.nom, status: "active", targetSector: c.cible, offer: c.offre,
          messageAngle: c.angle, marche: c.marche, langue: c.langue, campaignBrief: c.raison,
        });
        const { routineSourcingPour } = await import("../routines/ordonnanceur");
        await deps.ensureRoutine(routineSourcingPour(cree, ctx.maintenant, false));
        gardees.push({ ...c, prospectionCampaignId: cree.id });
        bilan.reussis.push(`« ${c.nom} » créée (recherche de prospects en pause jusqu'à 7 jours avant sa première vague)`);
      } else {
        gardees.push(c);
        bilan.reussis.push(`Piste « ${c.nom} » : une recherche d'abord`);
      }
    } catch (e: any) {
      console.error("[cerveau/couche] exécution :", e?.message ?? e);
      bilan.echecs.push(`« ${c.nom} » : création impossible`);
    }
  }
  // Rien de gardé : la couche précédente reste (sinon ses tâches seraient archivées sans remplaçante).
  if (gardees.length > 0) {
    const couche = { proposeeLe: args.couche.proposeeLe, campagnes: gardees };
    await deps.ecrireCouche(ctx.userId, args.planId, couche);
    await deps.noterStrategie?.(ctx.userId, args.planId, couche, ctx.maintenant).catch((e: any) => console.error("[cerveau/couche] mise en place :", e?.message ?? e));
  }
  try {
    const { creees } = await deps.placer(ctx.userId, args.planId, ctx.maintenant);
    if (creees) bilan.reussis.push(`${creees} tâche${creees > 1 ? "s" : ""} placée${creees > 1 ? "s" : ""}`);
  } catch (e: any) {
    console.error("[cerveau/couche] placement :", e?.message ?? e);
    bilan.echecs.push("Placement des tâches : à reprendre demain matin");
  }
  return bilan;
}

/** Prépare puis enregistre une proposition ; rien (aucun appel IA) s'il y en a déjà une pour cet objectif. */
export async function proposerCouchePour(
  userId: string, objectifId: number, maintenant: Date, deps: DepsOutilCouche = depsOutilCouche, o: { ignorer?: number } = {},
): Promise<PropositionVue | { erreur: string }> {
  if (await deps.enPause(userId, objectifId)) return erreur("projet_en_pause");
  const attente = await deps.enAttente(userId, maintenant);
  // « Refaire » : la proposition remplacée (`ignorer`) reste en attente jusqu'à ce que la nouvelle existe.
  if (attente.some((p) => p.id !== o.ignorer && Number((p.arguments as any)?.objectifId) === objectifId)) return erreur("deja_en_attente");
  const plan = await deps.planValide(userId, objectifId);
  if (!plan) return erreur("sans_plan");
  const couche = await deps.preparer(userId, objectifId, maintenant);
  if ("erreur" in couche) return couche;
  if (couche.campagnes.length === 0) return erreur("couche_vide");
  return deps.proposer(userId, objectifId, plan.id, couche, maintenant);
}

export const OUTIL_COUCHE: OutilPropose = outilAValider<ArgsCouche>({
  nom: "proposer_couche",
  dureeMs: DUREE_PROPOSITION_FIL_MS,
  selectionnable: true,
  description: "Propose la prospection d'un objectif (campagnes rattachées ou nouvelles, dates des vagues, pistes) par-dessus son plan validé. Rien n'est créé avant la validation.",
  schema: {
    type: "object",
    properties: {
      objectifId: { type: "integer" }, planId: { type: "integer" },
      couche: { type: "object", description: "Couche préparée (campagnes, vagues)." },
    },
    required: ["objectifId", "planId", "couche"],
  },
  apercu: (ctx, args) => apercuCouche(ctx, args),
  executer: (ctx, args) => executerCouche(ctx, args),
});

export const depsOutilCouche: DepsOutilCouche = {
  async plan(userId, planId) {
    const [l] = await db.select({ id: plansObjectif.id, goalId: plansObjectif.goalId, statut: plansObjectif.statut })
      .from(plansObjectif).where(and(eq(plansObjectif.userId, userId), eq(plansObjectif.id, planId)));
    return l;
  },
  async planValide(userId, goalId) {
    const { depsPlan } = await import("../fil/plan-deps");
    return depsPlan.planValide(userId, goalId) as any;
  },
  async projetDeLObjectif(userId, objectifId) {
    const { objectifDe } = await import("../fil/etapes");
    return (await objectifDe(userId, objectifId))?.objectif.projectId ?? null;
  },
  async enPause(userId, objectifId) {
    const { projetsEnPause } = await import("../strategie/garde");
    const pauses = await projetsEnPause(userId);
    return pauses.size > 0 && pauses.has((await depsOutilCouche.projetDeLObjectif(userId, objectifId)) ?? 0);
  },
  async campagne(_userId, id) {
    const { storage } = await import("../../storage");
    return (await storage.getProspectionCampaign(id)) as any;
  },
  async creerCampagne(d) {
    const { storage } = await import("../../storage");
    return (await storage.createProspectionCampaign(d as any)) as any;
  },
  async majCampagne(id, userId, patch) {
    const { storage } = await import("../../storage");
    return storage.updateProspectionCampaign(id, userId, patch as any);
  },
  async ensureRoutine(r) {
    const { storage } = await import("../../storage");
    return storage.ensureRoutine(r as any);
  },
  async ecrireCouche(userId, planId, couche) {
    const { depsPlan } = await import("../fil/plan-deps");
    return depsPlan.ecrireCouche(userId, planId, couche);
  },
  async noterStrategie(userId, planId, couche, maintenant) {
    const { noterCampagne } = await import("../strategie/campagne-validee");
    await noterCampagne(userId, planId, couche, maintenant);
  },
  async placer(userId, planId, maintenant) {
    const { placerFenetre } = await import("../fil/plan-placement");
    return placerFenetre(userId, planId, maintenant) as any;
  },
  enAttente: (userId, maintenant) => depot.propositionsEnAttente(userId, ["proposer_couche"], maintenant) as any,
  async preparer(userId, objectifId, maintenant) {
    const { preparerCouche } = await import("./preparer-couche");
    return preparerCouche(userId, objectifId, maintenant);
  },
  proposer: (userId, objectifId, planId, couche, maintenant) =>
    proposerHorsConversation(userId, "proposer_couche", { objectifId, planId, couche }, maintenant) as any,
};
