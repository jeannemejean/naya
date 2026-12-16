// Budget de production par projet (spec 2026-12-04) : lecture pour la page Campagnes, réglage.
// Hors drapeau CAMPAGNES_BUDGET_USERS : inactif (lecture vide, réglage 404).
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { budgetProductionActifPour } from "./services/fil/interrupteur";
import { budgetValide } from "./services/campagne/budget/budget";

export function registerBudgetProductionRoutes(app: Express) {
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
      // Un rythme qui vient d'être choisi remplit la semaine tout de suite, sans attendre le jeudi.
      // Le réglage est déjà enregistré : un échec d'écriture n'est jamais un échec du réglage.
      if (budget !== null && budget.max > 0) {
        import("./services/campagne/budget/ecrire-semaine-deps")
          .then(({ ecrireDansLeBudget }) => ecrireDansLeBudget(req.userId, projet.id))
          .catch((e) => console.error("[budget-production] écriture de la semaine :", e?.message ?? e));
      }
    } catch (e: any) {
      res.status(500).json({ message: e.message });
    }
  });
}
