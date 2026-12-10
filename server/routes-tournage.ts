// La séance de tournage : les scripts des prochains Reels à tourner, et le geste « Tourné ».
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { marquerTourne, reelsDeLaSeance } from "./services/tournage";

const idPositif = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function registerTournageRoutes(app: Express): void {
  app.get("/api/tournage/reels", isAuthenticated, async (req: any, res) => {
    try {
      const tache = idPositif(req.query.tache);
      if (tache == null) return res.status(400).json({ message: "tache_requise" });
      const r = await reelsDeLaSeance(req.userId, tache);
      if (!r) return res.status(404).json({ message: "not_found" });
      res.json(r);
    } catch (e: any) {
      console.error("[tournage] lecture :", e?.message ?? e);
      res.status(500).json({ message: "tournage_failed" });
    }
  });

  app.post("/api/tournage/reels/:id/tourne", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      if (id == null) return res.status(404).json({ message: "not_found" });
      const r = await marquerTourne(req.userId, id);
      if (!r.ok) return res.status(r.status).json({ message: r.message });
      res.json(r);
    } catch (e: any) {
      console.error("[tournage] tourné :", e?.message ?? e);
      res.status(500).json({ message: "tournage_failed" });
    }
  });
}
