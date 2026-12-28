// Envoi à Metricool (spec 2026-12-21-metricool-envoi, § 2 et § 8) : le post Naya → le corps de
// POST /v2/scheduler/posts, ce que Metricool refuserait (dit avant l'envoi) et l'empreinte de
// ce qui est parti. Tous les réseaux et formats de shared/formats-reseaux.ts. PUR.
import { createHash } from "crypto";
import { optionsRetirees, type ComptesMarque, type EnvoiMetricool } from "@shared/envoi-metricool";
import { nomReseau, problemesFormat, regleFormat, texteMaxReseau } from "@shared/formats-reseaux";
import { problemesOptions, titreEffectif, type OptionsReseau, type ProblemeOptions } from "@shared/options-reseau";
import { COUVERTURE_IMAGE } from "@shared/couverture";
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
  optionsReseau?: OptionsReseau | null;
  envoiMetricool?: EnvoiMetricool | null;
}

/** Réseaux que Naya envoie par Metricool (noms de Metricool). */
export const RESEAUX_ENVOI = ["instagram", "facebook", "linkedin", "tiktok", "youtube", "bluesky", "threads", "twitter", "pinterest", "gmb"] as const;
const FUSEAU = "Europe/Paris";

export const reseauEnvoi = (platform: string | null | undefined) => {
  const r = (platform ?? "").trim().toLowerCase();
  return r === "x" ? "twitter" : r;
};

type Genre = "story" | "reel" | "video" | "post";
/** Le genre publié : story, Reel (ou Short), vidéo seule, ou post (image, carrousel, texte). */
function genreEnvoi(post: PostEnvoi, medias: MediaEnvoi[]): Genre {
  const f = post.postFormat ?? "";
  if (f === "story") return "story";
  if (f === "reel" || f === "trial_reel" || f === "short") return "reel";
  if (f === "feed_video" || (medias.length === 1 && medias[0].genre === "video")) return "video";
  return "post";
}

/** Type Instagram du post : POST, STORY, REEL ou TRIAL_REEL (une vidéo seule part en Reel). */
export function typeInstagram(post: PostEnvoi, medias: MediaEnvoi[]): "POST" | "STORY" | "REEL" | "TRIAL_REEL" {
  const g = genreEnvoi(post, medias);
  if (g === "story") return "STORY";
  if (post.postFormat === "trial_reel") return "TRIAL_REEL";
  if (g === "reel" || g === "video") return "REEL";
  return "POST";
}

const texte = (s: string | null | undefined) => (s ?? "").trim();
const DUREES_LINKEDIN: Record<number, string> = { 1: "ONE_DAY", 3: "THREE_DAYS", 7: "SEVEN_DAYS", 14: "FOURTEEN_DAYS" };

/** La couverture choisie, seulement là où Metricool l'accepte (sinon il refuse tout le post). */
function couverture(post: PostEnvoi, medias: MediaEnvoi[], reseau: string, typeIg: string | null, typeFb: string | null, retirees: string[]): Record<string, unknown> {
  if (medias.length !== 1 || medias[0].genre !== "video" || retirees.includes("couverture")) return {};
  const applicable = reseau === "instagram" ? typeIg === "REEL" || typeIg === "TRIAL_REEL"
    : reseau === "facebook" ? typeFb !== "STORY"
    : ["tiktok", "youtube", "linkedin"].includes(reseau);
  if (!applicable) return {};
  if (post.couvertureUrl && COUVERTURE_IMAGE.test(post.couvertureUrl)) return { videoThumbnailUrl: post.couvertureUrl };
  if (typeof post.couvertureOffsetMs === "number" && post.couvertureOffsetMs >= 0) return { videoCoverMilliseconds: Math.round(post.couvertureOffsetMs) };
  return {};
}

