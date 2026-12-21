// Suppression d'une campagne de prospection. Deux choix, faits dans la boîte de confirmation :
//   - par défaut, ses prospects sont ARCHIVÉS et détachés (rien n'est effacé) : voir
//     storage.deleteProspectionCampaign ;
//   - « ?prospects=supprimer » : chaque prospect rattaché (archivés et prospects test compris)
//     est d'abord SUPPRIMÉ définitivement, une transaction chacun (storage.deleteLeads), puis la
//     campagne. Un seul refus (envoi en cours, erreur) garde la campagne : jamais une campagne
//     supprimée dont des prospects auraient été archivés en silence. Relancer finit le travail.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { storage, type IStorage } from "./storage";

export type DepsSuppressionCampagne = Pick<
  IStorage,
  "getProspectionCampaign" | "getLeadIdsOfProspectionCampaign" | "deleteLeads" | "deleteProspectionCampaign"
>;

export function registerSuppressionCampagneRoutes(app: Express, deps: DepsSuppressionCampagne = storage) {
  app.delete("/api/prospection/campaigns/:id", isAuthenticated, async (req: any, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ message: "invalid_id" });
    const userId: string = req.userId;
    try {
      const campagne = await deps.getProspectionCampaign(id);
      if (!campagne || (campagne as any).userId !== userId) return res.status(404).json({ message: "not_found" });

      if (req.query?.prospects !== "supprimer") {
        await deps.deleteProspectionCampaign(id, userId);
        return res.json({ ok: true, prospects: "archives" });
      }

      const ids = await deps.getLeadIdsOfProspectionCampaign(id, userId);
      let supprimes = 0;
      let bloques = 0;
      if (ids.length) {
        const r = await deps.deleteLeads(ids, userId);
        if (r.refuses.length) {
          return res.status(409).json({ message: "prospects_restants", supprimes: r.supprimes.length, refuses: r.refuses });
        }
        supprimes = r.supprimes.length;
        bloques = r.bloques;
      }
      await deps.deleteProspectionCampaign(id, userId);
      res.json({ ok: true, prospects: "supprimes", supprimes, bloques });
    } catch (e: any) {
      console.error("[Suppression] campagne", id, e?.message);
      res.status(500).json({ message: "delete_failed" });
    }
  });
}
