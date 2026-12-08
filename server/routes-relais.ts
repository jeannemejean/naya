// Chantier B : la page d'un relais (lire, répondre, « pas d'avis », valider). Réservé aux
// utilisatrices sous RELAIS_USERS ; un relais d'une autre utilisatrice n'existe pas (404).
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { relaisActifPour } from "./services/relais/interrupteur";
import { repondre, sansAvis, valider, vueRelais } from "./services/relais/actions";

const id = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const STATUT: Record<string, number> = { introuvable: 404, clos: 409, texte: 400, ia: 502, source_absente: 409 };

export function registerRelaisRoutes(app: Express): void {
  const garde = (req: any, res: any, next: any) => (relaisActifPour(req.userId) ? next() : res.status(404).json({ message: "introuvable" }));

  app.get("/api/relais/:id", isAuthenticated, garde, async (req: any, res) => {
    const r = id(req.params.id) ? await vueRelais(req.userId, id(req.params.id)!) : null;
    if (!r) return res.status(404).json({ message: "introuvable" });
    res.json(r);
  });
  app.post("/api/relais/:id/reponse", isAuthenticated, garde, async (req: any, res) => {
    if (!id(req.params.id)) return res.status(404).json({ message: "introuvable" });
    const r = await repondre(req.userId, id(req.params.id)!, String(req.body?.texte ?? ""));
    if ("erreur" in r) return res.status(STATUT[r.erreur] ?? 400).json({ message: r.erreur });
    res.json(r);
  });
  app.post("/api/relais/:id/sans-avis", isAuthenticated, garde, async (req: any, res) => {
    if (!id(req.params.id)) return res.status(404).json({ message: "introuvable" });
    const r = await sansAvis(req.userId, id(req.params.id)!);
    if ("erreur" in r) return res.status(STATUT[r.erreur] ?? 400).json({ message: r.erreur });
    res.json(r);
  });
  app.post("/api/relais/:id/valider", isAuthenticated, garde, async (req: any, res) => {
    if (!id(req.params.id)) return res.status(404).json({ message: "introuvable" });
    try {
      const r = await valider(req.userId, id(req.params.id)!, String(req.body?.texteLinkedin ?? ""), new Date());
      if ("erreur" in r) return res.status(STATUT[r.erreur] ?? 400).json({ message: r.erreur });
      res.json(r);
    } catch (e: any) {
      console.error("[relais] validation :", e?.message ?? e);
      res.status(500).json({ message: "erreur" });
    }
  });
}
