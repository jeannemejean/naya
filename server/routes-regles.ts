// Règles de contenu (spec 2026-12-06, « Naya t'écoute ») : l'encadré « Ce que Naya a retenu » de
// l'atelier. Lire (règles, rythme, propositions en attente), modifier, retirer, changer le rythme.
// Les propositions se valident par les routes existantes /api/agent/propositions/:id/valider|annuler.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { reglesContenuActivesPour } from "./services/fil/interrupteur";
import { modifierRegle, regleDe, reglesDuProjet, retirerRegle } from "./services/regles/stockage";
import { proposerRepriseSiPremiere } from "./services/regles/reprise";
import { depot } from "./services/agent/depot";
import { ecrireRythme, PREFIXE_RYTHME, rythmeDeLaMarque, rythmeValide, texteRythme } from "./services/campagne/rythme";
import { estDoublon, normaliserTexte } from "./services/regles/pur";

const idPositif = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

export function registerReglesRoutes(app: Express) {
  app.get("/api/regles", isAuthenticated, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      if (!reglesContenuActivesPour(userId)) return res.json({ actif: false });
      const brut = String(req.query.projet ?? "tous");
      const projectId = brut === "tous" ? null : idPositif(brut);
      if (brut !== "tous" && projectId == null) return res.status(400).json({ message: "projet_invalide" });
      if (projectId != null && !(await storage.getProject(projectId, userId))) return res.status(404).json({ message: "not_found" });
      // En arrière-plan : la carte de reprise apparaîtra à la relecture suivante de l'encadré.
      void proposerRepriseSiPremiere(userId).catch((e: any) => console.error("[regles] reprise :", e?.message ?? e));
      const [projets, regles, rythme, attente] = await Promise.all([
        storage.getProjects(userId),
        reglesDuProjet(userId, projectId),
        projectId != null ? rythmeDeLaMarque(userId, projectId) : Promise.resolve(null),
        depot.propositionsEnAttente(userId, ["retenir_regle", "reprendre_regles"], new Date()),
      ]);
      const propositions = attente
        // Les règles de réponse à la communauté (chantier 4) vivent dans l'écran Communauté.
        .filter((p) => (p.arguments as any)?.portee !== "communaute")
        .filter((p) => p.outil === "reprendre_regles" || ((p.arguments as any)?.projetId ?? null) === projectId)
        .map((p) => ({ id: p.id, outil: p.outil, changements: p.changements, expireA: p.expireA, arguments: p.arguments }));
      res.json({
        actif: true,
        projets: projets.map((p) => ({ id: p.id, nom: p.name })),
        regles,
        rythme: rythme ? rythme.texte.slice(PREFIXE_RYTHME.length) : null,
        propositions,
      });
    } catch (e: any) {
      console.error("[regles] GET :", e?.message ?? e);
      res.status(500).json({ message: "regles_failed" });
    }
  });

  app.patch("/api/regles/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      if (!reglesContenuActivesPour(userId)) return res.status(404).json({ message: "not_found" });
      const id = idPositif(req.params.id);
      const texte = normaliserTexte(typeof req.body?.texte === "string" ? req.body.texte : "");
      if (!texte) return res.status(400).json({ message: "texte_vide" });
      const regle = id != null ? await regleDe(userId, id) : null;
      if (!regle) return res.status(404).json({ message: "not_found" });
      const autres = (await reglesDuProjet(userId, regle.projectId)).filter((r) => r.id !== regle.id);
      if (estDoublon(texte, autres)) return res.status(409).json({ message: "deja_retenue" });
      if (!(await modifierRegle(userId, regle.id, texte))) return res.status(404).json({ message: "not_found" });
      res.json({ ok: true });
    } catch (e: any) {
      console.error("[regles] PATCH :", e?.message ?? e);
      res.status(500).json({ message: "regles_failed" });
    }
  });

  app.delete("/api/regles/:id", isAuthenticated, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      if (!reglesContenuActivesPour(userId)) return res.status(404).json({ message: "not_found" });
      const id = idPositif(req.params.id);
      if (id == null || !(await retirerRegle(userId, id))) return res.status(404).json({ message: "not_found" });
      res.json({ ok: true });
    } catch (e: any) {
      console.error("[regles] DELETE :", e?.message ?? e);
      res.status(500).json({ message: "regles_failed" });
    }
  });

  app.put("/api/regles/rythme/:projectId", isAuthenticated, async (req: any, res) => {
    try {
      const userId: string = req.userId;
      if (!reglesContenuActivesPour(userId)) return res.status(404).json({ message: "not_found" });
      const projectId = idPositif(req.params.projectId);
      const projet = projectId != null ? await storage.getProject(projectId, userId) : undefined;
      if (!projet) return res.status(404).json({ message: "not_found" });
      const n = req.body?.postsParSemaine;
      if (!rythmeValide(n)) return res.status(400).json({ message: "rythme_invalide" });
      // La précision déjà retenue (« l'agence publie 3 actus par jour ailleurs ») est gardée.
      const actuel = await rythmeDeLaMarque(userId, projet.id);
      const ancienneBase = actuel ? texteRythme(actuel.parSemaine) : null;
      const precision = actuel && ancienneBase && actuel.texte.startsWith(ancienneBase) ? actuel.texte.slice(ancienneBase.length).trim() : "";
      await ecrireRythme(userId, projet.id, texteRythme(n, precision || undefined));
      res.json({ ok: true });
    } catch (e: any) {
      console.error("[regles] PUT rythme :", e?.message ?? e);
      res.status(500).json({ message: "regles_failed" });
    }
  });
}
