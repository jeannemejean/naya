// Suppression d'une campagne de prospection. Deux choix, faits dans la boîte de confirmation :
//   - par défaut, ses prospects sont ARCHIVÉS et détachés (rien n'est effacé), en une seule
//     transaction : voir storage.deleteProspectionCampaign ;
//   - « ?prospects=supprimer » : la campagne passe d'abord EN PAUSE (plus aucun envoi ni sourcing
//     pendant la suite, qui peut être longue), puis chaque prospect rattaché (archivés et prospects
//     test compris) est SUPPRIMÉ définitivement, une transaction chacun (storage.deleteLeads), puis
//     la campagne. Un prospect qui n'a pas pu partir (envoi en cours, erreur) garde la campagne, en
//     pause : jamais une campagne supprimée dont des prospects auraient été archivés en silence.
//     Relancer finit le travail. Un prospect déjà parti entre-temps (« introuvable ») ne bloque pas.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { storage, type IStorage } from "./storage";

export type DepsSuppressionCampagne = Pick<
  IStorage,
  "getProspectionCampaign" | "getLeadIdsOfProspectionCampaign" | "deleteLeads" | "deleteProspectionCampaign" | "updateProspectionCampaign"
>;

function idValide(brut: unknown): number | null {
  const id = Number(brut);
  return Number.isInteger(id) && id > 0 ? id : null;
}

export function registerSuppressionCampagneRoutes(app: Express, deps: DepsSuppressionCampagne = storage) {
  const sienne = async (id: number, userId: string) => {
    const campagne = await deps.getProspectionCampaign(id);
    return !!campagne && campagne.userId === userId;
  };

  // Ce que la case « supprimer aussi ses prospects » emporterait : la liste des prospects du
  // client ne voit pas les archivés, ce compte si.
  app.get("/api/prospection/campaigns/:id/prospects-rattaches", isAuthenticated, async (req: any, res) => {
    const id = idValide(req.params.id);
    if (!id) return res.status(400).json({ message: "invalid_id" });
    try {
      if (!(await sienne(id, req.userId))) return res.status(404).json({ message: "not_found" });
      res.json({ total: (await deps.getLeadIdsOfProspectionCampaign(id, req.userId)).length });
    } catch (e: any) {
      console.error("[Suppression] compte de la campagne", id, e?.message);
      res.status(500).json({ message: "count_failed" });
    }
  });

  app.delete("/api/prospection/campaigns/:id", isAuthenticated, async (req: any, res) => {
    const id = idValide(req.params.id);
    if (!id) return res.status(400).json({ message: "invalid_id" });
    const userId: string = req.userId;
    try {
      if (!(await sienne(id, userId))) return res.status(404).json({ message: "not_found" });

      if (req.query?.prospects !== "supprimer") {
        await deps.deleteProspectionCampaign(id, userId);
        return res.json({ ok: true, prospects: "archives" });
      }

      await deps.updateProspectionCampaign(id, userId, { status: "paused" });
      const ids = await deps.getLeadIdsOfProspectionCampaign(id, userId);
      let supprimes = 0;
      let bloques = 0;
      if (ids.length) {
        const r = await deps.deleteLeads(ids, userId);
        const refuses = r.refuses.filter((x) => x.raison !== "introuvable");
        if (refuses.length) {
          return res.status(409).json({ message: "prospects_restants", supprimes: r.supprimes.length, refuses });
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
