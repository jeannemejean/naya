// Envoi à Metricool (spec 2026-12-21-metricool-envoi) : les choix de la carte (musique,
// identifications), le type du compte, le top Instagram du jour, « Renvoyer », et le premier allumage
// (la liste des posts validés qui partiraient, puis leur envoi). Rien ne part sans un geste.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { estEnvoyeParNaya, etatCarteMetricool, lireChoixMetricool, optionsRetirees, type ComptesMarque, type EnvoiMetricool } from "@shared/envoi-metricool";
import { reseauDe } from "@shared/formats-reseaux";
import type { TopInstagram } from "./services/metricool/envoi/musique";
import type { LigneAllumage } from "./services/metricool/envoi/allumage";
import { envoiMetricoolActifPour } from "./services/metricool/envoi/interrupteur";

const JOUR_MS = 86_400_000;

export interface DepsRoutesEnvoi {
  actif(userId: string): boolean;
  parMetricool(userId: string, projectId: number | null): Promise<boolean>;
  lirePost(id: number, userId: string): Promise<any | undefined>;
  /** Fusionne les choix dans `envoi_metricool` ; null si un envoi du post est en cours (rien d'écrit). */
  ecrireChoix(id: number, userId: string, choix: Partial<EnvoiMetricool>): Promise<any | null>;
  /** Un post envoyé : sa mise à jour dans Metricool (ou son retrait s'il n'est plus validé). */
  suivre(userId: string, id: number): Promise<void>;
  renvoyer(userId: string, post: any): Promise<{ envoi: string; message?: string }>;
  top(): Promise<TopInstagram>;
  recents(userId: string, projectId: number | null): Promise<Set<string>>;
  liste(userId: string): Promise<LigneAllumage[]>;
  envoyerListe(userId: string, ids: number[]): Promise<{ envoyes: number; attenteClient: number; echecs: Array<{ id: number; titre: string; message: string }> }>;
  /** Le type du compte de la marque du post ; null si inconnu. */
  compte(userId: string, post: any): Promise<ComptesMarque | null>;
}

const idPositif = (v: unknown) => { const n = Number(v); return Number.isInteger(n) && n > 0 ? n : null; };
const EN_COURS = new Set(["uploading", "posting", "processing"]);

export const depsRoutesEnvoi: DepsRoutesEnvoi = {
  actif: (u) => envoiMetricoolActifPour(u),
  parMetricool: async (u, p) => (await import("./services/metricool/envoi/deps")).projetParMetricool(u, p),
  lirePost: async (id, u) => (await import("./storage")).storage.getContentById(id, u),
  async ecrireChoix(id, u, choix) {
    const [{ db }, { content }, { and, eq, sql }] = await Promise.all([import("./db"), import("@shared/schema"), import("drizzle-orm")]);
    // Fusion dans la base (jamais d'écrasement d'une trace d'envoi), jamais pendant un envoi.
    const [p] = await db.update(content)
      .set({ envoiMetricool: sql`coalesce(${content.envoiMetricool}, '{}'::jsonb) || ${JSON.stringify(choix)}::jsonb`, updatedAt: new Date() } as any)
      .where(and(eq(content.id, id), eq(content.userId, u), sql`coalesce(${content.postStatus}, '') not in ('uploading', 'posting', 'processing')`))
      .returning();
    return p ?? null;
  },
  suivre: async (u, id) => (await import("./services/metricool/envoi/deps")).suivreChangement(u, id),
  renvoyer: async (u, post) => {
    const [{ renvoyerPost }, { depsEnvoi }] = await Promise.all([import("./services/metricool/envoi/service"), import("./services/metricool/envoi/deps")]);
    return renvoyerPost(depsEnvoi, u, post);
  },
  top: async () => (await import("./services/metricool/envoi/musique-deps")).topDuJour(),
  recents: async (u, p) => (await import("./services/metricool/envoi/deps")).depsEnvoi.musiquesRecentes(u, p, new Date(Date.now() - 30 * JOUR_MS)),
  liste: async (u) => {
    const [{ listeAllumage }, { depsAllumage }] = await Promise.all([import("./services/metricool/envoi/allumage"), import("./services/metricool/envoi/deps")]);
    return listeAllumage(depsAllumage, u);
  },
  envoyerListe: async (u, ids) => {
    const [{ envoyerAllumage }, { depsAllumage }] = await Promise.all([import("./services/metricool/envoi/allumage"), import("./services/metricool/envoi/deps")]);
    return envoyerAllumage(depsAllumage, u, ids);
  },
  compte: async (u, post) => {
    const [{ compteDuPost }, { depsEnvoi }] = await Promise.all([import("./services/metricool/envoi/service"), import("./services/metricool/envoi/deps")]);
    return compteDuPost(depsEnvoi, u, post);
  },
};

