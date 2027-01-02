// L'atelier de contenu : valider un post (spec 2026-10-14, partie 3).
//
// Validé = prêt à partir. Avec un compte connecté, le post est PROGRAMMÉ (`auto_post`) : Naya
// le publie seule à son heure (worker social-publisher). Sans compte, il est validé quand même
// et une tâche « Publier » de 5 min attend le jour J. Rien n'est programmé si le post publié
// ne serait pas celui prévu (texte vide, date passée, visuel ou vidéo manquants).
import type { GenreMedia } from "@shared/programmation";
import { problemesProgrammation, plateformeDe } from "@shared/programmation";
import { etatPost, genreDuPost, lundiDe, manquesPourValider, plusJours, type Manque } from "@shared/atelier";
import { lireOptionsPost } from "@shared/options-post";
import { contenuTelephone, raisonsTelephone, type RaisonTelephone } from "@shared/finir-telephone";
import { estEtapeDuPost, estEtapeEcran, estTachePublier, jourDuPost, postAProduire } from "../campagne/production";
import { texteMax } from "@shared/articles";
import { confieAMetricool, storyALaMain } from "@shared/envoi-metricool";
import { FORMATS_POST, formatPermis, reseauDe } from "@shared/formats-reseaux";
import { lireOptionsReseau } from "@shared/options-reseau";
import { COUVERTURE_IMAGE } from "@shared/couverture";
import { estExterne } from "@shared/posts-externes";
import { estUrlMediaDe } from "../livrables/urls";

const EN_COURS = ["posting", "uploading", "processing"];
// Les formats de tous les réseaux : une seule table (shared/formats-reseaux.ts, spec Metricool § 8).
export { FORMATS_POST } from "@shared/formats-reseaux";
const DUREE_PUBLIER = 5;
/** Deux copier-coller (Substack, puis LinkedIn). */
const DUREE_ARTICLE = 10;

export interface DepsValidation {
  lirePost(id: number, userId: string): Promise<any | undefined>;
  majPost(id: number, userId: string, patch: Record<string, unknown>): Promise<any>;
  mediasDuPost(userId: string, post: any): Promise<GenreMedia[]>;
  /** Les visuels du post qui existent encore, si certains ont quitté la médiathèque ; null : rien à retirer. */
  visuelsRestants?(userId: string, post: any): Promise<number[] | null>;
  /**
   * Les fichiers du post dans l'ordre (adresse dans la médiathèque, nom, nature) : ce que la
   * tâche « Publier » propose de télécharger (lot 10). Absent : aucun lien de téléchargement.
   */
  fichiersDuPost?(userId: string, post: any): Promise<Array<{ url: string; nom?: string | null; genre: GenreMedia }>>;
  /** Le compte qui publierait ce post (périmètre du projet respecté), ou null. */
  compteDuPost(userId: string, post: any): Promise<{ id: number; platform: string; isActive?: boolean | null; expiresAt?: Date | string | null } | null>;
  tachesDuPost(userId: string, contentId: number): Promise<any[]>;
  archiverTaches(userId: string, ids: number[]): Promise<void>;
  creerTache(t: Record<string, unknown>): Promise<any>;
  majTache(userId: string, id: number, patch: Record<string, unknown>): Promise<void>;
  postsEntre(userId: string, debut: Date, fin: Date): Promise<any[]>;
  tachesAtelier(userId: string, semaine: string): Promise<any[]>;
  cocherTaches(userId: string, ids: number[]): Promise<void>;
  /** Rouvre des étapes cochées par erreur : elles retrouvent leur jour prévu. */
  decocherTaches(userId: string, ids: number[]): Promise<void>;
  maintenant(): Date;
  /** Envoi à Metricool (spec 2026-12-21-metricool-envoi). Absent : le chemin actuel, toujours. */
  metricool?: PasserelleMetricool;
}

