// server/routes-atelier.ts — l'atelier de contenu (spec 2026-10-14-atelier-contenu-design.md).
//
// Une semaine de posts sur un seul écran : Naya pré-rédige, l'utilisatrice corrige, ajoute
// les visuels et valide. Un post d'un autre compte est toujours introuvable (404).
import { atelierV2ActifPour, reglesContenuActivesPour } from "./services/fil/interrupteur";
import { tachesVideoParPost } from "./services/atelier/chiffres";
import type { Express } from "express";
import { and, eq, sql } from "drizzle-orm";
import { isAuthenticated } from "./auth";
import { storage } from "./storage";
import { db } from "./db";
import { content } from "@shared/schema";
import { etatPost, genreDuPost, lundiDe, manquesPourValider, plusJours } from "@shared/atelier";
import { postModifiable } from "@shared/livrables";
import { jourDuPost } from "./services/campagne/production";
import { proposerTexte, redigerPost, refairePost } from "./services/atelier/redaction";
import { validerPost, devaliderPost, lireModifications, marquerPublie, reponsePublie } from "./services/atelier/validation";
import { formatPermis, reseauDe } from "@shared/formats-reseaux";
import { compteDuPost, depsNote, depsRedaction, depsValidation, mediasDuPost } from "./services/atelier/deps";
import { lireNote, supprimerPostAtelier, traiterNote, type ResultatNote } from "./services/atelier/note";
import { creerLivrable } from "./services/livrables/service";
import { depsComptesMemorisees, type DepsComptes } from "./services/connexions/comptes";
import { livrablesDeps } from "./services/livrables/deps";
import { estUrlMediaDe } from "./services/livrables/urls";
import { oublierCreationDe } from "./services/fil/creation";
import { journaliser } from "./services/gestion-posts/historique";
import { estExterne } from "@shared/posts-externes";
import { raisonsTelephone } from "@shared/finir-telephone";
import { problemesProgrammation } from "@shared/programmation";
import { raisonLisible } from "./services/publication/fiabilite";
import { suiviMetricoolActifPour } from "./services/metricool/suivi/interrupteur";
import { brouillonMetricoolPour, envoiMetricoolActifPour } from "./services/metricool/envoi/interrupteur";
import { etatCarteMetricool } from "@shared/envoi-metricool";
import type { CandidatAConfirmer } from "./services/metricool/suivi/atelier";

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const SANS_DATE_MAX = 50;

/** La réponse d'une action sur un post (note à Naya, suppression). */
function repondreNote(res: any, r: ResultatNote) {
  if (r.statut === "introuvable") return res.status(404).json({ message: "not_found" });
  if (r.statut === "deja_publie") return res.status(409).json({ message: "deja_publie" });
  if (r.statut === "post_externe") return res.status(409).json({ erreur: "post_externe" });
  if (r.statut === "refus") return res.status(402).json({ message: "budget" });
  if (r.statut === "erreur") return res.status(502).json({ message: "redaction_failed" });
  return res.json(r);
}

