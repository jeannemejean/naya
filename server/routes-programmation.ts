// server/routes-programmation.ts — programmer un post du calendrier de contenu.
//
// Programmer = autoPost passe à true : le worker social-publisher publie le post à son
// heure, sur le compte connecté. Rien ne part sans ce clic. Les règles (ce qui bloque, le
// format qui part) sont dans @shared/programmation ; ici on lit l'état et on l'écrit.
import type { Express } from "express";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { compteDePublication } from "./services/connexions/comptes";
import { journaliser, journaliserChangement } from "./services/gestion-posts/historique";
import { raisonLisible } from "./services/publication/fiabilite";
import { champsRelanceValidation, journaliserRelanceSiEdite } from "./services/validation/relance";
import { etatPost } from "@shared/atelier";
import { formatMontre } from "@shared/options-reseau";
import { estStory } from "@shared/stories-du-jour";
import {
  formatDePublication, plateformeDe, problemesProgrammation, type GenreMedia,
} from "@shared/programmation";

const EN_COURS = ["posting", "uploading", "processing"];
/** Les échecs que l'écran sait dire dans la langue du compte ; les autres partent en clair d'ici. */
const ERREURS_DE_L_ECRAN = new Set(["plateforme_non_supportee", "compte_absent", "compte_expire", "media_required"]);

/** Son texte est encore la consigne de Naya. (Une story sans texte ni consigne n'a rien à rédiger.) */
const aRediger = (post: any) =>
  etatPost(post) === "a_rediger" && !(estStory(post.postFormat) && !(post.body ?? "").trim() && post.consigne == null);

async function etatProgrammation(userId: string, post: any) {
  const ids = Array.isArray(post.mediaIds) ? (post.mediaIds as unknown[]).map(Number) : [];
  const medias: GenreMedia[] = [];
  const presents: number[] = [];
  for (const id of ids) {
    const m = await storage.getMediaItemById(id, userId);
    if (!m?.url) continue;
    presents.push(id);
    medias.push((m.mimeType || "").startsWith("video/") ? "video" : "image");
  }
  if (medias.length === 0 && post.mediaUrl) medias.push("image");
  // Le compte du périmètre du post (projet client → ses comptes seulement, jamais ceux de
  // l'utilisatrice) : même résolution que le worker qui publiera.
  // Un projet qui publie par Metricool n'utilise jamais ce compte : on annonce celui de sa marque.
  const { annoncePost } = await import("./services/metricool/envoi/deps");
  const metricool = await annoncePost(userId, post);
  const choix = metricool ? null : await compteDePublication({ ...post, userId });
  const compte = choix && "compte" in choix ? choix.compte : null;
  const rediger = aRediger(post);
  return {
    programme: post.autoPost === true && post.postStatus !== "posted",
    etat: post.postStatus ?? "pending",
    derniereErreur: !post.lastError ? null : ERREURS_DE_L_ECRAN.has(post.lastError) ? post.lastError : raisonLisible(post.lastError),
    publieLe: post.publishedAt ?? null,
    scheduledFor: post.scheduledFor ?? null,
    plateforme: plateformeDe(post.platform),
    compte: compte ? { id: compte.id, platform: compte.platform, accountName: compte.accountName ?? null, isActive: compte.isActive, expiresAt: compte.expiresAt ?? null } : null,
    medias,
    format: formatDePublication(post.postFormat, medias),
    nbVisuels: medias.length,
    // Des visuels ont quitté la médiathèque : ceux qui restent (programmer garde ce que l'écran montre).
    ...(presents.length < ids.length ? { visuelsRestants: presents } : {}),
    metricool,
    postFormat: formatMontre(post.platform, post.postFormat, post.linkedinDocument),
    aRediger: rediger,
    texte: post.body ?? "",
    problemes: [...(rediger ? ["a_rediger" as const] : []), ...problemesProgrammation({ post, medias, compte, maintenant: new Date() })],
  };
}

