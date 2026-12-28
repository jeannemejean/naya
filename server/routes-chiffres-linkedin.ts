// Les chiffres de chaque post LinkedIn (spec 2026-12-28-chiffres-linkedin), pour la liste sous « Ce
// qui marche » et pour les cartes des posts publiés. Lecture seule. À part de « Ce qui marche » :
// une lenteur ou une panne de LinkedIn ne retient pas les constats.
import type { Express } from "express";
import type { ChiffresLinkedin, CompteLinkedin } from "@shared/chiffres-linkedin";
import { isAuthenticated } from "./auth";
import type { PostNaya } from "./services/atelier/ce-qui-marche";
import { compteLinkedin } from "./services/atelier/chiffres-linkedin";
import { atelierV2ActifPour } from "./services/fil/interrupteur";
import { PERIODE_LUE_MS, type CompteLinkedinLu } from "./services/metricool/releve-linkedin";

export interface DepsChiffresLinkedin {
  actif(userId: string): boolean;
  projets(userId: string): Promise<{ id: number; nom: string }[]>;
  linkedin(userId: string, projectId: number): Promise<CompteLinkedinLu[] | null>;
  /** Les posts de Naya du projet sur la même période, pour retrouver chaque carte. */
  postsNaya(userId: string, projectId: number): Promise<PostNaya[]>;
  maintenant(): Date;
}

export const depsChiffresLinkedin: DepsChiffresLinkedin = {
  actif: (u) => atelierV2ActifPour(u),
  projets: async (u) => (await (await import("./storage")).storage.getProjects(u)).map((p: any) => ({ id: p.id, nom: p.name })),
  linkedin: async (u, p) => (await import("./services/metricool/releve-linkedin")).linkedinDuProjet(u, p),
  postsNaya: async (u, p) => (await import("./services/atelier/ce-qui-marche-deps")).postsNaya(u, p, new Date(), PERIODE_LUE_MS / 86_400_000 + 1),
  maintenant: () => new Date(),
};

async function duProjet(deps: DepsChiffresLinkedin, userId: string, p: { id: number; nom: string }, maintenant: Date): Promise<Omit<ChiffresLinkedin, "depuis">> {
  const vide = (cle: string, nom: string, statut: CompteLinkedin["statut"]): CompteLinkedin => ({ cle, projectId: p.id, nom, statut, moyenne: null, nonDonnes: [], posts: [] });
  try {
    const lus = await deps.linkedin(userId, p.id);
    if (!lus?.length) return { comptes: [], parPost: {} };
    const posts = await deps.postsNaya(userId, p.id).catch((e: any) => { console.error("[chiffres-linkedin] posts :", e?.message ?? e); return [] as PostNaya[]; });
    const comptes: CompteLinkedin[] = [];
    let parPost: ChiffresLinkedin["parPost"] = {};
    for (const c of lus) {
      const cle = `${p.id}:${c.blogId}`;
      const nom = lus.length > 1 ? c.nom : p.nom;
      if (c.statut === "ok") {
        const r = compteLinkedin({ cle, projectId: p.id, nom }, c.posts, posts, maintenant);
        comptes.push(r.compte);
        parPost = { ...parPost, ...r.parPost };
      } else if (c.statut === "illisible" || posts.some((x) => x.platform.toLowerCase() === "linkedin")) {
        // Un compte sans LinkedIn chez Metricool n'a rien à dire, sauf si ce projet publie sur LinkedIn.
        comptes.push(vide(cle, nom, c.statut));
      }
    }
    return { comptes, parPost };
  } catch (e: any) {
    console.error("[chiffres-linkedin]", e?.message ?? e);
    return { comptes: [vide(String(p.id), p.nom, "illisible")], parPost: {} };
  }
}

export function registerChiffresLinkedinRoutes(app: Express, deps: DepsChiffresLinkedin = depsChiffresLinkedin): void {
  app.get("/api/atelier-v2/chiffres-linkedin", isAuthenticated, async (req: any, res) => {
    try {
      if (!deps.actif(req.userId)) return res.status(403).json({ message: "inactif" });
      const demande = String(req.query.projet ?? "tout");
      const projets = await deps.projets(req.userId);
      const retenus = demande === "tout" ? projets : projets.filter((p) => String(p.id) === demande);
      if (demande !== "tout" && retenus.length === 0) return res.status(404).json({ message: "not_found" });
      const maintenant = deps.maintenant();
      const lus = await Promise.all(retenus.map((p) => duProjet(deps, req.userId, p, maintenant)));
      const r: ChiffresLinkedin = {
        depuis: new Date(maintenant.getTime() - PERIODE_LUE_MS).toISOString(),
        comptes: lus.flatMap((x) => x.comptes),
        parPost: Object.assign({}, ...lus.map((x) => x.parPost)),
      };
      res.json(r);
    } catch (e: any) {
      console.error("[chiffres-linkedin]", e?.message ?? e);
      if (!res.headersSent) res.status(500).json({ message: "chiffres_linkedin_failed" });
    }
  });
}
