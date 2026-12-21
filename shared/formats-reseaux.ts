// Réseaux et formats que Naya publie (spec 2026-12-21-metricool-envoi, § 8). Une seule table,
// lue par l'atelier, la validation, l'envoi à Metricool, les ajouts et les gestes de Claude.
// PUR, partagé client ↔ serveur. (shared/social-capabilities.ts reste celui de l'ancien compositeur.)
import type { GenreMedia } from "./programmation";

export const RESEAUX = [
  "instagram", "facebook", "linkedin", "tiktok", "youtube", "bluesky", "threads", "twitter", "pinterest", "gmb", "substack",
] as const;
export type Reseau = (typeof RESEAUX)[number];

/** Les valeurs de `content.post_format`. */
export const FORMATS_POST = [
  "feed_image", "text", "carousel", "feed_video", "reel", "trial_reel", "short", "story", "document", "poll", "article",
] as const;
export type FormatPost = (typeof FORMATS_POST)[number];

/**
 * Médias d'un format : aucun ; seulement des images ; seulement des vidéos ; une image ou une
 * vidéo ; images et vidéos mêlées. Avec le nombre permis.
 */
export interface RegleFormat { medias: "aucun" | "images" | "videos" | "image_ou_video" | "melange"; min: number; max: number }

interface RegleReseau {
  nom: string;
  texteMax: number | null;
  formats: Array<[FormatPost, RegleFormat]>;
  /** Formats d'anciennes cartes, acceptés mais jamais proposés (un « post vidéo » Instagram est un Reel). */
  anciens?: Array<[FormatPost, RegleFormat]>;
}

const aucun: RegleFormat = { medias: "aucun", min: 0, max: 0 };
const image: RegleFormat = { medias: "images", min: 1, max: 1 };
const video: RegleFormat = { medias: "videos", min: 1, max: 1 };
const images = (min: number, max: number): RegleFormat => ({ medias: "images", min, max });

const TABLE: Record<Reseau, RegleReseau> = {
  instagram: { nom: "Instagram", texteMax: 2200, formats: [
    ["feed_image", image], ["carousel", { medias: "melange", min: 2, max: 10 }], ["story", { medias: "image_ou_video", min: 1, max: 1 }],
    ["reel", video], ["trial_reel", video],
  ], anciens: [["feed_video", video]] },
  facebook: { nom: "Facebook", texteMax: 63206, formats: [
    ["text", aucun], ["feed_image", image], ["carousel", images(2, 10)], ["feed_video", video], ["reel", video],
    ["story", { medias: "image_ou_video", min: 1, max: 1 }],
  ] },
  linkedin: { nom: "LinkedIn", texteMax: 3000, formats: [
    ["text", aucun], ["feed_image", image], ["carousel", images(2, 20)], ["document", images(2, 20)], ["feed_video", video], ["poll", aucun],
  ] },
  tiktok: { nom: "TikTok", texteMax: 2200, formats: [["short", video], ["carousel", images(2, 35)]], anciens: [["reel", video], ["feed_video", video]] },
  youtube: { nom: "YouTube", texteMax: 5000, formats: [["short", video], ["feed_video", video]], anciens: [["reel", video]] },
  bluesky: { nom: "Bluesky", texteMax: 300, formats: [["text", aucun], ["feed_image", image], ["carousel", images(2, 4)]] },
  threads: { nom: "Threads", texteMax: 500, formats: [
    ["text", aucun], ["feed_image", image], ["feed_video", video], ["carousel", { medias: "melange", min: 2, max: 20 }],
  ] },
  // X : la limite dépend de l'abonnement de la marque ; Metricool le dit s'il refuse.
  twitter: { nom: "X", texteMax: null, formats: [
    ["text", aucun], ["feed_image", image], ["carousel", images(2, 4)], ["feed_video", video], ["poll", aucun],
  ] },
  pinterest: { nom: "Pinterest", texteMax: 500, formats: [["feed_image", image], ["feed_video", video]] },
  // Une actualité peut porter une image ; une photo ou une vidéo de la fiche n'a pas de texte.
  gmb: { nom: "Google Business Profile", texteMax: 1500, formats: [["text", images(0, 1)], ["feed_image", image], ["feed_video", video]] },
  substack: { nom: "Substack", texteMax: null, formats: [["article", aucun]] },
};