function donneesInstagram(post: PostEnvoi, medias: MediaEnvoi[], type: ReturnType<typeof typeInstagram>, retirees: string[]): Record<string, unknown> {
  const d: Record<string, unknown> = { type };
  const reel = type === "REEL" || type === "TRIAL_REEL";
  if (type === "REEL") d.showReelOnFeed = post.reelDansLeFil !== false;
  // Reel d'essai : montré d'abord aux non-abonnés, jamais partagé seul à ses abonnés ensuite.
  if (type === "TRIAL_REEL") d.shareTrialAutomatically = false;
  d.isAiGenerated = false;
  const collab = (post.collaborateurs ?? []).map((u) => u.trim().replace(/^@/, "")).filter(Boolean);
  // Instagram refuse les collaborateurs sur un Reel d'essai.
  if (collab.length && type !== "STORY" && type !== "TRIAL_REEL") d.collaborators = collab.map((username) => ({ username }));
  // Comptes identifiés : sur la première image (jamais sur une vidéo de carrousel), « 0 » pour un Reel.
  const noms = post.envoiMetricool?.identifications ?? [];
  if (noms.length && type !== "STORY") {
    const pos = reel ? 0 : medias.findIndex((m) => m.genre === "image");
    if (pos >= 0) d.carouselTags = { [String(pos)]: noms.map((username) => (reel ? { username } : { username, x: 0.5, y: 0.5 })) };
  }
  if (reel && texte(post.nomAudio)) d.audioName = texte(post.nomAudio);
  const m = post.envoiMetricool?.musique;
  if (reel && m && !retirees.includes("musique")) {
    // Pleins volumes : rien à dire à Metricool (c'est son réglage d'origine).
    const v = post.envoiMetricool?.volumes;
    const volumes = v && (v.musique !== 100 || v.video !== 100) ? { audioVolume: v.musique, videoVolume: v.video } : {};
    d.audioConfiguration = { audioId: m.audioId, audioType: "music", title: m.titre, displayArtist: m.artiste, ...volumes };
  }
  const partenariat = post.optionsReseau?.partenariat;
  if (partenariat && !retirees.includes("partenariat")) {
    d.isPaidPartnership = true;
    d.paidPartnershipBrands = partenariat.marques;
  }
  return d;
}

const TITRE_DOCUMENT_MAX = 58;
/**
 * Le titre d'un document LinkedIn (58 signes au plus) : coupé à la fin d'une phrase ou aux deux-points,
 * sinon entre deux mots. Un titre de carte trop long ne fait jamais refuser le post.
 */
function titreDocument(titre: string): string {
  const signes = Array.from(titre);
  if (signes.length <= TITRE_DOCUMENT_MAX) return titre || "Document";
  const debut = signes.slice(0, TITRE_DOCUMENT_MAX - 1).join("");
  const phrase = debut.match(/^(.{20,}?)\s?[:.!?—]\s/)?.[1];
  if (phrase) return phrase.trim();
  const finMot = /\s/.test(signes[TITRE_DOCUMENT_MAX - 1]) ? debut : debut.replace(/\s+\S*$/, "");
  return `${finMot.trim() || debut}…`;
}

/** Les champs vides ne partent pas (Metricool les lirait comme un choix). */
const sansVides = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== ""));

/**
 * Le corps de POST (ou PUT) /v2/scheduler/posts pour un post Naya sur un réseau. `compte` : le type
 * du compte de la marque (spec § 8) ; ce que le compte n'a pas ne part jamais.
 */
