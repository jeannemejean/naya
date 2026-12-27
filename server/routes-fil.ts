// Routes du fil conducteur : propositions d'étapes (à la demande, « Refaire », « Ajuster »),
// rattachement des chaînes existantes et gestes de la clôture du vendredi. Toutes réservées à
// l'interrupteur (sinon 404). Valider et annuler passent par les routes de l'agent
// (/api/agent/propositions/:id/*).
import type { Express, NextFunction, Response } from "express";
import { isAuthenticated } from "./auth";
import { isAiBlocked } from "./services/usage";
import { depot } from "./services/agent/depot";
import { annulerProposition, proposerHorsConversation } from "./services/agent/propositions";
import { filActifPour } from "./services/fil/interrupteur";
import { outilsDuFil, objectifDe, proposerEtapesPour, proposerRattachements } from "./services/fil/etapes";
import { etapesActives } from "./services/fil/carte";
import { tacheDeReprise, REPRISE_MIN, REPRISE_MAX } from "./services/fil/oublis";
import { estPourquoiCreux, bornerPourquoi } from "./services/fil/rattachement";
import { construireMatin } from "./services/fil/matin";
import { archiverTache, creerTache, fusionnerActionData, modifierTache } from "./services/taches/ecrire-tache";
import { clotureDuJour, demandeTrancher, oublierClotureDe, trancher } from "./services/fil/cloture";
import { aujourdhuiParis } from "./services/repack-from";
import { storage } from "./storage";
import { friseDuPlan, type PlanPrepare } from "./services/methodes/preparer";
import { depsPlan } from "./services/fil/plan-deps";
import { trancherEcheance } from "./services/fil/plan-echeance";
import { objectifPorte, projetsEnPause } from "./services/strategie/garde";
import { z } from "zod";
import { db } from "./db";
import { eq } from "drizzle-orm";
import { plansObjectif } from "@shared/schema";

const JOUR_ISO = /^\d{4}-\d{2}-\d{2}$/;
const OUTILS_ETAPES = new Set(["proposer_etapes", "proposer_plan"]);

/** La frise d'un plan, ou null si le plan est illisible (jamais d'échec de toute la liste). */
function friseOuNull(plan: unknown) {
  try { return friseDuPlan(plan as PlanPrepare); } catch { return null; }
}

function reserveAuFil(req: any, res: Response, next: NextFunction) {
  if (!filActifPour(req.userId)) return res.status(404).json({ message: "Not found" });
  next();
}

