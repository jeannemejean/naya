// Budget de production par projet (spec 2026-12-04) : lecture pour la page Campagnes, réglage.
// Hors drapeau CAMPAGNES_BUDGET_USERS : inactif (lecture vide, réglage 404).
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { budgetProductionActifPour } from "./services/fil/interrupteur";
import { budgetValide } from "./services/campagne/budget/budget";

/** Le temps de trouver le bon chiffre : chaque « + » ou « − » enregistre, seul le dernier fait écrire. */
const ATTENTE_REGLAGE_MS = 15_000;
const enAttente = new Map<string, ReturnType<typeof setTimeout>>();

/**
 * Un rythme qui vient d'être choisi remplit la semaine de ce projet, sans attendre le lendemain matin.
 * `ecrire` faux (rythme retiré ou à zéro) : l'écriture en attente est annulée. Un échec, ou un redémarrage
 * pendant l'attente, n'est jamais un échec du réglage : le passage du matin reprend.
 */
function ecrireApresReglage(userId: string, projectId: number, ecrire: boolean, attente: number): void {
  const cle = `${userId}|${projectId}`;
  clearTimeout(enAttente.get(cle));
  enAttente.delete(cle);
  if (!ecrire) return;
  enAttente.set(cle, setTimeout(() => {
    enAttente.delete(cle);
    import("./services/campagne/budget/ecrire-semaine-deps")
      .then(({ ecrireSemaineDuMoment }) => ecrireSemaineDuMoment(userId, { seulement: projectId }))
      .catch((e) => console.error("[budget-production] écriture de la semaine :", e?.message ?? e));
  }, attente));
}

export function registerBudgetProductionRoutes(app: Express, attente = ATTENTE_REGLAGE_MS) {
  app.get("/api/campagnes/budget", isAuthenticated, async (req: any, res) => {
    try {
      if (!budgetProductionActifPour(req.userId)) return res.json({ actif: false, projets: [] });
      const projets = await storage.getProjects(req.userId);
      res.json({
        actif: true,
        projets: projets.map((p: any) => ({ id: p.id, nom: p.name, budget: budgetValide(p.budgetProduction) ? p.budgetProduction : null })),
      });
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });

  app.put("/api/projects/:id/budget-production", isAuthenticated, async (req: any, res) => {
    try {
      if (!budgetProductionActifPour(req.userId)) return res.status(404).json({ message: "not_found" });
      const projet = await storage.getProject(parseInt(req.params.id), req.userId);
      if (!projet) return res.status(404).json({ message: "not_found" });
      const budget = req.body?.budget ?? null;
      if (budget !== null && !budgetValide(budget)) return res.status(400).json({ message: "budget_invalide" });
      await storage.updateProject(projet.id, req.userId, { budgetProduction: budget } as any);
      res.json({ id: projet.id, budget });
      ecrireApresReglage(req.userId, projet.id, budget !== null && budget.max > 0, attente);
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });
}