export function chargeMetricool(post: PostEnvoi, medias: MediaEnvoi[], o: { brouillon: boolean; compte?: ComptesMarque | null }): Record<string, any> {
  const reseau = reseauEnvoi(post.platform);
  const format = post.postFormat ?? "";
  const g = genreEnvoi(post, medias);
  const retirees = optionsRetirees(reseau, o.compte);
  const options = post.optionsReseau ?? null;
  const typeIg = reseau === "instagram" ? typeInstagram(post, medias) : null;
  const typeFb = reseau === "facebook" ? (g === "story" ? "STORY" : g === "reel" ? "REEL" : "POST") : null;
  const quand = post.scheduledFor ? new Date(post.scheduledFor) : new Date(NaN);
  const story = g === "story" && (reseau === "instagram" || reseau === "facebook");
  // La photo ou la vidéo d'une fiche Google n'a pas de texte à elle.
  const photoFiche = reseau === "gmb" && format !== "text";
  const c: Record<string, any> = {
    publicationDate: { dateTime: isNaN(quand.getTime()) ? "" : heureMurale(quand, FUSEAU), timezone: FUSEAU },
    // Une story publiée seule ne porte pas de texte (Metricool la refuserait).
    text: story || photoFiche ? "" : (post.body ?? ""),
    providers: [{ network: reseau }],
    media: medias.map((m) => m.url),
    autoPublish: true,
    draft: o.brouillon,
    shortener: false,
  };
  if (texte(post.premierCommentaire) && !story) c.firstCommentText = texte(post.premierCommentaire);
  const alt = texte(post.texteAlternatif);
  if (alt && medias.some((m) => m.genre === "image")) c.mediaAltText = medias.map((m) => (m.genre === "image" ? alt : ""));
  Object.assign(c, couverture(post, medias, reseau, typeIg, typeFb, retirees));
  const titre = titreEffectif(options, post.title);
  if (typeIg) c.instagramData = donneesInstagram(post, medias, typeIg, retirees);
  if (typeFb) c.facebookData = { type: typeFb, ...(typeFb === "POST" && g === "video" && texte(options?.titre) ? { title: texte(options?.titre) } : {}) };
  if (reseau === "linkedin") {
    const pdf = (format === "document" || post.linkedinDocument === true) && medias.filter((m) => m.genre === "image").length > 1;
    const sondage = format === "poll" ? options?.sondage : undefined;
    c.linkedinData = {
      type: format === "poll" ? "poll" : "post", previewIncluded: true, publishImagesAsPDF: pdf,
      ...(pdf ? { documentTitle: titreDocument(titre) } : {}),
      ...(sondage ? { poll: {
        question: sondage.question ?? "", options: sondage.choix.map((text) => ({ text })), settings: { duration: DUREES_LINKEDIN[sondage.jours] ?? "SEVEN_DAYS" },
      } } : {}),
    };
  }
  if (reseau === "tiktok") {
    c.tiktokData = {
      privacyOption: "PUBLIC_TO_EVERYONE", disableComment: false, disableDuet: false, disableStitch: false,
      autoAddMusic: false, commercialContentThirdParty: false, commercialContentOwnBrand: false,
      // Un carrousel de photos : la première en couverture.
      ...(medias.length && medias.every((m) => m.genre === "image") ? { photoCoverIndex: 0 } : {}),
    };
  }
  if (reseau === "youtube") {
    c.youtubeData = { title: titre, type: g === "reel" ? "short" : "video", privacy: options?.visibilite ?? "public", madeForKids: options?.pourEnfants === true };
  }
  if (reseau === "bluesky") c.blueskyData = {};
  if (reseau === "threads") c.threadsData = {};
  if (reseau === "twitter") {
    const s = format === "poll" ? options?.sondage : undefined;
    c.twitterData = s ? { poll: { options: s.choix.map((text) => ({ text })), settings: { durationMinutes: s.jours * 24 * 60 } } } : {};
  }
  if (reseau === "pinterest") c.pinterestData = sansVides({ boardId: options?.tableau, pinTitle: titre, pinLink: options?.lien });
  if (reseau === "gmb") c.gmbData = { type: photoFiche ? "photo" : "publication" };
  return c;
}

export type ProblemeEnvoi =
  | "reseau_non_pris" | "reseau_absent_marque" | "format_reseau" | "video_requise" | "media_requis" | "pas_assez_de_medias"
  | "trop_de_medias" | "images_seulement" | "sans_media" | "texte_requis" | "texte_trop_long"
  | ProblemeOptions | "date_manquante" | "date_trop_proche";

