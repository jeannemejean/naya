// Envoi à Metricool (spec 2026-12-21-metricool-envoi, § 2) : le post Naya → le corps de
// POST /v2/scheduler/posts, ce que Metricool refuserait (dit avant l'envoi) et l'empreinte de
// ce qui est parti. PUR.
import { createHash } from "crypto";
import type { EnvoiMetricool } from "@shared/envoi-metricool";
import { heureMurale } from "../client";

export interface MediaEnvoi { url: string; genre: "image" | "video" }

/** Ce que l'envoi lit d'un post (une ligne de `content`). */
export interface PostEnvoi {
  id: number;
  title?: string | null;
  body?: string | null;
  platform: string;
  postFormat?: string | null;
  scheduledFor: Date | string | null;
  premierCommentaire?: string | null;
  texteAlternatif?: string | null;
  collaborateurs?: string[] | null;
  couvertureUrl?: string | null;
  couvertureOffsetMs?: number | null;
  reelDansLeFil?: boolean | null;
  nomAudio?: string | null;
  linkedinDocument?: boolean | null;
  envoiMetricool?: EnvoiMetricool | null;
}

/** Réseaux que Naya envoie par Metricool (Pinterest demande un tableau : jamais par cette voie). */
export const RESEAUX_ENVOI = ["instagram", "facebook", "linkedin", "tiktok", "youtube", "bluesky", "threads"] as const;
const FUSEAU = "Europe/Paris";

export const reseauEnvoi = (platform: string | null | undefined) => (platform ?? "").trim().toLowerCase();

type Genre = "story" | "reel" | "video" | "post";
/** Le genre publié : story, Reel (ou Short), vidéo seule, ou post (image, carrousel, texte). */
function genreEnvoi(post: PostEnvoi, medias: MediaEnvoi[]): Genre {
  const f = post.postFormat ?? "";
  if (f === "story") return "story";
  if (f === "reel" || f === "short") return "reel";
  if (f === "feed_video" || (medias.length === 1 && medias[0].genre === "video")) return "video";
  return "post";
}

/** Type Instagram du post : POST, STORY, REEL ou TRIAL_REEL (une vidéo seule part en Reel). */
export function typeInstagram(post: PostEnvoi, medias: MediaEnvoi[]): "POST" | "STORY" | "REEL" | "TRIAL_REEL" {
  const g = genreEnvoi(post, medias);
  if (g === "story") return "STORY";
  if (g === "reel" || g === "video") return post.envoiMetricool?.essai === true ? "TRIAL_REEL" : "REEL";
  return "POST";
}

