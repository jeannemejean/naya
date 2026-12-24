// Les vacances : lire, poser, retirer une période. Aucun appel IA, rien n'est supprimé.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { poserVacances, retirerVacances, vacancesDe, type DepsVacances } from "./services/vacances";

const parDefaut = async () => (await import("./services/vacances/deps")).depsVacances;

export function registerVacancesRoutes(app: Express, charger: () => Promise<DepsVacances> = parDefaut, now: () => Date = () => new Date()): void {
  const prudent = (f: (req: any, res: any) => Promise<unknown>) => async (req: any, res: any) => {
    try { await f(req, res); } catch (e: any) { console.error("[vacances]", e?.message ?? e); if (!res.headersSent) res.status(500).json({ message: "vacances_failed" }); }
  };
  const repondre = (res: any, r: Awaited<ReturnType<typeof poserVacances>>) =>
    r.ok ? res.json(r) : res.status(r.raison === "introuvable" ? 404 : r.raison === "occupe" ? 409 : 400).json({ message: r.raison });

  app.get("/api/vacances", isAuthenticated, prudent(async (req, res) => {
    res.json({ periodes: await vacancesDe(await charger(), req.userId, now()) });
  }));
  app.post("/api/vacances", isAuthenticated, prudent(async (req, res) => {
    repondre(res, await poserVacances(await charger(), req.userId, req.body, now()));
  }));
  app.delete("/api/vacances/:debut", isAuthenticated, prudent(async (req, res) => {
    repondre(res, await retirerVacances(await charger(), req.userId, String(req.params.debut), now()));
  }));
}