function idPositif(v: unknown): number | null {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

/** Un post de la semaine, tel que l'écran de l'atelier le montre. */
type Video = { tourner: { id: number; completed: boolean } | null; monter: { id: number; completed: boolean } | null };
async function vuePost(userId: string, p: any, noms: Map<number, string>, comptes: DepsComptes, regles: Map<number, string> = new Map(), video: Video | null = null, aConfirmer?: CandidatAConfirmer[], parMetricool: ReadonlySet<number> = new Set()) {
  const [medias, compte] = await Promise.all([
    mediasDuPost(userId, p),
    compteDuPost(userId, p, comptes).catch(() => null),
  ]);
  const etat = etatPost(p);
  const carteMetricool = etatCarteMetricool(p, p.projectId != null && parMetricool.has(p.projectId) && p.postFormat !== "article" && p.finirSurTelephone !== true);
  const programme = p.autoPost === true && etat === "valide" && p.finirSurTelephone !== true && !parMetricool.has(p.projectId);
  return {
    id: p.id,
    title: p.title,
    body: p.body,
    consigne: p.consigne ?? null,
    platform: p.platform,
    postFormat: p.postFormat,
    genre: genreDuPost(p),
    scheduledFor: p.scheduledFor,
    projectId: p.projectId ?? null,
    projet: p.projectId != null ? noms.get(p.projectId) ?? null : null,
    campaignId: p.campaignId ?? null,
    tendanceProjetId: p.tendanceProjetId ?? null,
    raison: p.raison ?? null,
    script: p.script ?? null,
    etat,
    // Publié par le réseau (Naya ou Metricool l'ont envoyé), et non à la main : ça ne se décoche pas.
    publieParReseau: etat === "publie" && (p.postStatus === "posted" || !!p.platformPostId),
    // Naya publiera seule ce post (programmé) ; sinon, validé, il attend une publication à la main.
    // Un projet qui publie par Metricool : jamais Naya (la carte dit l'état Metricool).
    programme,
    // Validé, il attendra une publication à la main (mêmes raisons que `validerPost`).
    aLaMain: !carteMetricool && (etat === "valide" ? !programme
      : raisonsTelephone(p, problemesProgrammation({ post: p, medias: medias.map((m) => m.genre), compte, maintenant: new Date() })).length > 0),
    // Envoi à Metricool (spec 2026-12-21-metricool-envoi) : null hors d'un projet relié à une marque.
    // Le même réglage que l'envoi, jamais la trace d'un ancien envoi : le bouton dit ce qui va partir.
    metricool: carteMetricool && { ...carteMetricool, enBrouillon: brouillonMetricoolPour(userId, p.platform) },
    erreurPublication: etat !== "publie" && p.postStatus === "failed" && p.lastError ? raisonLisible(p.lastError) : null,
    premierCommentaire: p.premierCommentaire ?? null,
    couvertureOffsetMs: p.couvertureOffsetMs ?? null,
    couvertureUrl: p.couvertureUrl ?? null,
    texteAlternatif: p.texteAlternatif ?? null,
    collaborateurs: Array.isArray(p.collaborateurs) ? p.collaborateurs : null,
    reelDansLeFil: p.reelDansLeFil ?? null,
    nomAudio: p.nomAudio ?? null,
    linkedinDocument: p.linkedinDocument ?? null,
    optionsReseau: p.optionsReseau ?? null,
    finirSurTelephone: p.finirSurTelephone === true,
    medias: medias.map(({ id, url, mimeType, genre }) => ({ id, url, mimeType, genre })),
    manques: etat === "valide" || etat === "publie" ? [] : manquesPourValider({
      genre: genreDuPost(p), body: p.body, scheduledFor: p.scheduledFor, medias: medias.map((m) => m.genre), maintenant: new Date(),
    }),
    compteConnecte: !!compte,
    // Naya t'écoute : les règles encore actives que la rédaction a appliquées (au plus 2).
    // Atelier v2 : source, essai et étapes vidéo (null hors interrupteur).
    sourceId: p.sourceId ?? null,
    essaiId: p.essaiId ?? null,
    salonId: p.salonId ?? null,
    tourner: video?.tourner ?? null,
    monter: video?.monter ?? null,
    reglesAppliquees: (Array.isArray(p.reglesAppliquees) ? p.reglesAppliquees as number[] : [])
      .filter((id) => regles.has(id)).slice(0, 2).map((id) => ({ id, texte: regles.get(id)! })),
    // Écrit hors de Naya (Metricool) : lecture seule ; « Remplace un de mes posts ? » quand Naya doute.
    externe: estExterne(p),
    ...(aConfirmer ? { aConfirmer } : {}),
  };
}

/** Les posts écrits ou acceptés entre deux dates, avec ce qui leur manque : la liste « À valider » du téléphone. */
export async function lirePostsAValider(userId: string, debut: Date, fin: Date) {
  const posts = (await storage.getPostsEntre(userId, debut, fin)).filter((p: any) => !estExterne(p) && ["brouillon", "valide"].includes(etatPost(p)));
  const comptes = depsComptesMemorisees();
  const pids = Array.from(new Set(posts.flatMap((p) => p.projectId ?? [])));
  const [projets, parMetricool] = await Promise.all([
    Promise.all(pids.map((pid) => comptes.getProject(pid, userId))),
    envoiMetricoolActifPour(userId) ? import("./services/metricool/envoi/deps").then((m) => m.projetsParMetricool(userId)) : new Set<number>(),
  ]);
  const noms = new Map(projets.flatMap((p, i) => (p ? [[pids[i], p.name] as const] : [])));
  return Promise.all(posts.map((p) => vuePost(userId, p, noms, comptes, undefined, null, undefined, parMetricool)));
}

export function registerAtelierRoutes(app: Express): void {
  // Fil conducteur : un geste réussi dans l'atelier (rédiger, enregistrer, valider, noter…) change
  // ce que le matin signale en création et en réconciliation ; leurs caches (20 min) sont oubliés.
  // Hors interrupteur, rien n'est jamais gardé : sans effet.
  app.use("/api/atelier", (req: any, res, next) => {
    if (req.method !== "GET") {
      res.on("finish", () => {
        if (req.userId && res.statusCode < 400) oublierCreationDe(req.userId);
      });
    }
    next();
  });

  // Atelier v2 : l'interrupteur seul (aucune lecture), pour choisir l'écran.
  app.get("/api/atelier-v2/actif", isAuthenticated, (req: any, res) => {
    res.json({ actif: atelierV2ActifPour(req.userId) });
  });

  // Les posts sans date : ni une semaine ni le calendrier ne les montrent (brouillon créé depuis un
  // modèle, post que Naya a retiré du calendrier). Avant « :semaine », qui prendrait l'adresse.
  app.get("/api/atelier/sans-date", isAuthenticated, async (req: any, res) => {
    try {
      const posts = await storage.getPostsSansDate(req.userId, SANS_DATE_MAX + 1);
      const noms = new Map((await storage.getProjects(req.userId)).map((p) => [p.id, p.name]));
      res.json({
        posts: posts.slice(0, SANS_DATE_MAX).map((p) => ({
          id: p.id, titre: p.title || (p.consigne ?? ""), platform: p.platform, postFormat: p.postFormat ?? null,
          projectId: p.projectId ?? null, projet: p.projectId != null ? noms.get(p.projectId) ?? null : null,
        })),
        plus: posts.length > SANS_DATE_MAX,
      });
    } catch (e: any) {
      console.error("[Atelier] posts sans date:", e?.message);
      res.status(500).json({ message: "atelier_read_failed" });
    }
  });

  // La semaine (lundi YYYY-MM-DD) : ses posts et ses tâches d'atelier.
  app.get("/api/atelier/:semaine", isAuthenticated, async (req: any, res) => {
    try {
      const semaine = String(req.params.semaine);
      if (!JOUR.test(semaine) || lundiDe(semaine) !== semaine) return res.status(400).json({ message: "semaine_invalide" });
      const userId = req.userId;
      const posts = (await storage.getPostsEntre(userId, new Date(`${plusJours(semaine, -1)}T00:00:00Z`), new Date(`${plusJours(semaine, 8)}T00:00:00Z`)))
        .filter((p) => p.scheduledFor && lundiDe(jourDuPost(p.scheduledFor)) === semaine);
      // Tout en parallèle, chaque projet et la liste des comptes lus une seule fois : la page
      // attendait ici des dizaines d'allers-retours successifs vers la base.
      const comptes = depsComptesMemorisees();
      const pids = Array.from(new Set(posts.map((p) => p.projectId).filter((x): x is number => x != null)));
      const [projets, taches] = await Promise.all([
        Promise.all(pids.map((pid) => comptes.getProject(pid, userId))),
        storage.getTachesAtelier(userId, semaine),
      ]);
      const noms = new Map<number, string>();
      projets.forEach((pr, i) => { if (pr) noms.set(pids[i], pr.name); });
      const regles = new Map<number, string>();
      if (reglesContenuActivesPour(userId) && posts.some((p: any) => Array.isArray(p.reglesAppliquees) && p.reglesAppliquees.length)) {
        const { toutesReglesActives } = await import("./services/regles/stockage");
        for (const r of await toutesReglesActives(userId)) regles.set(r.id, r.texte);
      }
      const v2Actif = atelierV2ActifPour(userId);
      const v2deps = v2Actif ? await import("./services/atelier/v2-deps") : null;
      const [videos, v2] = v2deps
        ? await Promise.all([
            v2deps.tachesVideo(userId, posts.map((p) => p.id)).then(tachesVideoParPost),
            v2deps.contexteV2(userId, semaine, posts as any),
          ])
        : [new Map(), undefined];
      // Posts écrits hors de Naya : les candidats de ceux « à confirmer », les Reels d'essai du jour
      // (interrupteur METRICOOL_SUIVI_USERS). Une lecture en panne ne prive jamais de la semaine.
      const doutes = posts.some((p: any) => estExterne(p) && p.rapprochement === "a_confirmer");
      const suivi = suiviMetricoolActifPour(userId);
      const mc = doutes || suivi ? await import("./services/metricool/suivi/atelier") : null;
      const mcDeps = mc ? (await import("./services/metricool/suivi/deps")).depsAtelierExterne : null;
      const [aConfirmer, essais] = await Promise.all([
        mc && mcDeps && doutes
          ? mc.aConfirmerDeLaSemaine(mcDeps, userId, posts as any).catch((e: any) => { console.warn("[Atelier] candidats Metricool:", e?.message); return new Map<number, CandidatAConfirmer[]>(); })
          : new Map<number, CandidatAConfirmer[]>(),
        mc && mcDeps && suivi
          ? mc.essaisDeLaSemaine(mcDeps, userId, semaine, plusJours(semaine, 6)).catch((e: any) => { console.warn("[Atelier] Reels d'essai:", e?.message); return null; })
          : null,
      ]);
      // Envoi à Metricool : les projets reliés à une marque (interrupteur METRICOOL_ENVOI_USERS).
      const parMetricool = envoiMetricoolActifPour(userId)
        ? await (await import("./services/metricool/envoi/deps")).projetsParMetricool(userId).catch(() => new Set<number>())
        : new Set<number>();
      // Posts d'un salon qui attendent les notes prises sur place : ni rédigés, ni « Naya rédige… ».
      const attentes = posts.some((p: any) => p.salonId != null)
        ? await (await import("./services/salons/deps")).attentesDeNotes(userId, posts as any).catch((e: any) => { console.warn("[Atelier] notes de salon:", e?.message); return new Map<number, { id: number; nom: string }>(); })
        : new Map<number, { id: number; nom: string }>();
      const vues = await Promise.all(posts.map(async (p) => ({
        ...(await vuePost(userId, p, noms, comptes, regles, videos.get(p.id) ?? null, aConfirmer.get(p.id), parMetricool)),
        ...(attentes.has(p.id) ? { attendNotes: attentes.get(p.id)! } : {}),
      })));
      res.json({
        semaine,
        posts: vues,
        essaisParJour: essais?.parJour ?? {},
        essaisParProjet: essais?.parProjet ?? {},
        ...(v2 ? { v2 } : {}),
        taches: taches.map((t) => ({ id: t.id, title: t.title, taskType: t.taskType, completed: t.completed, scheduledDate: t.scheduledDate, estimatedDuration: t.estimatedDuration })),
      });
    } catch (e: any) {
      console.error("[Atelier] lecture:", e?.message);
      res.status(500).json({ message: "atelier_read_failed" });
    }
  });

  // « Remplace un de mes posts ? » sur un post écrit hors de Naya : { contentId: id | null (aucun) }.
  app.post("/api/atelier/externe/:id/remplace", isAuthenticated, async (req: any, res) => {
    const id = idPositif(req.params.id);
    if (id == null) return res.status(404).json({ message: "not_found" });
    const contentId = req.body?.contentId;
    if (contentId !== null && !(typeof contentId === "number" && idPositif(contentId) != null)) return res.status(400).json({ message: "invalide" });
    try {
      const { choisirRemplacement } = await import("./services/metricool/suivi/atelier");
      const { depsAtelierExterne } = await import("./services/metricool/suivi/deps");
      const r = await choisirRemplacement(depsAtelierExterne, req.userId, id, contentId);
      if (r.statut === "introuvable") return res.status(404).json({ message: "not_found" });
      if (r.statut === "invalide") return res.status(400).json({ message: "pas_candidat" });
      if (r.statut === "deja") return res.status(409).json({ erreur: "deja_traite" });
      if (r.statut === "refuse") return res.status(409).json({ message: "remplacement_refuse" });
      res.json(r);
    } catch (e: any) {
      console.error("[Atelier] remplacement Metricool:", e?.message);
      res.status(500).json({ message: "remplacement_failed" });
    }
  });

  // Naya rédige un post encore « à rédiger » (une seule fois ; sinon rien, sans dépense).
  app.post("/api/atelier/posts/:id/rediger", isAuthenticated, async (req: any, res) => {
    const id = idPositif(req.params.id);
    if (id == null) return res.status(404).json({ message: "not_found" });
    const r = await redigerPost(depsRedaction, req.userId, id);
    if (r.statut === "introuvable") return res.status(404).json({ message: "not_found" });
    if (r.statut === "refus") return res.status(402).json({ message: "budget" });
    if (r.statut === "erreur") return res.status(502).json({ message: "redaction_failed" });
    res.json(r);
  });

  // « Refaire » : une nouvelle version, avec une consigne courte facultative.
  app.post("/api/atelier/posts/:id/refaire", isAuthenticated, async (req: any, res) => {
    const id = idPositif(req.params.id);
    if (id == null) return res.status(404).json({ message: "not_found" });
    const consigne = typeof req.body?.consigne === "string" ? req.body.consigne : "";
    const r = await refairePost(depsRedaction, req.userId, id, consigne);
    if (r.statut === "introuvable") return res.status(404).json({ message: "not_found" });
    if (r.statut === "deja") return res.status(409).json({ message: "post_valide" });
    if (r.statut === "attend_notes") return res.status(409).json({ message: "attend_notes" });
    if (r.statut === "refus") return res.status(402).json({ message: "budget" });
    if (r.statut === "erreur") return res.status(502).json({ message: "redaction_failed" });
    res.json(r);
  });

  // « Générer par IA » dans la fenêtre du calendrier : le texte revient au formulaire, rien n'est enregistré.
  app.post("/api/atelier/posts/:id/proposer", isAuthenticated, async (req: any, res) => {
    const id = idPositif(req.params.id);
    if (id == null) return res.status(404).json({ message: "not_found" });
    const mot = (v: unknown) => (typeof v === "string" ? v.slice(0, 5000) : "");
    const r = await proposerTexte(depsRedaction, req.userId, id, { texte: mot(req.body?.texte), titre: mot(req.body?.titre) });
    if (r.statut === "propose") return res.json({ body: r.body });
    if (r.statut === "introuvable") return res.status(404).json({ message: "not_found" });
    if (r.statut === "refus") return res.status(402).json({ message: "budget" });
    if (r.statut === "erreur") return res.status(502).json({ message: "redaction_failed" });
    return res.status(409).json({ message: r.statut === "attend_notes" ? "attend_notes" : "post_valide" });
  });

  // Enregistrement au fil de la frappe (texte, titre, date, format). Un post validé se dévalide d'abord.
  app.patch("/api/atelier/posts/:id", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const post = id == null ? undefined : await storage.getContentById(id, req.userId);
      if (!post) return res.status(404).json({ message: "not_found" });
      if (!postModifiable(post.postStatus) || ["valide", "publie"].includes(etatPost(post as any))) {
        return res.status(409).json({ message: "post_valide" });
      }
      const patch = lireModifications(req.body ?? {}, post.postFormat, req.userId);
      if (!patch) return res.status(400).json({ message: "invalide" });
      // Un format que le réseau du post n'a pas (une story LinkedIn) : jamais enregistré.
      if (patch.postFormat !== undefined && reseauDe(post.platform) && !formatPermis(post.platform, patch.postFormat as string)) {
        return res.status(400).json({ message: "format_reseau" });
      }
      if (Object.keys(patch).length === 0) return res.json({ ok: true });
      // Même chemin que les gestes de Claude (services/atelier/enregistrer.ts).
      const { enregistrerPost } = await import("./services/atelier/enregistrer");
      if (!(await enregistrerPost(req.userId, post, patch))) return res.status(409).json({ message: "post_valide" });
      res.json({ ok: true });
    } catch (e: any) {
      console.error("[Atelier] enregistrement:", e?.message);
      res.status(500).json({ message: "atelier_save_failed" });
    }
  });

  // Chantier D : le script tourné d'un Reel, collé à tout moment (même publié). Ne touche qu'au script.
  app.put("/api/atelier/posts/:id/script", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      if (id == null) return res.status(404).json({ message: "introuvable" });
      const { enregistrerScript } = await import("./services/articles/script");
      const r = await enregistrerScript(req.userId, id, String(req.body?.script ?? ""), {
        lirePost: (userId, i) => storage.getContentById(i, userId) as any,
        majScript: async (userId, i, script) => {
          await db.update(content).set({ script, updatedAt: new Date() } as any).where(and(eq(content.id, i), eq(content.userId, userId)));
        },
      });
      if ("erreur" in r) return res.status(r.erreur === "introuvable" ? 404 : 400).json({ message: r.erreur });
      res.json(r);
    } catch (e: any) {
      console.error("[Atelier] script:", e?.message);
      res.status(500).json({ message: "erreur" });
    }
  });

  app.post("/api/atelier/posts/:id/valider", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      if (id == null) return res.status(404).json({ message: "not_found" });
      const r = await validerPost(depsValidation, req.userId, id, req.body ?? {});
      if (r.statut === "introuvable") return res.status(404).json({ message: "not_found" });
      if (r.statut === "invalide") return res.status(400).json({ message: "invalide" });
      if (r.statut === "en_cours" || r.statut === "deja_publie" || r.statut === "publiee_par_metricool" || r.statut === "deja_valide") return res.status(409).json({ message: r.statut });
      if (r.statut === "manques" || r.statut === "refus_metricool") return res.status(422).json(r);
      await journaliser(req.userId, id, "valide", null);
      res.json(r);
    } catch (e: any) {
      console.error("[Atelier] validation:", e?.message);
      res.status(500).json({ message: "validation_failed" });
    }
  });

  app.delete("/api/atelier/posts/:id/valider", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      if (id == null) return res.status(404).json({ message: "not_found" });
      const r = await devaliderPost(depsValidation, req.userId, id);
      if (r.statut === "introuvable") return res.status(404).json({ message: "not_found" });
      if (r.statut !== "brouillon") return res.status(409).json({ message: r.statut });
      await journaliser(req.userId, id, "devalide", null);
      res.json(r);
    } catch (e: any) {
      console.error("[Atelier] dévalidation:", e?.message);
      res.status(500).json({ message: "devalidation_failed" });
    }
  });

  // « Déjà publié » : un post publié directement dans l'app, coché (ou décoché) sur sa carte.
  app.post("/api/atelier/posts/:id/publiee", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      if (id == null) return res.status(404).json({ message: "not_found" });
      const publiee = req.body?.publiee;
      if (typeof publiee !== "boolean") return res.status(400).json({ message: "invalide" });
      const r = await marquerPublie(depsValidation, req.userId, id, publiee);
      const { code, corps } = reponsePublie(r);
      if (code !== 200) return res.status(code).json(corps);
      if (publiee) await journaliser(req.userId, id, "publie", r.statut === "publiee_par_metricool" ? { parMetricool: true } : { aLaMain: true });
      res.json(corps);
    } catch (e: any) {
      console.error("[Atelier] post publié à la main:", e?.message);
      res.status(500).json({ message: "publiee_failed" });
    }
  });

  // Une note à Naya : « déjà programmé », « plus d'actualité » ou une phrase libre. Naya
  // réécrit le post, le remplace par un autre (même créneau, même objectif) ou le supprime.
  app.post("/api/atelier/posts/:id/note", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      if (id == null) return res.status(404).json({ message: "not_found" });
      const entree = lireNote(req.body);
      if (!entree) return res.status(400).json({ message: "invalide" });
      repondreNote(res, await traiterNote(depsNote, req.userId, id, entree));
    } catch (e: any) {
      console.error("[Atelier] note:", e?.message);
      res.status(500).json({ message: "note_failed" });
    }
  });

  // Supprimer un post depuis l'atelier (sans remplaçant ; ses étapes non faites partent avec lui).
  app.delete("/api/atelier/posts/:id", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      if (id == null) return res.status(404).json({ message: "not_found" });
      repondreNote(res, await supprimerPostAtelier(depsNote, req.userId, id));
    } catch (e: any) {
      console.error("[Atelier] suppression:", e?.message);
      res.status(500).json({ message: "suppression_failed" });
    }
  });

  // Un visuel déposé dans l'atelier : rangé dans la médiathèque (comme un livrable) et joint au post.
  app.post("/api/atelier/posts/:id/visuels", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const post = id == null ? undefined : await storage.getContentById(id, req.userId);
      if (!post) return res.status(404).json({ message: "not_found" });
      if (!postModifiable(post.postStatus) || ["valide", "publie"].includes(etatPost(post as any))) {
        return res.status(409).json({ message: "post_valide" });
      }
      const { url, fileName, mimeType, size } = req.body ?? {};
      if (typeof url !== "string" || !estUrlMediaDe(req.userId, url.trim())) return res.status(400).json({ message: "invalid_url" });
      const l = await creerLivrable(livrablesDeps, {
        userId: req.userId, taskId: null, taskTitle: null, projectId: post.projectId ?? null, kind: "media", content: null,
        url: url.trim(), fileName: typeof fileName === "string" ? fileName : null,
        mimeType: typeof mimeType === "string" ? mimeType : null, size: Number.isFinite(Number(size)) ? Number(size) : null,
      });
      const mediaId = (l as any)?.mediaId;
      if (mediaId == null) return res.status(500).json({ message: "media_failed" });
      await db.execute(sql`
        UPDATE content
           SET media_ids = COALESCE(media_ids, '[]'::jsonb) || jsonb_build_array(${mediaId}::int), updated_at = now()
         WHERE id = ${post.id} AND user_id = ${req.userId}
           AND COALESCE(content_status, '') <> 'ready' AND NOT COALESCE(auto_post, false)
           AND NOT (COALESCE(media_ids, '[]'::jsonb) @> jsonb_build_array(${mediaId}::int))`);
      res.status(201).json({ mediaId });
    } catch (e: any) {
      console.error("[Atelier] visuel:", e?.message);
      res.status(500).json({ message: "visuel_failed" });
    }
  });

  // Retirer un visuel du post (il reste dans la médiathèque).
  app.delete("/api/atelier/posts/:id/visuels/:mediaId", isAuthenticated, async (req: any, res) => {
    try {
      const id = idPositif(req.params.id);
      const mediaId = idPositif(req.params.mediaId);
      const post = id == null ? undefined : await storage.getContentById(id, req.userId);
      if (!post || mediaId == null) return res.status(404).json({ message: "not_found" });
      if (!postModifiable(post.postStatus) || ["valide", "publie"].includes(etatPost(post as any))) {
        return res.status(409).json({ message: "post_valide" });
      }
      await db.execute(sql`
        UPDATE content
           SET media_ids = COALESCE((SELECT jsonb_agg(x) FROM jsonb_array_elements(COALESCE(media_ids, '[]'::jsonb)) x
                                      WHERE x <> to_jsonb(${mediaId}::int)), '[]'::jsonb),
               updated_at = now()
         WHERE id = ${post.id} AND user_id = ${req.userId}
           AND COALESCE(content_status, '') <> 'ready' AND NOT COALESCE(auto_post, false)`);
      res.json({ ok: true });
    } catch (e: any) {
      console.error("[Atelier] retrait visuel:", e?.message);
      res.status(500).json({ message: "visuel_failed" });
    }
  });
}
