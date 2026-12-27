// Routes de Projets et Stratégie (spec 2026-12-27) : sans logique, tout est dans services/strategie.
import type { Express, NextFunction, Response } from "express";
import { isAuthenticated } from "./auth";
import { strategiesActivesPour } from "./services/fil/interrupteur";
import { adopterPlans } from "./services/strategie/adopter";
import { tableauProjets } from "./services/strategie/tableau";
import { vueStrategie } from "./services/strategie/vue";

const actif = (req: any, res: Response, next: NextFunction) => (strategiesActivesPour(req.userId) ? next() : res.status(404).json({ message: "Introuvable" }));
const echec = (res: Response, quoi: string) => (e: any) => {
  console.error(`[strategie] ${quoi} :`, e?.message ?? e);
  if (!res.headersSent) res.status(500).json({ message: "Naya n'a pas pu lire cette page." });
};
/** Un plan d'avant devient la stratégie en cours ; un échec ne bloque pas la page. */
const reprendre = (userId: string, maintenant: Date) =>
  adopterPlans(userId, maintenant).catch((e: any) => console.error("[strategie] reprise d'un plan :", e?.message ?? e));

export function registerStrategiesRoutes(app: Express) {
  app.get("/api/strategies/actif", isAuthenticated, (req: any, res) => { res.json({ actif: strategiesActivesPour(req.userId) }); });

  app.get("/api/strategies/tableau", isAuthenticated, actif, (req: any, res) => {
    const maintenant = new Date();
    reprendre(req.userId, maintenant).then(() => tableauProjets(req.userId, maintenant)).then((t) => res.json(t)).catch(echec(res, "tableau"));
  });

  app.get("/api/projects/:id/strategie", isAuthenticated, actif, (req: any, res) => {
    const id = Number(req.params.id), maintenant = new Date();
    if (!Number.isInteger(id)) return res.status(404).json({ message: "Introuvable" });
    reprendre(req.userId, maintenant).then(() => vueStrategie(req.userId, id, maintenant))
      .then((v) => (v ? res.json(v) : res.status(404).json({ message: "Introuvable" }))).catch(echec(res, `projet ${id}`));
  });
}
