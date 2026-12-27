// Routes de Projets et Stratégie (spec 2026-12-27) : sans logique, tout est dans services/strategie.
import type { Express, NextFunction, Response } from "express";
import { isAuthenticated } from "./auth";
import { strategiesActivesPour } from "./services/fil/interrupteur";
import { apercuPause, mettreEnPause, reprendreProjet, type Refus } from "./services/projets/pause";
import { adopterPlans } from "./services/strategie/adopter";
import { tableauProjets } from "./services/strategie/tableau";
import { vueStrategie } from "./services/strategie/vue";

const actif = (req: any, res: Response, next: NextFunction) => (strategiesActivesPour(req.userId) ? next() : res.status(404).json({ message: "Introuvable" }));
const echec = (res: Response, quoi: string) => (e: any) => {
  console.error(`[strategie] ${quoi} :`, e?.message ?? e);
  if (!res.headersSent) res.status(500).json({ message: "Naya n'a pas pu lire cette page." });
};
const rendre = <T extends { ok: true }>(res: Response, r: T | Refus) => (r.ok ? res.json(r) : res.status(r.status).json({ message: r.message }));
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

  // Une pause arrête les envois ; reprendre ne relance une campagne que sur un « oui » explicite.
  app.get("/api/projects/:id/pause/apercu", isAuthenticated, actif, (req: any, res) => {
    apercuPause(req.userId, Number(req.params.id) || 0).then((r) => rendre(res, r)).catch(echec(res, "aperçu de la pause"));
  });
  app.post("/api/projects/:id/pause", isAuthenticated, actif, (req: any, res) => {
    mettreEnPause(req.userId, Number(req.params.id) || 0, new Date()).then((r) => rendre(res, r)).catch(echec(res, "pause"));
  });
  app.post("/api/projects/:id/reprendre", isAuthenticated, actif, (req: any, res) => {
    reprendreProjet(req.userId, Number(req.params.id) || 0, { campagnes: req.body?.campagnes === true }, new Date()).then((r) => rendre(res, r)).catch(echec(res, "reprise du projet"));
  });
}
