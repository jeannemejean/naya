// server/routes-versions-post.ts — « Ce post sort sur 2 réseaux » : les versions d'un post, la
// reprise de l'une dans l'autre, l'ajout d'un réseau. Tout passe par req.userId.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { reseauDe, type Reseau } from "@shared/formats-reseaux";
import { ajouterVersions, lireVersions, reprendreVersion, reseauxDuProjet, type DepsVersions } from "./services/versions-post/service";
import { depsVersions } from "./services/versions-post/deps";

const idPositif = (v: unknown): number | null => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
};

function lireReseaux(v: unknown): Reseau[] | null {
  if (!Array.isArray(v) || v.length === 0 || v.length > 12) return null;
  const lus = v.map((x) => (typeof x === "string" ? reseauDe(x) : null));
  return lus.every((r) => r !== null) ? Array.from(new Set(lus as Reseau[])) : null;
}

export function registerVersionsPostRoutes(app: Express, deps: DepsVersions = depsVersions): void {
  app.get("/api/content/reseaux-du-projet", isAuthenticated, async (req: any, res) => {
    try {
      res.json({ reseaux: await reseauxDuProjet(deps, req.userId, idPositif(req.query.projectId)) });
    } catch (e: any) {
      console.error("[versions] réseaux du projet :", e?.message);
      res.status(500).json({ message: "versions_failed" });
    }
  });

  app.get("/api/content/:id/versions", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const r = id === null ? null : await lireVersions(deps, req.userId, id);
      if (!r) return res.status(404).json({ message: "not_found" });
      res.json(r);
    } catch (e: any) {
      console.error("[versions] lecture :", e?.message);
      res.status(500).json({ message: "versions_failed" });
    }
  });

  app.post("/api/content/:id/versions/:cible/reprendre", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id), cible = idPositif(req.params.cible);
      if (id === null || cible === null) return res.status(404).json({ message: "not_found" });
      const r = await reprendreVersion(deps, req.userId, id, cible, { texte: req.body?.texte, remplacer: req.body?.remplacer === true });
      if ("refus" in r) return res.status(r.refus === "introuvable" ? 404 : 409).json({ message: r.refus });
      res.json(r);
    } catch (e: any) {
      console.error("[versions] reprise :", e?.message);
      res.status(500).json({ message: "versions_failed" });
    }
  });

  app.post("/api/content/:id/versions", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const reseaux = lireReseaux(req.body?.reseaux);
      if (id === null) return res.status(404).json({ message: "not_found" });
      if (!reseaux) return res.status(400).json({ message: "invalide" });
      const r = await ajouterVersions(deps, req.userId, id, reseaux, req.body?.texte);
      if ("refus" in r) return res.status(r.refus === "introuvable" ? 404 : 409).json({ message: r.refus });
      res.status(201).json(r);
    } catch (e: any) {
      console.error("[versions] ajout :", e?.message);
      res.status(500).json({ message: "versions_failed" });
    }
  });
}