const idValide = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function registerFilRoutes(app: Express): void {
  // Le matin du fil (tâches clés, oubliés, journée allégée, non rattachées) pour l'écran : lu
  // à part du brief, jamais de génération du texte du brief. Le plafond IA des reprises
  // (matin.ts) s'applique comme au brief.
  app.get("/api/fil/matin", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const now = new Date();
      res.json(await construireMatin(req.userId, aujourdhuiParis(now), now));
    } catch (error: any) {
      console.error("Matin du fil :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de la lecture du matin" });
    }
  });

  // Propositions ouvertes du fil, avec l'objectif concerné (titre) pour l'affichage.
  app.get("/api/fil/propositions", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const liste = await depot.propositionsEnAttente(userId, outilsDuFil(userId), new Date());
      const sortie = await Promise.all(liste.map(async (p) => {
        const objectifId = idValide((p.arguments as any)?.objectifId);
        const objectif = objectifId ? (await objectifDe(userId, objectifId))?.objectif : null;
        return {
          id: p.id, outil: p.outil, arguments: p.arguments, changements: p.changements, expireA: p.expireA,
          ...(p.outil === "proposer_plan" ? { frise: friseOuNull((p.arguments as any)?.plan) } : {}),
          ...(p.outil === "proposer_couche" ? { couche: (p.arguments as any)?.couche ?? null } : {}),
          objectif: objectif ? { id: objectif.id, titre: objectif.title, projetId: objectif.projectId } : null,
        };
      }));
      // Un projet en pause n'attend aucune réponse : ses propositions reviennent avec lui.
      const pauses = await projetsEnPause(userId);
      res.json(sortie.filter((p) => !p.objectif || !pauses.has(p.objectif.projetId)));
    } catch (error: any) {
      console.error("Propositions du fil :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de la lecture des propositions" });
    }
  });

  // À la demande, et « Refaire » avec `remplace` : la proposition en attente que la nouvelle
  // remplace. Elle n'est annulée qu'une fois la nouvelle créée : plafond IA, génération ratée
  // ou autre échec, l'ancienne reste intacte et Jeanne peut toujours la valider.
  // Cerveau, lot 2 : Naya propose la prospection de l'objectif (couche par-dessus le plan validé).
  // `remplace` : « Refaire » ; l'ancienne n'est annulée qu'une fois la nouvelle créée.
  app.post("/api/fil/objectifs/:id/proposer-couche", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = idValide(req.params.id);
      if (!id || !(await objectifDe(userId, id))) return res.status(404).json({ message: "introuvable" });
      if (await isAiBlocked(userId)) return res.status(429).json({ message: "ai_monthly_limit_reached" });
      let ancienneId: number | undefined;
      if (req.body?.remplace !== undefined) {
        const rid = idValide(req.body.remplace);
        const ancienne = rid ? await depot.getProposition(rid, userId) : undefined;
        if (!ancienne || ancienne.outil !== "proposer_couche" || Number((ancienne.arguments as any)?.objectifId) !== id) return res.status(404).json({ message: "introuvable" });
        if (ancienne.statut === "en_attente") ancienneId = ancienne.id;
      }
      const { proposerCouchePour } = await import("./services/cerveau/outil-couche");
      // « Refaire » : l'ancienne n'est annulée qu'une fois la nouvelle créée (échec IA → l'ancienne reste).
      const r = await proposerCouchePour(userId, id, new Date(), undefined, { ignorer: ancienneId });
      if ("erreur" in r) return res.status(r.erreur === "deja_en_attente" ? 409 : 422).json({ message: r.erreur });
      if (ancienneId !== undefined) {
        const a = await annulerProposition(userId, ancienneId);
        if (!a.ok) { await annulerProposition(userId, (r as any).id); return res.status(409).json({ message: a.raison }); }
      }
      res.json(r);
    } catch (error: any) {
      console.error("Proposer la prospection :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de la proposition de prospection" });
    }
  });

  app.post("/api/fil/objectifs/:id/proposer-etapes", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = idValide(req.params.id);
      if (!id || !(await objectifDe(userId, id))) return res.status(404).json({ message: "introuvable" });
      let ancienneId: number | undefined;
      if (req.body?.remplace !== undefined) {
        const rid = idValide(req.body.remplace);
        const ancienne = rid ? await depot.getProposition(rid, userId) : undefined;
        if (!ancienne || !OUTILS_ETAPES.has(ancienne.outil) || Number((ancienne.arguments as any)?.objectifId) !== id) {
          return res.status(404).json({ message: "introuvable" });
        }
        if (ancienne.statut !== "en_attente") return res.status(409).json({ message: "deja_traitee" });
        ancienneId = ancienne.id;
      }
      if (await isAiBlocked(userId)) {
        console.info(`[fil] proposer des étapes (objectif ${id}) : IA bloquée (plafond) user=${userId}`);
        return res.status(429).json({ message: "ai_monthly_limit_reached" });
      }
      const note = typeof req.body?.note === "string" ? req.body.note.slice(0, 1000) : undefined;
      const r = ancienneId === undefined
        ? await proposerEtapesPour(userId, id, new Date(), note)
        : await proposerEtapesPour(userId, id, new Date(), note, { ignorer: ancienneId });
      if ("erreur" in r) return res.status(409).json({ message: r.erreur });
      if (ancienneId !== undefined) {
        const a = await annulerProposition(userId, ancienneId);
        if (!a.ok) {
          // L'ancienne a été validée ou annulée entre-temps : on retire la nouvelle.
          await annulerProposition(userId, r.id);
          return res.status(409).json({ message: a.raison });
        }
      }
      res.json(r);
    } catch (error: any) {
      console.error("Proposition d'étapes :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de la proposition d'étapes" });
    }
  });

  // « Ajuster » : la liste éditée par Jeanne remplace l'ancienne proposition, sans IA. La
  // nouvelle est créée d'abord : refusée (2 étapes, ordre…), l'ancienne reste intacte.
  app.post("/api/fil/propositions/:id/ajuster", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = idValide(req.params.id);
      const ancienne = id ? await depot.getProposition(id, userId) : undefined;
      if (!ancienne || ancienne.outil !== "proposer_etapes") return res.status(404).json({ message: "introuvable" });
      if (ancienne.statut !== "en_attente") return res.status(409).json({ message: "deja_traitee" });
      const objectifId = (ancienne.arguments as any)?.objectifId;
      const nouvelle = await proposerHorsConversation(userId, "proposer_etapes", { objectifId, etapes: req.body?.etapes }, new Date());
      if ("erreur" in nouvelle) return res.status(400).json({ message: nouvelle.erreur });
      const a = await annulerProposition(userId, ancienne.id);
      if (!a.ok) {
        // L'ancienne a été validée ou annulée entre-temps : on retire la nouvelle.
        await annulerProposition(userId, nouvelle.id);
        return res.status(409).json({ message: a.raison });
      }
      res.json(nouvelle);
    } catch (error: any) {
      console.error("Ajustement d'étapes :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de l'ajustement" });
    }
  });

  // Plan à rebours, « Appliquer mes modifications » : échéance et réglages des leviers, sans IA.
  // La nouvelle proposition est créée d'abord : refusée, l'ancienne reste intacte.
  app.post("/api/fil/propositions/:id/ajuster-plan", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = idValide(req.params.id);
      const ancienne = id ? await depot.getProposition(id, userId) : undefined;
      if (!ancienne || ancienne.outil !== "proposer_plan") return res.status(404).json({ message: "introuvable" });
      if (ancienne.statut !== "en_attente") return res.status(409).json({ message: "deja_traitee" });
      const echeance = req.body?.echeance;
      if (echeance !== undefined && (typeof echeance !== "string" || !JOUR_ISO.test(echeance))) {
        return res.status(400).json({ message: "echeance_invalide" });
      }
      const reglages = Array.isArray(req.body?.reglages)
        ? req.body.reglages
          .filter((r: any) => typeof r?.id === "string" && typeof r?.actif === "boolean")
          .map((r: any) => ({ id: r.id, actif: r.actif, ...(Number.isInteger(r.cadenceMin) && r.cadenceMin >= 0 ? { cadenceMin: r.cadenceMin } : {}) }))
        : undefined;
      const args = ancienne.arguments as { objectifId: number; plan: PlanPrepare };
      const plan: PlanPrepare = {
        ...args.plan,
        aujourdhui: aujourdhuiParis(new Date()),
        ...(echeance ? { echeance, echeanceProposee: false } : {}),
        ...(reglages ? { reglages } : {}),
      };
      const nouvelle = await proposerHorsConversation(userId, "proposer_plan", { objectifId: args.objectifId, plan }, new Date());
      if ("erreur" in nouvelle) return res.status(400).json({ message: nouvelle.erreur });
      const a = await annulerProposition(userId, ancienne.id);
      if (!a.ok) {
        await annulerProposition(userId, nouvelle.id);
        return res.status(409).json({ message: a.raison });
      }
      res.json(nouvelle);
    } catch (error: any) {
      console.error("Ajustement du plan :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de l'ajustement du plan" });
    }
  });

  // Plan à rebours validé d'un objectif : la frise recalculée et l'état de chaque étape.
  app.get("/api/fil/objectifs/:id/plan", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = idValide(req.params.id);
      const o = id ? await objectifDe(userId, id) : undefined;
      if (!o) return res.status(404).json({ message: "introuvable" });
      const ligne = await depsPlan.planValide(userId, o.objectif.id);
      if (!ligne) return res.status(404).json({ message: "aucun_plan" });
      const plan: PlanPrepare = {
        methodeId: ligne.methodeId, methodeVersion: ligne.methodeVersion, provisoire: ligne.provisoire,
        methode: (ligne.methode as any) ?? null, pointDeDepart: (ligne.pointDeDepart as any) ?? {},
        ajouts: (ligne.ajouts as any) ?? [], reglages: (ligne.reglages as any) ?? [],
        echeance: String(ligne.echeance), echeanceProposee: false, aujourdhui: String(ligne.aujourdhui),
      };
      const frise = friseOuNull(plan);
      if (!frise) return res.status(404).json({ message: "plan_illisible" });
      const statuts = new Map(o.etapes.map((j) => [j.id, j.status]));
      const jalons = ((ligne.jalons as { phase: number; milestoneId: number }[]) ?? [])
        .map((j) => ({ ...j, status: statuts.get(j.milestoneId) ?? null }));
      res.json({
        plan: { id: ligne.id, provisoire: ligne.provisoire, echeance: plan.echeance, echeanceSuggeree: ligne.echeanceSuggeree ? String(ligne.echeanceSuggeree) : null, couche: (ligne as any).couche ?? null },
        frise, jalons,
      });
    } catch (error: any) {
      console.error("Lecture du plan :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de la lecture du plan" });
    }
  });

  // Un retard ne tient plus en 3 semaines : repousser l'échéance proposée, ou garder la sienne.
  const CorpsEcheance = z.object({ accepter: z.boolean() });
  app.post("/api/fil/objectifs/:id/plan/echeance", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = idValide(req.params.id);
      const o = id ? await objectifDe(userId, id) : undefined;
      if (!o) return res.status(404).json({ message: "introuvable" });
      const corps = CorpsEcheance.safeParse(req.body);
      if (!corps.success) return res.status(400).json({ message: "corps_invalide" });
      // Une stratégie porte sa propre date : « Décaler la suite » la change, avec sa trace.
      if (await objectifPorte(userId, o.objectif)) return res.status(409).json({ message: "strategie_en_cours" });
      const r = await trancherEcheance(userId, o.objectif.id, corps.data.accepter, {
        planValide: depsPlan.planValide,
        majPlan: (planId, champs) => db.update(plansObjectif).set(champs).where(eq(plansObjectif.id, planId)),
        majObjectif: (goalId, champs) => storage.updateProjectGoal(goalId, champs),
        majEtape: depsPlan.majEtape,
      });
      if (!r.ok) return res.status(r.erreur === "introuvable" ? 404 : 409).json({ message: r.erreur });
      res.json(r);
    } catch (error: any) {
      console.error("Échéance du plan :", error?.message || error);
      res.status(500).json({ message: "Erreur lors du choix de l'échéance" });
    }
  });

  // Objectif oublié → « Reprendre » : une tâche courte (15 à 30 min) posée aujourd'hui, rattachée
  // à l'objectif et à son étape en cours (jamais une étape verrouillée), avec son pourquoi. La
  // reprise déjà affichée au matin (titre + pourquoi) est créée telle quelle ; sinon, un appel
  // rapide la propose.
  app.post("/api/fil/objectifs/:id/reprendre", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const id = idValide(req.params.id);
      const o = id ? await objectifDe(userId, id) : undefined;
      if (!id || !o) return res.status(404).json({ message: "introuvable" });
      if (o.objectif.status !== "active") return res.status(409).json({ message: "objectif_inactif" });

      const titreRecu = typeof req.body?.titre === "string" ? req.body.titre.trim().slice(0, 200) : "";
      const pourquoiRecu = typeof req.body?.pourquoi === "string" ? bornerPourquoi(req.body.pourquoi) : "";
      let reprise: { titre: string; pourquoi: string; duree?: number } | null =
        titreRecu && !estPourquoiCreux(pourquoiRecu) ? { titre: titreRecu, pourquoi: pourquoiRecu } : null;
      if (!reprise) {
        if (await isAiBlocked(userId)) {
          console.info(`[fil] reprise de l'objectif ${id} : IA bloquée (plafond) user=${userId}`);
          return res.status(429).json({ message: "ai_monthly_limit_reached" });
        }
        reprise = await tacheDeReprise(userId, id);
        if (!reprise) return res.status(409).json({ message: "generation_impossible" });
      }

      const etape = etapesActives([...o.etapes].sort((a, b) => (a.order ?? 0) - (b.order ?? 0)))[0];
      const brut = req.body?.clientToday;
      const date = typeof brut === "string" && /^\d{4}-\d{2}-\d{2}$/.test(brut) ? brut : aujourdhuiParis();
      const duree = Math.min(REPRISE_MAX, Math.max(REPRISE_MIN, Math.round(reprise.duree ?? 20)));
      const r = await creerTache(userId, {
        title: reprise.titre,
        pourquoi: reprise.pourquoi,
        type: "planning",
        category: "planning",
        priority: 2,
        estimatedDuration: duree,
        scheduledDate: date,
        projectId: o.objectif.projectId,
        goalId: o.objectif.id,
        milestoneId: etape?.id ?? null,
        source: "fil_reprise",
        completed: false,
      });
      if (!r.ok) return res.status(r.status).json({ message: r.message });
      await storage.fixOverlappingTasks(userId, date).catch((e: any) =>
        console.error("[fil] reprise, retassage :", e?.message));
      res.json(r.tache);
    } catch (error: any) {
      console.error("Reprise d'un objectif :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de la reprise" });
    }
  });

  // La liste à trancher, quel que soit le jour : ouverte depuis la tâche de clôture.
  app.get("/api/fil/cloture", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      res.json({ taches: await clotureDuJour(req.userId, new Date()) });
    } catch (error: any) {
      console.error("Liste à trancher :", error?.message || error);
      res.status(500).json({ message: "Erreur lors de la lecture" });
    }
  });

  // Clôture du vendredi : le geste de Jeanne sur une tâche ouverte depuis plus de 7 jours. `faire`
  // la met aujourd'hui, `deplacer` à la date donnée (aujourd'hui ou plus tard), `abandonner`
  // l'archive (jamais supprimée). Naya ne tranche jamais seule : rien d'autre n'appelle ceci.
  app.post("/api/fil/trancher", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      const corps = demandeTrancher.safeParse(req.body ?? {});
      if (!corps.success) return res.status(400).json({ message: "demande_invalide" });
      const r = await trancher(userId, corps.data, new Date(), {
        async lireTache(u, id) {
          const t = await storage.getTask(id);
          return t && t.userId === u ? t : undefined;
        },
        modifierTache,
        archiverTache,
        async marquerTranchee(u, id, semaine) {
          const m = await fusionnerActionData(u, id, "cloture", { tranchee: semaine });
          if (!m.ok) throw new Error(m.message);
        },
      });
      if (!r.ok) {
        // Déjà tranchée ailleurs (cochée ou archivée) : la liste gardée du vendredi est périmée.
        if (r.message === "deja_tranchee") oublierClotureDe(userId);
        return res.status(r.status).json({ message: r.message });
      }
      oublierClotureDe(userId);
      res.json(r.tache);
    } catch (error: any) {
      console.error("Trancher une tâche :", error?.message || error);
      res.status(500).json({ message: "Erreur lors du geste" });
    }
  });

  app.post("/api/fil/rattachements", isAuthenticated, reserveAuFil, async (req: any, res) => {
    try {
      res.json(await proposerRattachements(req.userId, new Date()));
    } catch (error: any) {
      console.error("Rattachement des chaînes :", error?.message || error);
      res.status(500).json({ message: "Erreur lors du rattachement" });
    }
  });
}
