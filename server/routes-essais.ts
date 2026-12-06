// Atelier v2, « Tes envies » (spec 2026-12-06-atelier-board, objectif 6) : proposer, ajuster,
// lancer, annuler un essai, et trancher son bilan. Rien ne bouge sans un clic de l'utilisatrice.
// Un essai d'un autre compte est introuvable (404).
import type { Express } from "express";
import type { Essai, InsertEssai } from "@shared/schema";
import type { PropositionVue } from "@shared/agent";
import { isAuthenticated } from "./auth";
import { lundiDeDebut } from "./services/essais/pur";
import { atelierV2ActifPour, budgetProductionActifPour } from "./services/fil/interrupteur";

export interface DepsRoutesEssais {
  actif(userId: string): boolean;
  liste(userId: string, projectId: number | null): Promise<Essai[]>;
  lire(userId: string, id: number): Promise<Essai | null>;
  proposer(userId: string, projectId: number, envie: string): Promise<{ essai: Essai; mesurable: boolean } | { erreur: string }>;
  maj(userId: string, id: number, attendu: string, patch: Partial<InsertEssai>): Promise<boolean>;
  creer(e: InsertEssai): Promise<Essai>;
  proposerRegle(userId: string, args: { projetId: number; texte: string; sens: "suivre" }): Promise<PropositionVue | { erreur: string }>;
  aujourdhui(): string;
}

const id = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const texte = (v: unknown, max: number) => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);

export const depsRoutesEssais: DepsRoutesEssais = {
  actif: (u) => atelierV2ActifPour(u) && budgetProductionActifPour(u),
  liste: async (u, p) => (await import("./services/essais/stockage")).essaisDe(u, p),
  lire: async (u, i) => (await import("./services/essais/stockage")).essaiDe(u, i),
  proposer: async (u, p, e) => {
    const { proposerEssai, depsEssai } = await import("./services/essais/formuler");
    return proposerEssai(u, p, e, depsEssai);
  },
  maj: async (u, i, a, p) => (await import("./services/essais/stockage")).majEssai(u, i, a, p),
  creer: async (e) => (await import("./services/essais/stockage")).creerEssai(e),
  proposerRegle: async (u, args) => (await import("./services/agent/propositions")).proposerHorsConversation(u, "retenir_regle", args, new Date()),
  aujourdhui: () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date()),
};

export function registerEssaisRoutes(app: Express, deps: DepsRoutesEssais = depsRoutesEssais): void {
  app.use("/api/essais", isAuthenticated, (req: any, res, next) => {
    if (!deps.actif(req.userId)) return res.status(403).json({ message: "inactif" });
    next();
  });

  // Un essai de l'utilisatrice au statut attendu, sinon la réponse (404 / 409) est déjà partie.
  const charger = async (req: any, res: any, statut: string): Promise<Essai | null> => {
    const i = id(req.params.id);
    const e = i != null ? await deps.lire(req.userId, i) : null;
    if (!e) { res.status(404).json({ message: "not_found" }); return null; }
    if (e.statut !== statut) { res.status(409).json({ message: "statut", statut: e.statut }); return null; }
    return e;
  };
  const prudent = (f: (req: any, res: any) => Promise<unknown>) => async (req: any, res: any) => {
    try { await f(req, res); } catch (e: any) { console.error("[essais]", e?.message ?? e); if (!res.headersSent) res.status(500).json({ message: "essais_failed" }); }
  };

  app.get("/api/essais", prudent(async (req, res) => {
    res.json(await deps.liste(req.userId, id(req.query.projet)));
  }));

  app.post("/api/essais", prudent(async (req, res) => {
    const p = id(req.body?.projectId);
    const envie = texte(req.body?.envie, 500);
    if (p == null || !envie) return res.status(400).json({ message: "envie_invalide" });
    const r = await deps.proposer(req.userId, p, envie);
    if ("erreur" in r) return res.status(r.erreur === "projet" ? 404 : r.erreur === "ia" ? 502 : 403).json({ message: r.erreur });
    res.json(r);
  }));

  app.patch("/api/essais/:id", prudent(async (req, res) => {
    const e = await charger(req, res, "propose");
    if (!e) return;
    const patch: Partial<InsertEssai> = {};
    if (req.body?.titre !== undefined) { const t = texte(req.body.titre, 80); if (!t) return res.status(400).json({ message: "titre" }); patch.titre = t; }
    if (req.body?.consigne !== undefined) { const c = texte(req.body.consigne, 600); if (!c) return res.status(400).json({ message: "consigne" }); patch.consigne = c; }
    if (req.body?.reseau !== undefined) { const r = texte(req.body.reseau, 30); if (!r) return res.status(400).json({ message: "reseau" }); patch.reseau = r.toLowerCase(); }
    if (!(await deps.maj(req.userId, e.id, "propose", patch))) return res.status(409).json({ message: "statut" });
    res.json({ ...e, ...patch });
  }));

  app.post("/api/essais/:id/lancer", prudent(async (req, res) => {
    const e = await charger(req, res, "propose");
    if (!e) return;
    // Un essai à la fois par projet : deux essais se disputeraient la même place du budget.
    if ((await deps.liste(req.userId, e.projectId)).some((x) => x.statut === "en_cours" && x.id !== e.id)) {
      return res.status(409).json({ message: "essai_en_cours" });
    }
    const lundiDebut = lundiDeDebut(deps.aujourdhui());
    if (!(await deps.maj(req.userId, e.id, "propose", { statut: "en_cours", lundiDebut }))) return res.status(409).json({ message: "statut" });
    res.json({ ...e, statut: "en_cours", lundiDebut });
  }));

  app.post("/api/essais/:id/annuler", prudent(async (req, res) => {
    const e = await charger(req, res, "propose");
    if (!e) return;
    if (!(await deps.maj(req.userId, e.id, "propose", { statut: "annule" }))) return res.status(409).json({ message: "statut" });
    res.json({ ok: true });
  }));

  app.post("/api/essais/:id/bilan", prudent(async (req, res) => {
    const choix = req.body?.choix;
    if (!["garder", "adapter", "arreter"].includes(choix)) return res.status(400).json({ message: "choix" });
    const consigne = choix === "adapter" ? texte(req.body?.consigne, 600) : null;
    if (choix === "adapter" && !consigne) return res.status(400).json({ message: "consigne" });
    const e = await charger(req, res, "bilan");
    if (!e) return;
    if (choix === "garder") {
      if (!(await deps.maj(req.userId, e.id, "bilan", { statut: "garde" }))) return res.status(409).json({ message: "statut" });
      const proposition = await deps.proposerRegle(req.userId, { projetId: e.projectId, texte: `Continuer les « ${e.titre} » (essai concluant)`, sens: "suivre" });
      return res.json({ statut: "garde", proposition: "erreur" in proposition ? null : proposition });
    }
    if (!(await deps.maj(req.userId, e.id, "bilan", { statut: "arrete" }))) return res.status(409).json({ message: "statut" });
    if (choix === "arreter") return res.json({ statut: "arrete" });
    const suite = await deps.creer({
      userId: req.userId, projectId: e.projectId, envie: e.envie, titre: e.titre, format: e.format, reseau: e.reseau,
      pilier: e.pilier, consigne: consigne!, statut: "en_cours", lundiDebut: lundiDeDebut(deps.aujourdhui()), semaines: e.semaines, reprendDe: e.id,
    });
    res.json({ statut: "arrete", suite });
  }));
}
