// Plan à rebours (spec 2026-12-02, lot b) : pour une utilisatrice de PLAN_REBOURS_USERS, la
// proposition d'étapes du fil devient un plan tiré de la bibliothèque de méthodes, montré en
// frise. Rien n'est créé avant validation. À la validation, chaque phase devient une étape
// datée de l'objectif (project_milestones), le plan est enregistré, puis les 2 prochaines
// semaines de tâches sont placées.
import type { PropositionVue } from "@shared/agent";
import type { Changement } from "@shared/agent";
import { depot } from "../agent/depot";
import {
  ETAPE_CLOSE, outilAValider, proposerHorsConversation,
  type BilanExecution, type Empreinte, type OutilPropose,
} from "../agent/propositions";
import type { ContexteOutil } from "../agent/registre";
import { friseDuPlan, type PlanPrepare } from "../methodes/preparer";
import { planReboursActifPour, strategiesActivesPour } from "./interrupteur";
import { objectifDe, passeParStrategie, DUREE_PROPOSITION_FIL_MS } from "./etapes";
import { depsPlan } from "./plan-deps";
import { aujourdhuiParis } from "../repack-from";

export type ArgsPlan = { objectifId: number; plan: PlanPrepare };

const erreur = (code: string) => ({ erreur: code });
const TITRE_MAX = 200;

const titrePhase = (titres: string[]) => {
  const t = titres.join(" · ");
  return t.length > TITRE_MAX ? t.slice(0, TITRE_MAX - 1) + "…" : t;
};

/** Valide la forme minimale des arguments (le registre ne valide que le schéma JSON). */
function planLisible(args: ArgsPlan): boolean {
  const p = args?.plan as any;
  return !!p && typeof p.methodeId === "string" && /^\d{4}-\d{2}-\d{2}$/.test(p.echeance ?? "")
    && /^\d{4}-\d{2}-\d{2}$/.test(p.aujourdhui ?? "") && Array.isArray(p.ajouts) && Array.isArray(p.reglages);
}

export const OUTIL_PLAN: OutilPropose = outilAValider<ArgsPlan>({
  nom: "proposer_plan",
  dureeMs: DUREE_PROPOSITION_FIL_MS,
  description:
    "Propose le plan à rebours d'un objectif (phases datées jusqu'à l'échéance, tâches critiques, leviers), " +
    "tiré de la bibliothèque de méthodes. Rien n'est créé avant que l'utilisatrice valide.",
  schema: {
    type: "object",
    properties: {
      objectifId: { type: "integer", description: "Id de l'objectif." },
      plan: { type: "object", description: "Plan préparé (méthode, point de départ, ajouts, réglages, échéance)." },
    },
    required: ["objectifId", "plan"],
  },
  async apercu(ctx, args) {
    if (!planReboursActifPour(ctx.userId)) return erreur("fil_inactif");
    if (strategiesActivesPour(ctx.userId)) return erreur("passe_par_strategie");
    if (!planLisible(args)) return erreur("plan_invalide");
    const o = await objectifDe(ctx.userId, args.objectifId);
    if (!o) return erreur("introuvable");
    if (o.objectif.status !== "active") return erreur("objectif_inactif");
    if (o.etapes.some((j) => !ETAPE_CLOSE.has(j.status))) return erreur("chaine_en_cours");
    let frise;
    try { frise = friseDuPlan(args.plan); } catch { return erreur("plan_invalide"); }
    const changements: Changement[] = frise.phases.map((p) => ({
      libelle: `Phase ${p.numero} · du ${p.debut} au ${p.fin}`,
      avant: null,
      apres: p.etapes.map((e) => e.titre).join(" · ") + (p.critique ? " ● critique" : ""),
    }));
    changements.push({ libelle: "Échéance", avant: null, apres: args.plan.echeance + (args.plan.echeanceProposee ? " (proposée)" : "") });
    for (const e of frise.ecartes) changements.push({ libelle: `Écarté : ${e.id}`, avant: null, apres: e.raison });
    if (args.plan.provisoire) changements.push({ libelle: "Méthode", avant: null, apres: "provisoire, non sourcée" });
    const empreinte: Empreinte = [
      { table: "project_goals", id: o.objectif.id, champs: { status: "active" } },
      { table: "etapes_objectif", id: o.objectif.id, champs: { nombre: o.etapes.length, ouvertes: 0 } },
    ];
    return { resume: `Plan à rebours pour « ${o.objectif.title} » jusqu'au ${args.plan.echeance}`, changements, empreinte };
  },
  // La pose d'une stratégie appelle `executerPlan` directement : ici, c'est une ancienne proposition.
  executer: async (ctx, args) => (strategiesActivesPour(ctx.userId) ? passeParStrategie() : executerPlan(ctx, args)),
});