export function registerMetricoolEnvoiRoutes(app: Express, deps: DepsRoutesEnvoi = depsRoutesEnvoi): void {
  // Le top Instagram du jour, et le morceau que Naya propose pour ce Reel.
  app.get("/api/atelier/posts/:id/musique", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const post = id == null ? undefined : await deps.lirePost(id, req.userId);
      if (!post) return res.status(404).json({ message: "not_found" });
      const [{ proposerMorceau }, top, recents] = await Promise.all([
        import("./services/metricool/envoi/musique"), deps.top(), deps.recents(req.userId, post.projectId ?? null).catch(() => new Set<string>()),
      ]);
      res.json({
        jour: top.jour, morceaux: top.morceaux, proposition: proposerMorceau(top, recents),
        choisi: (post.envoiMetricool as EnvoiMetricool | null)?.musique,
      });
    } catch (e: any) {
      console.error("[metricool/envoi] top du jour :", e?.message);
      res.status(500).json({ message: "erreur" });
    }
  });

  // Le type du compte de la marque (spec § 8) : la carte retire ce qu'il n'a pas, et dit pourquoi.
  app.get("/api/atelier/posts/:id/metricool/compte", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const post = id == null ? undefined : await deps.lirePost(id, req.userId);
      if (!post) return res.status(404).json({ message: "not_found" });
      const compte = await deps.compte(req.userId, post).catch(() => null);
      res.json({ compte, retirees: optionsRetirees(reseauDe(post.platform) ?? "", compte) });
    } catch (e: any) {
      console.error("[metricool/envoi] type du compte :", e?.message);
      res.status(500).json({ message: "erreur" });
    }
  });

  // Musique et identifications. Un post déjà envoyé est mis à jour dans Metricool.
  app.put("/api/atelier/posts/:id/metricool", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const choix = lireChoixMetricool(req.body);
      if (!choix) return res.status(400).json({ message: "invalide" });
      const post = id == null ? undefined : await deps.lirePost(id, req.userId);
      if (!post) return res.status(404).json({ message: "not_found" });
      if ((post.origine ?? "").startsWith("metricool")) return res.status(409).json({ erreur: "post_externe" });
      if (post.publishedAt || post.postStatus === "posted") return res.status(409).json({ message: "Ce post est déjà publié." });
      if (EN_COURS.has(post.postStatus ?? "")) return res.status(409).json({ message: "Un envoi de ce post est en cours : réessaie dans un instant." });
      const ecrit = await deps.ecrireChoix(post.id, req.userId, choix);
      if (!ecrit) return res.status(409).json({ message: "Un envoi de ce post est en cours : réessaie dans un instant." });
      if (estEnvoyeParNaya(post)) await deps.suivre(req.userId, post.id);
      const lu = (await deps.lirePost(post.id, req.userId)) ?? ecrit;
      res.json({ metricool: etatCarteMetricool(lu, await deps.parMetricool(req.userId, lu.projectId ?? null)) });
    } catch (e: any) {
      console.error("[metricool/envoi] choix :", e?.message);
      res.status(500).json({ message: "erreur" });
    }
  });

  app.post("/api/atelier/posts/:id/metricool/renvoyer", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const post = id == null ? undefined : await deps.lirePost(id, req.userId);
      if (!post) return res.status(404).json({ message: "not_found" });
      const r = await deps.renvoyer(req.userId, post);
      if (r.envoi === "refus") return res.status(409).json({ message: r.message });
      res.json(r);
    } catch (e: any) {
      console.error("[metricool/envoi] renvoi :", e?.message);
      res.status(500).json({ message: "erreur" });
    }
  });

  // Premier allumage : la liste d'abord (rien ne part), puis l'envoi des seuls posts montrés,
  // interrupteur allumé seulement.
  app.get("/api/metricool/envoi/allumage", isAuthenticated, async (req: any, res) => {
    try {
      // Lisible interrupteur éteint : la liste se montre AVANT d'allumer. Rien n'y part.
      res.json({ actif: deps.actif(req.userId), posts: await deps.liste(req.userId) });
    } catch (e: any) {
      console.error("[metricool/envoi] liste :", e?.message);
      res.status(500).json({ message: "erreur" });
    }
  });

  app.post("/api/metricool/envoi/allumage", isAuthenticated, async (req: any, res) => {
    try {
      const ids = req.body?.ids;
      if (!Array.isArray(ids) || ids.length > 200 || !ids.every((x: unknown) => idPositif(x) != null)) return res.status(400).json({ message: "invalide" });
      if (!deps.actif(req.userId)) return res.status(409).json({ message: "L'envoi par Metricool n'est pas allumé." });
      res.json(await deps.envoyerListe(req.userId, ids.map(Number)));
    } catch (e: any) {
      console.error("[metricool/envoi] envoi de la liste :", e?.message);
      res.status(500).json({ message: "erreur" });
    }
  });
}