const texte = (s: string | null | undefined) => (s ?? "").trim();
const COUVERTURE_IMAGE = /\.(jpe?g|png)(\?|#|$)/i;

/** La couverture choisie, seulement là où Metricool l'accepte (sinon il refuse tout le post). */
function couverture(post: PostEnvoi, medias: MediaEnvoi[], reseau: string, typeIg: string | null, typeFb: string | null): Record<string, unknown> {
  if (medias.length !== 1 || medias[0].genre !== "video") return {};
  const applicable = reseau === "instagram" ? typeIg === "REEL" || typeIg === "TRIAL_REEL"
    : reseau === "facebook" ? typeFb !== "STORY"
    : ["tiktok", "youtube", "linkedin"].includes(reseau);
  if (!applicable) return {};
  if (post.couvertureUrl && COUVERTURE_IMAGE.test(post.couvertureUrl)) return { videoThumbnailUrl: post.couvertureUrl };
  if (typeof post.couvertureOffsetMs === "number" && post.couvertureOffsetMs >= 0) return { videoCoverMilliseconds: Math.round(post.couvertureOffsetMs) };
  return {};
}

function donneesInstagram(post: PostEnvoi, medias: MediaEnvoi[], type: ReturnType<typeof typeInstagram>): Record<string, unknown> {
  const d: Record<string, unknown> = { type };
  const reel = type === "REEL" || type === "TRIAL_REEL";
  if (type === "REEL") d.showReelOnFeed = post.reelDansLeFil !== false;
  // Reel d'essai : montré d'abord aux non-abonnés, jamais partagé seul à ses abonnés ensuite.
  if (type === "TRIAL_REEL") d.shareTrialAutomatically = false;
  d.isAiGenerated = false;
  const collab = (post.collaborateurs ?? []).map((u) => u.trim().replace(/^@/, "")).filter(Boolean);
  if (collab.length && type !== "STORY") d.collaborators = collab.map((username) => ({ username }));
  // Comptes identifiés : sur la première image (jamais sur une vidéo de carrousel), « 0 » pour un Reel.
  const noms = post.envoiMetricool?.identifications ?? [];
  if (noms.length && type !== "STORY") {
    const pos = reel ? 0 : medias.findIndex((m) => m.genre === "image");
    if (pos >= 0) d.carouselTags = { [String(pos)]: noms.map((username) => (reel ? { username } : { username, x: 0.5, y: 0.5 })) };
  }
  if (reel && texte(post.nomAudio)) d.audioName = texte(post.nomAudio);
  const m = post.envoiMetricool?.musique;
  if (reel && m) d.audioConfiguration = { audioId: m.audioId, audioType: "music", title: m.titre, displayArtist: m.artiste };
  return d;
}

/** Le corps de POST (ou PUT) /v2/scheduler/posts pour un post Naya sur un réseau. */
export function chargeMetricool(post: PostEnvoi, medias: MediaEnvoi[], o: { brouillon: boolean }): Record<string, any> {
  const reseau = reseauEnvoi(post.platform);
  const g = genreEnvoi(post, medias);
  const typeIg = reseau === "instagram" ? typeInstagram(post, medias) : null;
  const typeFb = reseau === "facebook" ? (g === "story" ? "STORY" : g === "reel" ? "REEL" : "POST") : null;
  const quand = post.scheduledFor ? new Date(post.scheduledFor) : new Date(NaN);
  const story = g === "story" && (reseau === "instagram" || reseau === "facebook");
  const c: Record<string, any> = {
    publicationDate: { dateTime: isNaN(quand.getTime()) ? "" : heureMurale(quand, FUSEAU), timezone: FUSEAU },
    // Une story publiée seule ne porte pas de texte (Metricool la refuserait).
    text: story ? "" : (post.body ?? ""),
    providers: [{ network: reseau }],
    media: medias.map((m) => m.url),
    autoPublish: true,
    draft: o.brouillon,
    shortener: false,
  };
  if (texte(post.premierCommentaire) && !story) c.firstCommentText = texte(post.premierCommentaire);
  const alt = texte(post.texteAlternatif);
  if (alt && medias.some((m) => m.genre === "image")) c.mediaAltText = medias.map((m) => (m.genre === "image" ? alt : ""));
  Object.assign(c, couverture(post, medias, reseau, typeIg, typeFb));
  if (typeIg) c.instagramData = donneesInstagram(post, medias, typeIg);
  if (typeFb) c.facebookData = { type: typeFb };
  if (reseau === "linkedin") {
    const pdf = post.linkedinDocument === true && medias.filter((m) => m.genre === "image").length > 1;
    c.linkedinData = { type: "post", previewIncluded: true, publishImagesAsPDF: pdf, ...(pdf ? { documentTitle: texte(post.title) || "Document" } : {}) };
  }
  if (reseau === "tiktok") {
    c.tiktokData = {
      privacyOption: "PUBLIC_TO_EVERYONE", disableComment: false, disableDuet: false, disableStitch: false,
      autoAddMusic: false, commercialContentThirdParty: false, commercialContentOwnBrand: false,
    };
  }
  if (reseau === "youtube") c.youtubeData = { title: texte(post.title), type: g === "reel" ? "short" : "video", privacy: "public", madeForKids: false };
  if (reseau === "bluesky") c.blueskyData = {};
  if (reseau === "threads") c.threadsData = {};
  return c;
}

export type ProblemeEnvoi =
  | "reseau_non_pris" | "reseau_absent_marque" | "video_requise" | "media_requis" | "texte_requis"
  | "bluesky_300" | "titre_youtube" | "date_manquante" | "date_trop_proche";

/** Ce que Metricool refuserait, dit à la validation plutôt qu'après l'envoi. */
export function problemesEnvoi(post: PostEnvoi, medias: MediaEnvoi[], maintenant: Date, margeMs: number): ProblemeEnvoi[] {
  const reseau = reseauEnvoi(post.platform);
  if (!(RESEAUX_ENVOI as readonly string[]).includes(reseau)) return ["reseau_non_pris"];
  const p: ProblemeEnvoi[] = [];
  const g = genreEnvoi(post, medias);
  const video = medias.some((m) => m.genre === "video");
  const besoinVideo = reseau === "youtube" || (reseau === "instagram" && (g === "reel" || g === "video")) || (reseau === "facebook" && g === "reel");
  if (besoinVideo && !video) p.push("video_requise");
  else if (!medias.length && (reseau === "instagram" || reseau === "tiktok" || g === "story")) p.push("media_requis");
  const sansTexte = reseau === "instagram" || (reseau === "facebook" && g === "story");
  if (!sansTexte && !texte(post.body) && !p.length) p.push("texte_requis");
  if (reseau === "bluesky" && Array.from(post.body ?? "").length > 300) p.push("bluesky_300");
  if (reseau === "youtube" && !texte(post.title)) p.push("titre_youtube");
  const quand = post.scheduledFor ? new Date(post.scheduledFor) : null;
  if (!quand || isNaN(quand.getTime())) p.push("date_manquante");
  else if (quand.getTime() - maintenant.getTime() < margeMs) p.push("date_trop_proche");
  return p;
}

const MESSAGES: Record<ProblemeEnvoi, string> = {
  reseau_non_pris: "Ce réseau ne part pas par Metricool.",
  reseau_absent_marque: "Ce réseau n'est pas connecté à la marque Metricool du projet.",
  video_requise: "Ce format demande une vidéo.",
  media_requis: "Il faut au moins une image ou une vidéo.",
  texte_requis: "Le post est vide : ajoute un texte.",
  bluesky_300: "Bluesky limite le texte à 300 caractères.",
  titre_youtube: "YouTube demande un titre.",
  date_manquante: "Le post n'a pas de date.",
  date_trop_proche: "La date est trop proche : Metricool demande quelques minutes d'avance.",
};
export const messageProbleme = (p: ProblemeEnvoi) => MESSAGES[p];

function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable((v as any)[k])}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

/**
 * Empreinte de ce qui part : le rattrapage met à jour un post dont l'empreinte a changé. Sans
 * `draft` : changer le mode brouillon ne doit jamais, seul, rendre un brouillon publiable.
 */
export function empreinteEnvoi(charge: Record<string, unknown>): string {
  const { draft: _draft, ...reste } = charge;
  return createHash("sha1").update(stable(reste)).digest("hex").slice(0, 16);
}
