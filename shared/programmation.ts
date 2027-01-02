// Programmer un post : Naya le publie seule à l'heure prévue (worker social-publisher).
// Ici, les règles pures : quel format part, et ce qui empêche de programmer. Rien ne
// part sans que l'utilisatrice l'ait demandé (autoPost passe à true par son clic).

import { estStory, finDuJourParis } from "./stories-du-jour";

export const PLATEFORMES_PUBLIABLES = ["instagram", "linkedin", "facebook"] as const;
/** Formats que le publicateur (worker OAuth) ne sait pas publier. */
const FORMATS_MANUELS = ["trial_reel", "poll"];
/** Instagram refuse un carrousel de plus de 10 éléments. */
export const MAX_CARROUSEL = 10;
/** LinkedIn, en document PDF ou en plusieurs images (même limite que shared/formats-reseaux). */
const MAX_LINKEDIN = 20;
/** Marge minimale avant l'heure de publication, pour que le worker (chaque minute) la voie. */
export const MARGE_MINUTES = 2;

/** Naya sait-elle publier seule ce format sur ce réseau (avec un compte relié) ? Sinon : Metricool, ou à la main. */
export const formatPublieParNaya = (platform: string | null | undefined, postFormat: string | null | undefined): boolean =>
  (PLATEFORMES_PUBLIABLES as readonly string[]).includes(plateformeDe(platform)) && ![...FORMATS_MANUELS, "article"].includes(postFormat ?? "");

export type GenreMedia = "image" | "video";

/** Plateforme normalisée (« Instagram » → « instagram »). */
export function plateformeDe(platform: string | null | undefined): string {
  return (platform ?? "").trim().toLowerCase();
}

/**
 * Format réellement publié. Un format explicite (story, reel, short) est respecté ; sinon
 * il se déduit des visuels : plusieurs → carrousel, une vidéo → vidéo, sinon image, aucun → texte.
 */
export function formatDePublication(postFormat: string | null | undefined, medias: GenreMedia[]): string {
  if (postFormat && ["story", "reel", "trial_reel", "short", "poll"].includes(postFormat)) return postFormat;
  if (medias.length === 0) return "text";
  if (medias.length > 1) return "carousel";
  return medias[0] === "video" ? "feed_video" : "feed_image";
}

export type ProblemeProgrammation =
  | "deja_publie"
  /** Son texte est encore la consigne de Naya : jamais publiée (posé par la route, qui connaît l'état du post). */
  | "a_rediger"
  | "texte_vide"
  | "date_manquante"
  | "date_passee"
  | "plateforme_non_supportee"
  /** Un format que le publicateur ne sait pas publier (Reel d'essai, sondage) : à la main. */
  | "format_non_supporte"
  | "compte_absent"
  | "compte_expire"
  | "visuel_requis"
  | "trop_de_visuels";

export interface CompteSocial {
  id: number;
  platform: string;
  accountName?: string | null;
  isActive?: boolean | null;
  expiresAt?: string | Date | null;
}

/**
 * Le compte qui publiera ce post : celui lié au post, sinon le compte actif de la plateforme.
 * Un compte lié absent de `comptes` (supprimé, ou hors du périmètre du projet) n'est JAMAIS
 * remplacé par un autre : null.
 */
export function compteDuPost<C extends CompteSocial>(
  post: { platform: string; socialAccountId?: number | null },
  comptes: C[],
): C | null {
  if (post.socialAccountId != null) return comptes.find((c) => c.id === post.socialAccountId) ?? null;
  const p = plateformeDe(post.platform);
  return comptes.find((c) => plateformeDe(c.platform) === p && c.isActive !== false) ?? null;
}

export function problemesProgrammation(args: {
  post: { body?: string | null; platform: string; postFormat?: string | null; scheduledFor?: string | Date | null; postStatus?: string | null; publishedAt?: string | Date | null };
  medias: GenreMedia[];
  compte: CompteSocial | null;
  maintenant: Date;
}): ProblemeProgrammation[] {
  const { post, medias, compte, maintenant } = args;
  if (post.publishedAt || post.postStatus === "posted") return ["deja_publie"];
  const problemes: ProblemeProgrammation[] = [];
  if (!estStory(post.postFormat) && !(post.body ?? "").trim()) problemes.push("texte_vide");
  if (!post.scheduledFor) problemes.push("date_manquante");
  // Une story garde sa journée : Naya la publie dès la validation, jusqu'à minuit (Paris).
  else if (!(estStory(post.postFormat) && maintenant.getTime() < finDuJourParis(post.scheduledFor).getTime())
    && new Date(post.scheduledFor).getTime() < maintenant.getTime() + MARGE_MINUTES * 60_000) problemes.push("date_passee");
  const plateforme = plateformeDe(post.platform);
  if (!(PLATEFORMES_PUBLIABLES as readonly string[]).includes(plateforme)) {
    problemes.push("plateforme_non_supportee");
    return problemes;
  }
  // Ces formats ne partent que par Metricool : sinon, publiés de travers (un Reel normal, un post texte).
  if (FORMATS_MANUELS.includes(post.postFormat ?? "")) {
    problemes.push("format_non_supporte");
    return problemes;
  }
  if (!compte) problemes.push("compte_absent");
  else if (compte.expiresAt && new Date(compte.expiresAt).getTime() <= maintenant.getTime()) problemes.push("compte_expire");
  if (plateforme !== "linkedin" && medias.length === 0) problemes.push("visuel_requis");
  if (medias.length > (plateforme === "linkedin" ? MAX_LINKEDIN : MAX_CARROUSEL)) problemes.push("trop_de_visuels");
  return problemes;
}

/** L'étiquette d'un post sur sa carte du calendrier (null : aucune). Publié à la main après un échec : plus d'échec. */
export function pastillePublication(p: { postStatus?: string | null; publishedAt?: unknown; autoPost?: boolean | null }): "publie" | "echec" | "enCours" | "programme" | null {
  if (p.postStatus === "posted") return "publie";
  if (p.publishedAt != null) return null;
  if (p.postStatus === "failed") return "echec";
  if (["posting", "uploading", "processing"].includes(p.postStatus ?? "")) return "enCours";
  return p.autoPost === true && p.postStatus === "pending" ? "programme" : null;
}