function idPositif(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export function registerProgrammationRoutes(app: Express): void {
  app.get("/api/content/:id/programmation", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const post = id == null ? undefined : await storage.getContentById(id, req.userId);
      if (!post) return res.status(404).json({ message: "not_found" });
      res.json(await etatProgrammation(req.userId, post));
    } catch (e: any) {
      console.error("[Programmation] lecture:", e?.message);
      res.status(500).json({ message: "programmation_read_failed" });
    }
  });

  // Programme le post. Le texte et la date en cours d'édition dans la fenêtre partent avec
  // la demande : on programme ce que l'utilisatrice voit, pas une version plus ancienne.
  app.post("/api/content/:id/programmation", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      let post: any = id == null ? undefined : await storage.getContentById(id, req.userId);
      if (!post) return res.status(404).json({ message: "not_found" });
      if (EN_COURS.includes(post.postStatus)) return res.status(409).json({ message: "publication_en_cours" });
      // « À finir sur le téléphone » (lot 10) : jamais programmé ; il se valide dans l'atelier,
      // qui pose la tâche « Publier » avec la légende et les médias.
      if (post.finirSurTelephone === true) return res.status(409).json({ message: "a_finir_sur_telephone" });
      // Projet qui publie par Metricool : il part en le validant dans l'atelier, jamais par le worker.
      const { projetParMetricool } = await import("./services/metricool/envoi/deps");
      if (await projetParMetricool(req.userId, post.projectId)) return res.status(409).json({ message: "par_metricool", texte: "Ce projet publie par Metricool : valide le post dans l'atelier, il y partira." });

      const { body, title, scheduledFor } = req.body ?? {};
      const maj: Record<string, unknown> = {};
      if (typeof body === "string") maj.body = body;
      // Un vrai texte à la place de la consigne : le post devient un brouillon (consigne mise de côté),
      // comme à la validation dans l'atelier.
      if (aRediger(post) && typeof body === "string" && body.trim() && body.trim() !== (post.body ?? "").trim()) {
        maj.contentStatus = "draft";
        if (post.consigne == null) maj.consigne = (post.body ?? "").trim() || post.title || "—";
      }
      if (typeof title === "string" && title.trim()) maj.title = title;
      if (scheduledFor !== undefined) {
        const d = scheduledFor ? new Date(scheduledFor) : null;
        if (d && isNaN(d.getTime())) return res.status(400).json({ message: "invalid_date" });
        maj.scheduledFor = d;
      }
      if (Object.keys(maj).length) {
        const avant = post;
        // Relance de la validation client dans la même écriture que la modification.
        post = await storage.updateContent(post.id, { ...maj, ...champsRelanceValidation(avant, maj) } as any);
        await journaliserChangement(req.userId, avant, maj);
        await journaliserRelanceSiEdite(req.userId, avant, maj);
      }

      const etat = await etatProgrammation(req.userId, post);
      if (etat.problemes.length) return res.status(422).json({ message: "programmation_impossible", ...etat });

      post = await storage.updateContent(post.id, {
        autoPost: true,
        postStatus: "pending",
        lastError: null,
        socialAccountId: etat.compte!.id,
        platform: etat.plateforme,
        contentStatus: "ready",
        ...("visuelsRestants" in etat ? { mediaIds: etat.visuelsRestants } : {}),
      } as any);
      await journaliser(req.userId, post.id, "programme", { compte: etat.compte!.id, plateforme: etat.plateforme });
      res.json(await etatProgrammation(req.userId, post));
    } catch (e: any) {
      console.error("[Programmation] programmer:", e?.message);
      res.status(500).json({ message: "programmation_failed" });
    }
  });

  // Annule la programmation : le post reste dans le calendrier, il ne part plus seul.
  app.delete("/api/content/:id/programmation", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      let post: any = id == null ? undefined : await storage.getContentById(id, req.userId);
      if (!post) return res.status(404).json({ message: "not_found" });
      if (EN_COURS.includes(post.postStatus)) return res.status(409).json({ message: "publication_en_cours" });
      if (post.postStatus === "posted") return res.status(409).json({ message: "deja_publie" });
      const etaitProgramme = post.autoPost === true;
      post = await storage.updateContent(post.id, { autoPost: false, postStatus: "pending" } as any);
      if (etaitProgramme) await journaliser(req.userId, post.id, "deprogramme", null);
      res.json(await etatProgrammation(req.userId, post));
    } catch (e: any) {
      console.error("[Programmation] annuler:", e?.message);
      res.status(500).json({ message: "programmation_cancel_failed" });
    }
  });
}
