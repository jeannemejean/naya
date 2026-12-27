// Routes de Projets et Stratégie (spec 2026-12-27) : sans logique, tout est dans services/strategie.
import type { Mesure } from "@shared/strategie/types";
import type { Express, NextFunction, Response } from "express";
import { z } from "zod";
import { isAuthenticated } from "./auth";
import { strategiesActivesPour } from "./services/fil/interrupteur";
import { apercuPause, mettreEnPause, reprendreProjet, type Refus } from "./services/projets/pause";
import { adopterPlans } from "./services/strategie/adopter";
import type { RefusGeste } from "./services/strategie/refus";
import { ajouterIdee, changerIdee, completer, donnerChiffre, passerALaSuite, replacer, retirer } from "./services/strategie/suivre";
import { tableauProjets } from "./services/strategie/tableau";
import { vueStrategie } from "./services/strategie/vue";

const actif = (req: any, res: Response, next: NextFunction) => (strategiesActivesPour(req.userId) ? next() : res.status(404).json({ message: "Introuvable" }));
const echec = (res: Response, quoi: string) => (e: any) => {
  console.error(`[strategie] ${quoi} :`, e?.message ?? e);
  if (!res.headersSent) res.status(500).json({ message: "Naya n'a pas pu lire cette page." });
};
const rendre = <T extends { ok: true }>(res: Response, r: T | Refus | RefusGeste) =>
  (r.ok ? res.json(r) : res.status(r.status).json({ message: r.message, ...("code" in r ? { code: r.code } : {}) }));
const num = (v: unknown) => Number(v) || 0;

const jour = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const mesure = z.string().regex(/^(clients|rendez_vous|reponses|main|abonnes:\d+)$/) as unknown as z.ZodType<Mesure>;
const CORPS_COMPLETER = z.object({
  mesure, unite: z.string().max(60).default(""), depart: z.number().finite().nullable().default(null), cible: z.number().finite(),
  arret: z.object({ date: jour, mesure, seuil: z.number().finite() }).nullable().default(null),
});
const CORPS_IDEE = z.object({ titre: z.string().max(400).optional(), statut: z.enum(["active", "paused", "completed"]).optional() });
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

  // Les gestes sur une stratégie en cours.
  const geste = (chemin: string, quoi: string, faire: (req: any) => Promise<{ ok: true } | Refus | RefusGeste>) =>
    app.post(`/api/strategies/:id/${chemin}`, isAuthenticated, actif, (req: any, res) => { faire(req).then((r) => rendre(res, r)).catch(echec(res, quoi)); });
  geste("replacer", "replacer", (req) => replacer(req.userId, num(req.params.id), new Date()));
  geste("retirer", "retirer une tâche", (req) => retirer(req.userId, num(req.params.id), String(req.body?.cle ?? ""), new Date()));
  geste("suite", "étape suivante", (req) => passerALaSuite(req.userId, num(req.params.id), new Date()));
  geste("chiffre", "chiffre donné", (req) => donnerChiffre(req.userId, num(req.params.id), typeof req.body?.valeur === "number" ? req.body.valeur : Number.NaN, new Date()));
  app.post("/api/strategies/:id/completer", isAuthenticated, actif, (req: any, res) => {
    const corps = CORPS_COMPLETER.safeParse(req.body);
    if (!corps.success) return res.status(400).json({ message: "Il manque quelque chose pour suivre cette stratégie.", code: "cible_manque" });
    completer(req.userId, num(req.params.id), corps.data, new Date()).then((r) => rendre(res, r)).catch(echec(res, "compléter"));
  });

  // Ce qui attend : des objectifs du projet, sans tâche.
  app.post("/api/projects/:id/idees", isAuthenticated, actif, (req: any, res) => {
    ajouterIdee(req.userId, num(req.params.id), String(req.body?.titre ?? "")).then((r) => rendre(res, r)).catch(echec(res, "nouvelle idée"));
  });
  app.patch("/api/projects/:id/idees/:goalId", isAuthenticated, actif, (req: any, res) => {
    const corps = CORPS_IDEE.safeParse(req.body);
    if (!corps.success) return res.status(400).json({ message: "Rien à changer.", code: "titre" });
    changerIdee(req.userId, num(req.params.id), num(req.params.goalId), corps.data).then((r) => rendre(res, r)).catch(echec(res, "objectif en attente"));
  });
}