/** Ce que Metricool refuserait, dit à la validation plutôt qu'après l'envoi. */
export function problemesEnvoi(post: PostEnvoi, medias: MediaEnvoi[], maintenant: Date, margeMs: number): ProblemeEnvoi[] {
  const reseau = reseauEnvoi(post.platform);
  if (!(RESEAUX_ENVOI as readonly string[]).includes(reseau)) return ["reseau_non_pris"];
  const format = post.postFormat ?? "";
  const p: ProblemeEnvoi[] = problemesFormat({ reseau, format, medias: medias.map((m) => m.genre), texte: post.body })
    // Aucun média là où il en faut : la phrase habituelle.
    .map((x) => (x === "pas_assez_de_medias" && medias.length === 0 ? "media_requis" : x));
  if (p.includes("format_reseau")) return p;
  // Le texte est facultatif sur Instagram, une story Facebook et une photo de fiche Google.
  const g = genreEnvoi(post, medias);
  const sansTexte = reseau === "instagram" || (reseau === "facebook" && g === "story") || (reseau === "gmb" && format !== "text");
  if (!sansTexte && !texte(post.body) && !p.some((x) => x !== "texte_trop_long")) p.push("texte_requis");
  p.push(...problemesOptions({ reseau, format, options: post.optionsReseau, titreCarte: post.title }));
  const quand = post.scheduledFor ? new Date(post.scheduledFor) : null;
  if (!quand || isNaN(quand.getTime())) p.push("date_manquante");
  else if (quand.getTime() - maintenant.getTime() < margeMs) p.push("date_trop_proche");
  return p;
}

const MESSAGES: Record<ProblemeEnvoi, string> = {
  reseau_non_pris: "Ce réseau ne part pas par Metricool.",
  reseau_absent_marque: "Ce réseau n'est pas connecté à la marque Metricool du projet.",
  format_reseau: "Ce format n'existe pas sur ce réseau : choisis-en un autre sur la carte.",
  video_requise: "Ce format demande une vidéo.",
  media_requis: "Il faut au moins une image ou une vidéo.",
  pas_assez_de_medias: "Ce format demande plus de médias.",
  trop_de_medias: "Trop de médias pour ce format.",
  images_seulement: "Ce format ne prend que des images : retire la vidéo, ou choisis un autre format.",
  sans_media: "Ce format ne prend pas de média : retire-les, ou choisis un autre format.",
  texte_requis: "Le post est vide : ajoute un texte.",
  texte_trop_long: "Le texte est trop long pour ce réseau.",
  titre_requis: "YouTube demande un titre.",
  titre_trop_long: "Le titre dépasse 100 signes.",
  tableau_requis: "Une épingle demande un tableau Pinterest.",
  question_requise: "Le sondage n'a pas de question.",
  choix_requis: "Le sondage demande au moins deux choix.",
  choix_trop_longs: "Sur X, un choix de sondage fait 25 signes au plus.",
  duree_sondage: "Sur X, un sondage dure 7 jours au plus.",
  date_manquante: "Le post n'a pas de date.",
  date_trop_proche: "La date est trop proche : Metricool demande quelques minutes d'avance.",
};

/** La phrase d'un problème ; avec le réseau (et le format), elle dit la limite. */
export function messageProbleme(p: ProblemeEnvoi, reseau?: string | null, format?: string | null): string {
  if (reseau && p === "texte_trop_long") return `${nomReseau(reseau)} limite le texte à ${texteMaxReseau(reseau)} signes.`;
  if (reseau && p === "format_reseau") return `Ce format n'existe pas sur ${nomReseau(reseau)} : choisis-en un autre sur la carte.`;
  const regle = reseau ? regleFormat(reseau, format) : null;
  if (regle && p === "trop_de_medias") return `${regle.max} médias au plus pour ce format sur ${nomReseau(reseau)}.`;
  if (regle && p === "pas_assez_de_medias") return `${regle.min} médias au moins pour ce format sur ${nomReseau(reseau)}.`;
  return MESSAGES[p];
}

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