const AUTRES_NOMS: Record<string, Reseau> = { x: "twitter", google: "gmb", google_business: "gmb", google_business_profile: "gmb" };

/** « Instagram » → « instagram », « X » → « twitter » ; null pour un réseau que Naya ne publie pas. */
export function reseauDe(v: string | null | undefined): Reseau | null {
  const r = (v ?? "").trim().toLowerCase();
  if ((RESEAUX as readonly string[]).includes(r)) return r as Reseau;
  return AUTRES_NOMS[r] ?? null;
}

export const nomReseau = (v: string | null | undefined): string => {
  const r = reseauDe(v);
  return r ? TABLE[r].nom : (v ?? "");
};

export const formatsDu = (v: string | null | undefined): FormatPost[] => {
  const r = reseauDe(v);
  return r ? TABLE[r].formats.map(([f]) => f) : [];
};

export function regleFormat(v: string | null | undefined, format: string | null | undefined): RegleFormat | null {
  const r = reseauDe(v);
  if (!r) return null;
  return [...TABLE[r].formats, ...(TABLE[r].anciens ?? [])].find(([f]) => f === format)?.[1] ?? null;
}

export const formatPermis = (v: string | null | undefined, format: string | null | undefined) => regleFormat(v, format) !== null;

/** Le texte le plus long que le réseau publie (en signes) ; null : pas de limite imposée par Naya. */
export const texteMaxReseau = (v: string | null | undefined): number | null => {
  const r = reseauDe(v);
  return r ? TABLE[r].texteMax : null;
};

/** Le format que Naya choisit d'après les médias : une vidéo, plusieurs images, une image, rien. */
export function formatParDefaut(v: string | null | undefined, medias: GenreMedia[]): FormatPost {
  const possibles = formatsDu(v);
  const video = medias.includes("video");
  const voeux: FormatPost[] = video
    ? ["reel", "short", "feed_video", "story"]
    : medias.length > 1 ? ["carousel", "document", "feed_image"]
    : medias.length === 1 ? ["feed_image", "carousel", "story"]
    : ["text", "article", "poll", "short", "feed_image"];
  // Google Business : une actualité d'abord (la photo de la fiche n'a pas de texte).
  if (reseauDe(v) === "gmb" && !video) return "text";
  return voeux.find((f) => possibles.includes(f)) ?? possibles[0] ?? "feed_image";
}

export type ProblemeFormat = "format_reseau" | "trop_de_medias" | "pas_assez_de_medias" | "images_seulement" | "video_requise" | "sans_media" | "texte_trop_long";

/** Ce que le format du réseau refuse : format absent, médias, longueur du texte (en signes). */
export function problemesFormat(a: { reseau: string | null | undefined; format: string | null | undefined; medias: GenreMedia[]; texte: string | null | undefined }): ProblemeFormat[] {
  const regle = regleFormat(a.reseau, a.format);
  if (!regle) return ["format_reseau"];
  const p: ProblemeFormat[] = [];
  const n = a.medias.length;
  const videos = a.medias.filter((m) => m === "video").length;
  if (regle.medias === "aucun" && n > 0) p.push("sans_media");
  else if (regle.medias === "videos" && videos === 0) p.push("video_requise");
  else if (regle.medias === "images" && videos > 0) p.push("images_seulement");
  else if (n > regle.max) p.push("trop_de_medias");
  else if (n < regle.min) p.push("pas_assez_de_medias");
  const max = texteMaxReseau(a.reseau);
  if (max !== null && Array.from(a.texte ?? "").length > max) p.push("texte_trop_long");
  return p;
}
