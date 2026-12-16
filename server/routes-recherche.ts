// GET /api/recherche?q= : la recherche de l'écran. Tout est borné à req.userId.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { rechercheGlobale } from "./services/recherche-globale";

export const REQUETE_MAX = 200;

export function registerRechercheRoutes(app: Express, chercher: typeof rechercheGlobale = rechercheGlobale): void {
  app.get("/api/recherche", isAuthenticated, async (req: any, res) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.trim().slice(0, REQUETE_MAX) : "";
      res.json({ resultats: q ? await chercher(req.userId, q) : [] });
    } catch (e: any) {
      console.error("[recherche] écran :", String(e?.message ?? e).split(/\bparams:/)[0].slice(0, 200));
      res.status(500).json({ message: "recherche_indisponible" });
    }
  });
}