/** Ce que la validation demande à l'envoi Metricool (service : metricool/envoi/service.ts). */
export interface PasserelleMetricool {
  routage(userId: string, post: any): Promise<{ par: "actuel" } | { par: "refus"; message: string } | { par: "metricool" }>;
  /** Ce que Metricool refuserait, en phrases. */
  problemes(userId: string, post: any): Promise<string[]>;
  /** Envoie ; `valider` part dans la même écriture que le verrou d'envoi. */
  envoyer(userId: string, post: any, routage: any, valider: Record<string, unknown>): Promise<{ envoi: string; message?: string }>;
  /** `publie` : Metricool l'avait déjà publié (ou le publie) ; rien n'est retiré, le post est noté publié. */
  retirer(userId: string, post: any): Promise<{ ok: boolean; message?: string; publie?: boolean }>;
  /** « Déjà publié » : retiré du planificateur, sauf si Metricool l'a publié (ou le publie) : il est alors noté publié. */
  retirerPostPublie(userId: string, post: any): Promise<
    { etat: "retire" } | { etat: "publiee_par_metricool"; le: Date } | { etat: "echec"; message: string }>;
}

export type ResultatValidation =
  | { statut: "programme" | "a_publier_soi_meme" }
  | { statut: "manques"; manques: Array<Manque | "trop_de_visuels" | "format_reseau"> }
  | { statut: "introuvable" | "en_cours" | "deja_publie" | "deja_valide" | "invalide" }
  /** Metricool l'a publié (ou le publie) et Naya l'apprend ici : il est noté publié, rien ne change ni ne repart. */
  | { statut: "publiee_par_metricool" }
  /** Envoyé à Metricool : programmé, en brouillon, arrivé à moitié ou en échec (avec le message). */
  | { statut: "metricool"; envoi: string; message?: string }
  /** Metricool refuserait ce post : rien n'est validé, la raison est dite. */
  | { statut: "refus_metricool"; message: string };

export interface Modifications { body?: unknown; title?: unknown; scheduledFor?: unknown; postFormat?: unknown; premierCommentaire?: unknown; couvertureOffsetMs?: unknown; couvertureUrl?: unknown;
  texteAlternatif?: unknown; collaborateurs?: unknown; reelDansLeFil?: unknown; nomAudio?: unknown; linkedinDocument?: unknown;
  /** Options du réseau (titre, sondage, tableau…), shared/options-reseau.ts. */
  optionsReseau?: unknown;
  /** « À finir sur le téléphone » (lot 10). */
  finirSurTelephone?: unknown }

/** Limite d'Instagram pour un commentaire. */
export const COMMENTAIRE_MAX = 2200;

/** Modifications acceptées, ou null si l'une est invalide. */
export { texteMax } from "@shared/articles";

