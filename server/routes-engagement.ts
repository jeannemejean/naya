// Chantier C : la revue de la semaine (personnes qui ont réagi, dans la cible, messages prêts).
// Réservé aux utilisatrices sous ENGAGEMENT_USERS ; ailleurs, la route n'existe pas (404).
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { engagementActifPour } from "./services/engagement/interrupteur";
import { depsRevue, validerRevue, vueRevue, type DepsRevue } from "./services/engagement/revue";

export function registerEngagementRoutes(app: Express, deps: DepsRevue = depsRevue, auth: any = isAuthenticated): void {
  const garde = (req: any, res: any, next: any) => (engagementActifPour(req.userId) ? next() : res.status(404).json({ message: "introuvable" }));

  app.get("/api/engagement/revue", auth, garde, async (req: any, res) => {
    try {
      res.json(await vueRevue(req.userId, deps));
    } catch (e: any) {
      console.error("[engagement] revue :", e?.message ?? e);
      res.status(500).json({ message: "erreur" });
    }
  });

  app.post("/api/engagement/revue/valider", auth, garde, async (req: any, res) => {
    const retenus = Array.isArray(req.body?.retenus) ? req.body.retenus.map(Number).filter((n: number) => Number.isInteger(n) && n > 0) : null;
    if (!retenus) return res.status(400).json({ message: "retenus" });
    const campagnes: Record<number, number> = {};
    for (const [k, v] of Object.entries(req.body?.campagnes ?? {})) {
      const a = Number(k), b = Number(v);
      if (Number.isInteger(a) && Number.isInteger(b)) campagnes[a] = b;
    }
    try {
      res.json(await validerRevue(req.userId, { retenus, campagnes }, deps));
    } catch (e: any) {
      console.error("[engagement] validation de la revue :", e?.message ?? e);
      res.status(500).json({ message: "erreur" });
    }
  });
}
