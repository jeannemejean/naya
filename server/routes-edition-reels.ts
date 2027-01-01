// Les Reels de L'édito (spec 2027-01-01) : corriger, demander un changement, valider, annuler un départ.
// Hors EDITO_REELS_USERS : 404. Seul « Valider » fait partir quelque chose, et seulement ce Reel-là.
import type { Express } from "express";
import type { ReelEdito, SujetEdition } from "@shared/schema";
import { isAuthenticated } from "./auth";
import { reelsActifsPour } from "./services/edition/interrupteur";
import { corriger, demander } from "./services/edition/reels/gestes";
import type { ResultatDepart } from "./services/edition/reels/envoi";
import { proposerMorceau, type TopInstagram } from "./services/metricool/envoi/musique";

export interface DepsRoutesReels {
  actif(userId: string): boolean;
  reel(userId: string, id: number): Promise<ReelEdito | null>;
  sujet(id: number): Promise<SujetEdition | null>;
  /** Faux si le Reel a bougé entre-temps : rien n'est alors écrit. */
  maj(r: ReelEdito, patch: Partial<ReelEdito>): Promise<boolean>;
  top(): Promise<TopInstagram>;
  recentes(userId: string, projectId: number): Promise<Set<string>>;
  /** `affiche` : l'heure et la musique qu'elle a sous les yeux. */
  valider(userId: string, id: number, affiche: { depart?: Date; audioId?: string }): Promise<ResultatDepart>;
  annuler(userId: string, id: number): Promise<ResultatDepart>;
  /** Un Reel déjà parti à Metricool : sa correction l'y suit. */
  suivre(userId: string, id: number): Promise<ResultatDepart>;
  now(): Date;
}

const stockage = () => import("./services/edition/reels/stockage");
const envoi = () => import("./services/edition/reels/envoi-deps");
export const depsRoutesReels: DepsRoutesReels = {
  actif: (u) => reelsActifsPour(u),
  reel: async (u, id) => (await stockage()).reelDe(u, id), sujet: async (id) => (await stockage()).sujetPar(id), maj: async (r, p) => (await stockage()).majReel(r, p),
  top: async () => (await import("./services/metricool/envoi/musique-deps")).topDuJour(),
  recentes: async (u, p) => (await import("./services/metricool/envoi/deps")).depsEnvoi.musiquesRecentes(u, p, new Date(Date.now() - 30 * 86_400_000)),
  valider: async (u, id, a) => (await envoi()).valider(u, id, a), annuler: async (u, id) => (await envoi()).annuler(u, id), suivre: async (u, id) => (await envoi()).suivre(u, id),
  now: () => new Date(),
};

export function registerEditionReelsRoutes(app: Express, deps: DepsRoutesReels = depsRoutesReels): void {
  app.use("/api/edition/reels", isAuthenticated, (req: any, res, next) => {
    if (!deps.actif(req.userId)) return res.status(404).json({ message: "not_found" });
    next();
  });
  /** Le Reel de cette utilisatrice, et son sujet encore ouvert. */
  const avec = (f: (r: ReelEdito, s: SujetEdition, req: any, res: any) => Promise<unknown>) => async (req: any, res: any) => {
    try {
      const n = Number(req.params.id);
      const r = Number.isInteger(n) && n > 0 && n <= 2_147_483_647 ? await deps.reel(req.userId, n) : null;
      const s = r && await deps.sujet(r.sujetId);
      if (!r || !s) return res.status(404).json({ ok: false, erreur: "introuvable" });
      if (s.etat !== "a_relire" && s.etat !== "valide") return res.status(409).json({ ok: false, erreur: "ecarte" });
      await f(r, s, req, res);
    } catch (e: any) {
      console.error("[edito/reels]", e?.message ?? e);
      if (!res.headersSent) res.status(500).json({ ok: false, erreur: "inconnue" });
    }
  };
  const ecrire = async (r: ReelEdito, g: ReturnType<typeof corriger>, res: any): Promise<boolean> => {
    if ("erreur" in g) { res.status(g.statut).json({ ok: false, erreur: g.erreur }); return false; }
    if (Object.keys(g.patch).length && !(await deps.maj(r, g.patch))) { res.status(409).json({ ok: false, erreur: "change" }); return false; }
    return true;
  };
  const repondre = (res: any, d: ResultatDepart) => (d.ok ? res.json(d) : res.status(d.etat === "refus" ? 409 : 502).json({ ...d, erreur: d.etat }));

  app.patch("/api/edition/reels/:id", avec(async (r, _s, req, res) => {
    if (!(await ecrire(r, corriger(r, req.body, deps.now()), res))) return;
    if (r.etat === "valide") return repondre(res, await deps.suivre(req.userId, r.id));
    res.json({ ok: true });
  }));
  app.post("/api/edition/reels/:id/demander", avec(async (r, _s, req, res) => {
    if (await ecrire(r, demander(r, req.body?.texte, deps.now()), res)) res.json({ ok: true });
  }));
  app.get("/api/edition/reels/:id/musiques", avec(async (r, _s, req, res) => {
    const [top, recentes] = await Promise.all([deps.top(), deps.recentes(req.userId, r.projectId).catch(() => new Set<string>())]);
    res.json({ jour: top.jour, morceaux: top.morceaux, proposition: proposerMorceau(top, recentes), choisi: r.envoiMetricool?.musique });
  }));
  app.post("/api/edition/reels/:id/valider", avec(async (r, _s, req, res) => {
    const depart = typeof req.body?.depart === "string" ? new Date(req.body.depart) : null;
    const audioId = typeof req.body?.audioId === "string" ? req.body.audioId : null;
    repondre(res, await deps.valider(req.userId, r.id, { ...(depart && !Number.isNaN(depart.getTime()) ? { depart } : {}), ...(audioId ? { audioId } : {}) }));
  }));
  app.post("/api/edition/reels/:id/annuler", avec(async (r, _s, req, res) => repondre(res, await deps.annuler(req.userId, r.id))));
}