/** `userId` : pour une image de couverture, acceptée seulement si elle vient de ses propres fichiers. */
export function lireModifications(m: Modifications, postFormat?: string | null, userId?: string): Record<string, unknown> | null {
  const patch: Record<string, unknown> = {};
  if (typeof m.body === "string") patch.body = m.body.slice(0, texteMax(postFormat));
  if (typeof m.title === "string" && m.title.trim()) patch.title = m.title.trim().slice(0, 300);
  if (m.scheduledFor !== undefined) {
    const d = typeof m.scheduledFor === "string" ? new Date(m.scheduledFor) : null;
    if (!d || isNaN(d.getTime())) return null;
    // Une année hors de toute plausibilité (saisie en cours, « 0002 ») : jamais enregistrée.
    const annee = d.getUTCFullYear();
    if (annee < 2020 || annee > 2100) return null;
    patch.scheduledFor = d;
  }
  if (m.postFormat !== undefined) {
    if (!(FORMATS_POST as readonly unknown[]).includes(m.postFormat)) return null;
    patch.postFormat = m.postFormat;
    // Le document PDF est un format sur la carte ; l'ancien publicateur lit linkedin_document
    // (sur un carrousel seulement) : « Document » l'allume, « Multi-images » l'éteint.
    if (m.postFormat === "document") patch.linkedinDocument = true;
    if (m.postFormat === "carousel") patch.linkedinDocument = false;
  }
  if (m.premierCommentaire !== undefined) {
    if (m.premierCommentaire !== null && typeof m.premierCommentaire !== "string") return null;
    const t = (m.premierCommentaire ?? "").trim();
    if (t.length > COMMENTAIRE_MAX) return null;
    patch.premierCommentaire = t || null;
  }
  if (m.couvertureOffsetMs !== undefined) {
    const n = m.couvertureOffsetMs;
    if (n !== null && (typeof n !== "number" || !Number.isInteger(n) || n < 0 || n > 15 * 60_000)) return null;
    patch.couvertureOffsetMs = n;
    // Une seule couverture : un instant choisi dans la vidéo remplace l'image importée, et l'inverse.
    if (n !== null) patch.couvertureUrl = null;
  }
  if (m.couvertureUrl !== undefined) {
    const u = typeof m.couvertureUrl === "string" ? m.couvertureUrl.trim() : m.couvertureUrl;
    if (u !== null && (typeof u !== "string" || !userId || !estUrlMediaDe(userId, u) || !COUVERTURE_IMAGE.test(u))) return null;
    patch.couvertureUrl = u;
    if (u !== null) patch.couvertureOffsetMs = null;
  }
  // Options de publication (alt, collaborateurs, Reel, document LinkedIn).
  const options = lireOptionsPost({
    texteAlternatif: m.texteAlternatif, collaborateurs: m.collaborateurs, reelDansLeFil: m.reelDansLeFil,
    nomAudio: m.nomAudio, linkedinDocument: m.linkedinDocument,
  });
  if (!options) return null;
  Object.assign(patch, options);
  if (m.optionsReseau !== undefined) {
    const o = lireOptionsReseau(m.optionsReseau);
    if (o === undefined) return null;
    patch.optionsReseau = o;
  }
  if (m.finirSurTelephone !== undefined) {
    if (typeof m.finirSurTelephone !== "boolean") return null;
    patch.finirSurTelephone = m.finirSurTelephone;
  }
  return patch;
}