/** `planId` : le plan créé. `creees` : tâches placées, absent si le placement est à reprendre. */
export type BilanPlan = BilanExecution & { planId?: number; creees?: number };
export async function executerPlan(ctx: ContexteOutil, argsBruts: ArgsPlan, o2: { avantPlacement?: (planId: number) => Promise<void> } = {}): Promise<BilanPlan> {
  const bilan: BilanPlan = { reussis: [], echecs: [] };
  // La frise part du jour de la validation, pas de celui où la proposition a été préparée.
  const args: ArgsPlan = { ...argsBruts, plan: { ...argsBruts.plan, aujourdhui: aujourdhuiParis(ctx.maintenant) } };
  try {
    const o = await objectifDe(ctx.userId, args.objectifId);
    if (!o) { bilan.echecs.push("Objectif introuvable"); return bilan; }
    const frise = friseDuPlan(args.plan);
    const derniere = frise.phases.length - 1;
    const ordreDepart = o.etapes.reduce((m, j) => Math.max(m, (j.order ?? 0) + 1), 0);
    const creees = await depsPlan.creerChaine(
      o.objectif.projectId, ctx.userId,
      frise.phases.map((p, i) => ({
        title: titrePhase(p.etapes.map((e) => e.titre)),
        pourquoi: i === derniere ? "C'est l'objectif."
          : p.critique ? "Tout le reste en dépend."
          : `Prépare : ${frise.phases[i + 1].etapes[0]?.titre ?? "la suite"}`,
        etat: "a_venir" as const,
      })),
      { goalId: o.objectif.id, ordreDepart },
    );
    const jalons = frise.phases.map((p, i) => ({ phase: p.numero, milestoneId: creees[i]?.id }))
      .filter((j): j is { phase: number; milestoneId: number } => typeof j.milestoneId === "number");
    for (let i = 0; i < creees.length; i++) {
      const p = frise.phases[i];
      if (!p) continue;
      await depsPlan.majEtape(creees[i].id, { targetDate: p.fin, critique: p.critique });
      bilan.reussis.push(`Phase ${p.numero} « ${creees[i].title} » jusqu'au ${p.fin}${p.critique ? " (critique)" : ""}`);
    }
    await depsPlan.remplacerPlans(ctx.userId, o.objectif.id);
    const { id } = await depsPlan.insererPlan({ userId: ctx.userId, goalId: o.objectif.id, plan: args.plan, jalons });
    await o2.avantPlacement?.(id);
    bilan.planId = id;
    try {
      const { creees: n } = await depsPlan.placer(ctx.userId, id, ctx.maintenant);
      bilan.creees = n;
      bilan.reussis.push(`${n} tâche${n > 1 ? "s" : ""} placée${n > 1 ? "s" : ""} sur les 2 prochaines semaines`);
    } catch (e: any) {
      console.error("[fil/plan] placement :", e?.message ?? e);
      bilan.echecs.push("Placement des tâches : à reprendre demain matin");
    }
  } catch (e: any) {
    console.error("[fil/plan] validation :", e?.message ?? e);
    bilan.echecs.push("Plan : création impossible");
  }
  return bilan;
}

/**
 * Prépare puis enregistre une proposition `proposer_plan`. Rien (aucun appel IA) s'il y a déjà
 * une proposition d'étapes ou de plan en attente pour cet objectif.
 */
export async function proposerPlanPour(
  userId: string, objectifId: number, maintenant: Date, opts: { ignorer?: number; note?: string } = {},
): Promise<PropositionVue | { erreur: string }> {
  const enAttente = await depot.propositionsEnAttente(userId, ["proposer_etapes", "proposer_plan"], maintenant);
  if (enAttente.some((p) => p.id !== opts.ignorer && Number((p.arguments as any)?.objectifId) === objectifId)) return erreur("deja_en_attente");
  const o = await objectifDe(userId, objectifId);
  if (!o) return erreur("introuvable");
  // Ce qu'elle a écrit en demandant « Refaire » : perdu jusqu'ici, le plan refait ressemblait au premier.
  const note = opts.note?.trim().slice(0, 1000);
  const description = [o.objectif.description, note && `Ce qu'elle demande pour ce plan : ${note}`].filter(Boolean).join("\n") || null;
  const plan = await depsPlan.preparer({
    userId, projectId: o.objectif.projectId, objectifId,
    titre: o.objectif.title, dueDate: o.objectif.dueDate ?? null, description,
  }, maintenant);
  if ("erreur" in plan) return plan;
  return proposerHorsConversation(userId, "proposer_plan", { objectifId, plan }, maintenant);
}