/** Jour et heure de Paris d'un instant. */
export function jourHeureParis(d: Date): { jour: string; heure: string } {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d).map((x) => [x.type, x.value]));
  return { jour: `${p.year}-${p.month}-${p.day}`, heure: `${p.hour}:${p.minute}` };
}
export const plusMinutes = (hhmm: string, n: number) => {
  const [h, m] = hhmm.split(":").map(Number);
  const t = Math.min(24 * 60 - 1, h * 60 + m + n);
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

/** Le brief de la tâche « Publier » : pourquoi elle existe, et ce qu'elle contient. */
export function descriptionPublier(raisons: RaisonTelephone[]): string {
  if (raisons.includes("article")) return "Ton article est prêt sur sa page : copie-le dans Substack, puis dans un article LinkedIn, et coche quand c'est publié.";
  const pourquoi = raisons.includes("story_du_jour")
    ? "Son heure est passée et Metricool ne programme pas dans le passé. Elle garde sa journée : publie-la toi-même aujourd'hui, quand tu veux."
    : raisons.includes("demande")
      ? "À finir sur le téléphone : ce post utilise ce que les API ne permettent pas (stickers, mentions, musique…)."
      : raisons.includes("sans_publication_auto")
        ? "Naya ne publie pas encore seule ce format ou ce réseau : publie ce post depuis l'application."
        : raisons.includes("compte_expire")
          ? "Le compte de ce réseau doit être reconnecté : publie ce post toi-même."
          : "Publie ce post toi-même : aucun compte n'est connecté pour ce réseau.";
  return `${pourquoi} La légende, le premier commentaire, les hashtags et les médias sont prêts à copier et à télécharger.`;
}

const nonFaites = (ts: any[]) => ts.filter((t) => !t.completed && !t.archivedAt);

/** Toute la semaine du post est prête : ses tâches d'atelier non faites sont cochées. */
async function cocherSiSemainePrete(deps: DepsValidation, userId: string, post: any) {
  const lundi = lundiDe(jourDuPost(post.scheduledFor));
  const aujourdhui = jourHeureParis(deps.maintenant()).jour;
  const posts = (await deps.postsEntre(userId, new Date(`${plusJours(lundi, -1)}T00:00:00Z`), new Date(`${plusJours(lundi, 8)}T00:00:00Z`)))
    .filter((p) => p.scheduledFor && lundiDe(jourDuPost(p.scheduledFor)) === lundi && postAProduire(p, aujourdhui));
  if (posts.some((p) => !["valide", "publie"].includes(etatPost(p)))) return;
  const ouvertes = nonFaites(await deps.tachesAtelier(userId, lundi));
  if (ouvertes.length) await deps.cocherTaches(userId, ouvertes.map((t) => t.id));
}

export async function validerPost(deps: DepsValidation, userId: string, id: number, modifs: Modifications): Promise<ResultatValidation> {
  let post = await deps.lirePost(id, userId);
  if (!post) return { statut: "introuvable" };
  if (EN_COURS.includes(post.postStatus)) return { statut: "en_cours" };
  if (etatPost(post) === "publie") return { statut: "deja_publie" };
  // Un post validé part tel quel : on ne le change pas sous le worker (on le dévalide d'abord).
  if (etatPost(post) === "valide") return { statut: "deja_valide" };
  // Sa tâche « Publier » est déjà cochée : l'utilisatrice l'a publié elle-même. On l'enregistre
  // au lieu de recréer une tâche « Publier » (doublon du 15 oct. pour un post publié le 13).
  const publierFaite = (await deps.tachesDuPost(userId, id)).find((t) => t.completed && !t.archivedAt && estTachePublier(t.title));
  if (publierFaite) {
    await deps.majPost(id, userId, {
      publishedAt: publierFaite.completedAt ? new Date(publierFaite.completedAt) : deps.maintenant(), status: "published", contentStatus: "published",
    });
    return { statut: "deja_publie" };
  }
  const patch = lireModifications(modifs, (post as any).postFormat, userId);
  if (!patch) return { statut: "invalide" };
  if (etatPost(post) === "a_rediger") {
    // Son texte est encore la CONSIGNE du plan : jamais publiée. Un texte différent envoyé ici
    // est celui de l'utilisatrice : le post devient un brouillon (la consigne est mise de côté).
    const ecrit = typeof patch.body === "string" && patch.body.trim() && patch.body.trim() !== (post.body ?? "").trim();
    // Une story n'a pas de légende : sans texte ni consigne, il n'y a rien à rédiger.
    const storySansTexte = genreDuPost(post) === "story" && !(post.body ?? "").trim() && post.consigne == null;
    if (!ecrit && !storySansTexte) return { statut: "manques", manques: ["redaction"] };
    patch.contentStatus = "draft";
    if (post.consigne == null) patch.consigne = (post.body ?? "").trim() || post.title || "—";
  }
  // Un visuel supprimé de la médiathèque n'est plus à l'écran : on valide ce qu'elle voit. (Supprimé
  // APRÈS la validation, le publieur refuse et le dit : `media_manquant`.)
  const restants = await deps.visuelsRestants?.(userId, post);
  if (restants) patch.mediaIds = restants;
  if (Object.keys(patch).length) post = await deps.majPost(id, userId, patch);

  const maintenant = deps.maintenant();
  const medias = await deps.mediasDuPost(userId, post);
  const manques: Array<Manque | "trop_de_visuels" | "format_reseau"> = manquesPourValider({
    genre: genreDuPost(post), body: post.body, scheduledFor: post.scheduledFor, medias, maintenant,
  });
  // Un format que son réseau n'a pas (une story LinkedIn) : à changer d'abord.
  if (reseauDe(post.platform) && !formatPermis(post.platform, post.postFormat)) manques.push("format_reseau");
  const compte = await deps.compteDuPost(userId, post);
  const problemes = problemesProgrammation({ post, medias, compte, maintenant });
  // Ce que le réseau lui-même refuserait : Instagram sans visuel, carrousel trop long.
  if (problemes.includes("visuel_requis") && !manques.includes("visuel")) manques.push("visuel");
  if (problemes.includes("trop_de_visuels")) manques.push("trop_de_visuels");
  if (manques.length) return { statut: "manques", manques };

  // Projet relié à une marque Metricool : valider, c'est envoyer (un seul chemin, jamais le worker).
  // Un article et « À finir sur le téléphone » restent à publier à la main.
  let raisons: RaisonTelephone[] = [];
  if (deps.metricool && raisonsTelephone(post, []).length === 0) {
    const routage = await deps.metricool.routage(userId, post);
    if (routage.par === "refus") return { statut: "refus_metricool", message: routage.message };
    if (routage.par === "metricool") {
      // Metricool ne programme pas une heure passée ; une story garde pourtant sa journée : elle
      // se publie à la main, avec la tâche « Publier » du jour.
      if (!storyALaMain(post, maintenant)) return validerParMetricool(deps, deps.metricool, userId, post, routage);
      raisons = ["story_du_jour"];
    }
  }

  // À finir sur le téléphone (lot 10) : demandé sur le post, ou Naya ne peut pas le publier seule
  // (TikTok, compte absent ou expiré). Le post n'est alors jamais programmé, même avec un compte.
  if (!raisons.length) raisons = raisonsTelephone(post, problemes);
  const sansCompte = raisons.length > 0;
  const taches = await deps.tachesDuPost(userId, id);

  let garder: number | null = null;
  if (!sansCompte) {
    await deps.majPost(id, userId, {
      autoPost: true, postStatus: "pending", lastError: null, socialAccountId: compte!.id,
      platform: plateformeDe(post.platform), contentStatus: "ready",
    });
  } else garder = await publierALaMain(deps, userId, post, raisons, taches);

  // Les anciennes étapes d'écran n'ont plus d'objet (la « Publier » de secours reste).
  const aArchiver = nonFaites(taches).filter((t) => estEtapeEcran(t.title) && t.id !== garder).map((t) => t.id);
  if (aArchiver.length) await deps.archiverTaches(userId, aArchiver);

  await cocherSiSemainePrete(deps, userId, { ...post, contentStatus: "ready" }).catch((e) =>
    console.error("[atelier] coche des tâches d'atelier :", e?.message ?? e));
  return { statut: sansCompte ? "a_publier_soi_meme" : "programme" };
}

/**
 * Le post se publie à la main : validé sans programmation, avec sa tâche « Publier » (celle qui
 * existe est mise à jour). Une story passée à la main sur un projet Metricool le garde dans sa
 * trace (et n'attend plus le client). Rend l'id de la tâche « Publier » gardée, s'il y en avait une.
 */
export async function publierALaMain(deps: DepsValidation, userId: string, post: any, raisons: RaisonTelephone[], taches?: any[]): Promise<number | null> {
  const id = post.id;
  const publierExistante = nonFaites(taches ?? await deps.tachesDuPost(userId, id)).find((t) => estTachePublier(t.title));
  const trace = raisons.includes("story_du_jour") ? { envoiMetricool: { ...(post.envoiMetricool ?? {}), attendClient: false, aLaMain: true } } : {};
  await deps.majPost(id, userId, { contentStatus: "ready", autoPost: false, ...trace });
  const { jour, heure } = jourHeureParis(new Date(post.scheduledFor));
  const fichiers = deps.fichiersDuPost ? await deps.fichiersDuPost(userId, post) : [];
  const telephone = contenuTelephone({ post, medias: fichiers, raisons });
  const champs = {
    scheduledDate: jour, scheduledTime: heure, scheduledEndTime: plusMinutes(heure, raisons.includes("article") ? DUREE_ARTICLE : DUREE_PUBLIER),
    estimatedDuration: raisons.includes("article") ? DUREE_ARTICLE : DUREE_PUBLIER, description: descriptionPublier(raisons),
    actionData: { postContent: post.body, platform: plateformeDe(post.platform), contentId: id, telephone, ...(raisons.includes("article") ? { lien: `/article/${id}` } : {}) },
  };
  if (publierExistante) await deps.majTache(userId, publierExistante.id, { ...champs, taskType: "post_publish" });
  else {
    await deps.creerTache({
      userId, projectId: post.projectId ?? undefined, campaignId: post.campaignId ?? undefined, contentId: id,
      title: `Publier — ${(post.title || "post").slice(0, 120)}`,
      type: "content", category: "engagement", priority: 2, taskEnergyType: "execution", source: "campaign",
      taskType: "post_publish", completed: false, ...champs,
    });
  }
  return publierExistante ? publierExistante.id : null;
}

async function validerParMetricool(deps: DepsValidation, mc: PasserelleMetricool, userId: string, post: any, routage: unknown): Promise<ResultatValidation> {
  const problemes = await mc.problemes(userId, post);
  if (problemes.length) return { statut: "refus_metricool", message: problemes.join(" ") };
  // Les étapes d'écran et une « Publier » de secours n'ont plus d'objet : Metricool publie.
  const ouvertes = nonFaites(await deps.tachesDuPost(userId, post.id)).filter((t) => estEtapeEcran(t.title) || estTachePublier(t.title));
  if (ouvertes.length) await deps.archiverTaches(userId, ouvertes.map((t) => t.id));
  const r = await mc.envoyer(userId, post, routage, { contentStatus: "ready", platform: plateformeDe(post.platform) });
  await cocherSiSemainePrete(deps, userId, { ...post, contentStatus: "ready" }).catch((e) =>
    console.error("[atelier] coche des tâches d'atelier :", e?.message ?? e));
  if (r.envoi === "deja_publie") return { statut: "publiee_par_metricool" };
  return { statut: "metricool", envoi: r.envoi, ...(r.message ? { message: r.message } : {}) };
}

/** Annule la validation : le post redevient un brouillon, il ne part plus seul. */
export async function devaliderPost(deps: DepsValidation, userId: string, id: number): Promise<ResultatValidation | { statut: "brouillon"; message?: string }> {
  const post = await deps.lirePost(id, userId);
  if (!post) return { statut: "introuvable" };
  if (EN_COURS.includes(post.postStatus)) return { statut: "en_cours" };
  if (etatPost(post) === "publie") return { statut: "deja_publie" };
  // Confié à Metricool : sorti de son planificateur d'abord (sinon il partirait quand même). Déjà en
  // ligne, il ne redevient pas un brouillon : le valider de nouveau le publierait une seconde fois.
  const retrait = deps.metricool && confieAMetricool(post) ? await deps.metricool.retirer(userId, post) : null;
  if (retrait?.publie) return { statut: "publiee_par_metricool" };
  // Le retrait a pu effacer la trace de l'envoi : elle est relue avant d'être réécrite.
  const envoi = (retrait ? await deps.lirePost(id, userId) : post)?.envoiMetricool;
  await deps.majPost(id, userId, {
    autoPost: false, postStatus: "pending", contentStatus: "draft",
    // Une story passée à la main : revalidée (un autre jour), elle repartira par Metricool.
    ...(envoi?.aLaMain ? { envoiMetricool: { ...envoi, aLaMain: false } } : {}),
  });
  const publier = nonFaites(await deps.tachesDuPost(userId, id)).filter((t) => estTachePublier(t.title)).map((t) => t.id);
  if (publier.length) await deps.archiverTaches(userId, publier);
  return { statut: "brouillon", ...(retrait && !retrait.ok && retrait.message ? { message: retrait.message } : {}) };
}

/**
 * Cocher la tâche « Publier » d'un post, c'est dire qu'il est parti : le post passe publié
 * (il quitte l'atelier et ne regénère plus de tâche). Décocher annule, sauf si le réseau a
 * réellement publié le post (postStatus « posted » ou identifiant de publication).
 * Rend le changement à écrire sur le post, ou null s'il n'y a rien à faire.
 */
export function publicationManuelle(
  tache: { title: string | null; contentId?: number | null; completed: boolean | null; completedAt?: Date | string | null },
  post: { publishedAt?: Date | string | null; postStatus?: string | null; platformPostId?: string | null },
  maintenant: Date,
): { publishedAt: Date | null; status: string; contentStatus: string } | null {
  if (!tache.contentId || !estTachePublier(tache.title)) return null;
  const publieParLeReseau = post.postStatus === "posted" || !!post.platformPostId;
  if (tache.completed && !post.publishedAt && !publieParLeReseau) {
    // Mêmes champs que le calendrier quand on y glisse un post en « publié ».
    return { publishedAt: tache.completedAt ? new Date(tache.completedAt) : maintenant, status: "published", contentStatus: "published" };
  }
  // Retour à l'état d'avant la coche : un post validé, en attente de sa publication à la main.
  if (!tache.completed && post.publishedAt && !publieParLeReseau) return { publishedAt: null, status: "draft", contentStatus: "ready" };
  return null;
}

/**
 * Ce qu'un changement du calendrier (flèche, statut de la fenêtre du post) dit de sa publication : notée
 * à la main (true), reprise (false), ou rien (null). Publié pour de vrai par un réseau, il le reste.
 */
export function basculePublie(
  post: Parameters<typeof etatPost>[0] & { platformPostId?: string | null },
  changements: { publishedAt?: unknown; contentStatus?: unknown },
): boolean | null {
  if (etatPost(post) !== "publie") return changements.publishedAt || changements.contentStatus === "published" ? true : null;
  const quitte = post.contentStatus === "published" && changements.contentStatus != null && changements.contentStatus !== "published";
  return quitte && post.postStatus !== "posted" && !post.platformPostId ? false : null;
}

export type ResultatPublie =
  | { statut: "publiee" | "a_publier" | "introuvable" | "externe" | "en_cours" | "publiee_par_le_reseau" | "publiee_par_metricool" }
  /** Envoyé à Metricool, qui n'a pas pu le retirer : rien n'est coché (il partirait une seconde fois). */
  | { statut: "retrait_impossible"; message: string };

/**
 * « Déjà publié » (stories le 21 déc. 2026, tous les formats le 22) : un post publié
 * directement dans l'app se coche sur sa carte, validé ou non, rédigé ou non. Il passe publié, ses
 * étapes encore ouvertes (tourner, monter, publier) sont cochées avec, et rien ne l'envoie plus.
 * Décoché : il redevient un brouillon (ou « à écrire » s'il n'était pas rédigé), les étapes cochées
 * par ce geste se rouvrent, et sa « Publier » cochée est mise de côté, sinon le revalider le
 * croirait déjà publié.
 */
export async function marquerPublie(deps: DepsValidation, userId: string, id: number, publie: boolean): Promise<ResultatPublie> {
  const post = await deps.lirePost(id, userId);
  if (!post) return { statut: "introuvable" };
  // Écrit hors de Naya : c'est Metricool qui dit s'il est publié.
  if (estExterne(post)) return { statut: "externe" };
  const etat = etatPost(post);
  if (publie) {
    if (etat === "publie") return { statut: "publiee" };
    if (EN_COURS.includes(post.postStatus)) return { statut: "en_cours" };
    const confie = confieAMetricool(post);
    // L'alerte d'un échec n'a plus d'objet. Confié à Metricool : son retrait règle la sienne, ou demande d'y aller voir.
    const alerteReglee = (t: any) => t.source === "publication_echec" || (!confie && t.source === "metricool_envoi");
    const cocherEtapes = async () => {
      const etapes = nonFaites(await deps.tachesDuPost(userId, id)).filter((t) => estEtapeDuPost(t.title) || alerteReglee(t)).map((t) => t.id);
      if (etapes.length) await deps.cocherTaches(userId, etapes);
      // C'était peut-être le dernier post à préparer de sa semaine.
      if (post.scheduledFor) await cocherSiSemainePrete(deps, userId, post).catch((e) =>
        console.error("[atelier] coche des tâches d'atelier :", e?.message ?? e));
    };
    // Confié à Metricool, même sans réponse : retiré de son planificateur d'abord, sinon il partirait une seconde fois.
    if (deps.metricool && confie) {
      const r = await deps.metricool.retirerPostPublie(userId, post);
      if (r.etat === "echec") return { statut: "retrait_impossible", message: r.message };
      if (r.etat === "publiee_par_metricool") {
        await cocherEtapes();
        return { statut: "publiee_par_metricool" };
      }
    }
    await deps.majPost(id, userId, {
      publishedAt: deps.maintenant(), status: "published", autoPost: false,
      // Pas encore rédigé : son étape est gardée, pour y revenir si elle décoche (son texte est encore la consigne).
      ...(etat === "a_rediger" ? {} : { contentStatus: "published" }),
    });
    await cocherEtapes();
    return { statut: "publiee" };
  }
  if (etat !== "publie") return { statut: "a_publier" };
  if (post.postStatus === "posted" || post.platformPostId) return { statut: "publiee_par_le_reseau" };
  const publieLe = new Date(post.publishedAt).getTime();
  // Rien ne repart seul dans Metricool : le revalider l'enverra (comme après une dévalidation).
  await deps.majPost(id, userId, {
    publishedAt: null, status: "draft", autoPost: false,
    // Pas rédigé : son étape est gardée, sauf « Publié » (choisi dans le calendrier), qui n'est plus vrai.
    ...(etatPost({ ...post, publishedAt: null }) !== "a_rediger" ? { contentStatus: "draft" } : post.contentStatus === "published" ? { contentStatus: "idea" } : {}),
    ...(post.envoiMetricool?.aLaMain || post.envoiMetricool?.attendClient
      ? { envoiMetricool: { ...post.envoiMetricool, aLaMain: false, ...(post.envoiMetricool.attendClient ? { attendClient: false } : {}) } } : {}),
  });
  const faites = (await deps.tachesDuPost(userId, id)).filter((t) => t.completed && !t.archivedAt);
  const publier = faites.filter((t) => estTachePublier(t.title)).map((t) => t.id);
  if (publier.length) await deps.archiverTaches(userId, publier);
  // Cochées avec le post, pas avant : un tournage déjà fait le reste.
  const avecLui = faites.filter((t) => estEtapeDuPost(t.title) && !estTachePublier(t.title) && t.completedAt && new Date(t.completedAt).getTime() >= publieLe);
  if (avecLui.length) await deps.decocherTaches(userId, avecLui.map((t) => t.id));
  return { statut: "a_publier" };
}

/** La réponse de la route « Déjà publié » : le code, et la phrase de Metricool quand il y en a une. */
export function reponsePublie(r: ResultatPublie): { code: number; corps: Record<string, unknown> } {
  switch (r.statut) {
    case "introuvable": return { code: 404, corps: { message: "not_found" } };
    case "externe": case "en_cours": case "publiee_par_le_reseau": return { code: 409, corps: { message: r.statut } };
    case "retrait_impossible": return { code: 409, corps: { message: r.statut, detail: r.message } };
    default: return { code: 200, corps: { statut: r.statut } };
  }
}
