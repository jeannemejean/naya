// Un même post sur plusieurs réseaux (demande de Jeanne, 29 déc. 2026) : chaque réseau garde sa
// ligne (son texte, sa date, son état), Naya les reconnaît et remplit l'une avec l'autre. PUR,
// partagé client ↔ serveur. Rien n'est validé, programmé ni supprimé ici.
import { etatPost } from "./atelier";
import { etatCarteMetricool } from "./envoi-metricool";
import { formatParDefaut, formatPermis, problemesFormat, regleFormat, reseauDe, type FormatPost, type ProblemeFormat, type Reseau } from "./formats-reseaux";
import { formatMontre } from "./options-reseau";
import { estExterne } from "./posts-externes";
import type { GenreMedia } from "./programmation";

type LignePost = Record<string, any>;

const JOUR_MS = 24 * 3600_000;
/** Deux versions sortent à quelques jours près ; au-delà, c'est un rendez-vous du même nom. */
const ECART_MAX_MS = 3 * JOUR_MS;
const EN_COURS = ["posting", "processing", "uploading"];

const titreCompare = (t: unknown) => String(t ?? "").toLowerCase().replace(/[’‘ʼ]/g, "'").replace(/\s+/g, " ").trim();
const instant = (v: unknown): number | null => {
  const t = v == null ? NaN : new Date(v as any).getTime();
  return Number.isNaN(t) ? null : t;
};
const estStory = (p: LignePost) => p.postFormat === "story" || p.contentType === "story";
const nbMedias = (p: LignePost) => (Array.isArray(p.mediaIds) && p.mediaIds.length ? p.mediaIds.length : p.mediaUrl ? 1 : 0);
const relies = (a: LignePost, b: LignePost) => !!a.crossPostGroupId && a.crossPostGroupId === b.crossPostGroupId;

/**
 * Ces deux posts (de la même utilisatrice) sont-ils le même, sur deux réseaux ? Reliés par Naya,
 * ou même projet, même titre et presque même date.
 */
export function memePost(a: LignePost, b: LignePost): boolean {
  if (a.id === b.id || a.supprimeLe || b.supprimeLe || estExterne(a) || estExterne(b)) return false;
  const ra = reseauDe(a.platform), rb = reseauDe(b.platform);
  if (!ra || !rb || ra === rb) return false;
  if (relies(a, b)) return true;
  if (a.crossPostGroupId && b.crossPostGroupId) return false;
  if ((a.projectId ?? null) !== (b.projectId ?? null) || estStory(a) !== estStory(b)) return false;
  const titre = titreCompare(a.title);
  if (!titre || titre !== titreCompare(b.title)) return false;
  const da = instant(a.scheduledFor), db = instant(b.scheduledFor);
  return da === null || db === null ? da === db : Math.abs(da - db) <= ECART_MAX_MS;
}

/** Les autres versions du post, une par réseau : celle reliée par Naya, sinon la plus proche en date. */
export function versionsDe<P extends LignePost>(post: LignePost, candidats: P[]): P[] {
  const date = instant(post.scheduledFor) ?? 0;
  const rang = (p: LignePost) => (relies(post, p) ? -1 : Math.abs((instant(p.scheduledFor) ?? 0) - date));
  const parReseau = new Map<Reseau, P>();
  for (const p of candidats.filter((c) => memePost(post, c)).sort((x, y) => rang(x) - rang(y) || x.id - y.id)) {
    const r = reseauDe(p.platform)!;
    if (!parReseau.has(r)) parReseau.set(r, p);
  }
  return Array.from(parReseau.values()).sort((x, y) => (instant(x.scheduledFor) ?? Infinity) - (instant(y.scheduledFor) ?? Infinity) || x.id - y.id);
}

/** Rien d'écrit dans cette version : ni texte, ni (pour une story) visuel. La consigne du plan n'est pas un texte. */
export function versionVide(p: LignePost): boolean {
  const etat = etatPost(p as any);
  if (etat === "publie" || etat === "valide") return false;
  if (estStory(p)) return nbMedias(p) === 0;
  return etat === "a_rediger" || !(p.body ?? "").trim();
}

/** « remplacer » : un texte est déjà écrit, il faut son accord. Une version validée ou partie ne bouge pas. */
export function peutReprendre(source: LignePost, cible: LignePost): "oui" | "remplacer" | "non" {
  const etat = etatPost(cible as any);
  if (versionVide(source) || etat === "publie" || etat === "valide" || EN_COURS.includes(cible.postStatus)) return "non";
  return versionVide(cible) ? "oui" : "remplacer";
}

// ─── Le texte ────────────────────────────────────────────────────────────────

type Support = "document" | "carrousel" | "reel" | "tiktok" | "short" | "post";
// Que des noms masculins en français : « ce document est… » reste juste une fois changé.
const SUPPORTS: Record<Support, { fr: string; en: string; motif: string }> = {
  document: { fr: "document", en: "document", motif: "document|pdf" },
  carrousel: { fr: "carrousel", en: "carousel", motif: "carr?ousel" },
  reel: { fr: "Reel", en: "Reel", motif: "reel" },
  tiktok: { fr: "TikTok", en: "TikTok", motif: "tiktok" },
  short: { fr: "Short", en: "Short", motif: "short" },
  post: { fr: "post", en: "post", motif: "post" },
};

function supportDe(reseau: string | null | undefined, format: string | null | undefined): Support {
  const r = reseauDe(reseau);
  if (format === "document") return "document";
  if (format === "carousel") return "carrousel";
  if (r === "tiktok") return "tiktok";
  if (r === "youtube") return format === "short" ? "short" : "post";
  return format === "reel" || format === "trial_reel" ? "reel" : "post";
}

export interface Changement { avant: string; apres: string }

/**
 * Le texte, avec le nom du support du nouveau réseau : « dans le document » devient « dans le
 * carrousel ». Seules ces tournures changent ; un « document » cité pour lui-même reste tel quel.
 */
export function adapterTexte(
  texte: string, depuis: { reseau: string | null | undefined; format: string | null | undefined }, vers: { reseau: string | null | undefined; format: string | null | undefined },
): { texte: string; changements: Changement[] } {
  const a = supportDe(depuis.reseau, depuis.format), b = supportDe(vers.reseau, vers.format);
  if (a === b || a === "post") return { texte, changements: [] };
  const vus = new Map<string, string>();
  const changer = (t: string, tournures: string, langue: "fr" | "en") =>
    t.replace(new RegExp(`(?<![\\p{L}\\p{N}])(${tournures}) (?:${SUPPORTS[a].motif})(?![\\p{L}\\p{N}])`, "giu"), (avant, debut) => {
      const apres = `${debut} ${SUPPORTS[b][langue]}`;
      vus.set(avant, apres);
      return apres;
    });
  const adapte = changer(changer(texte, "dans le|dans ce|ce", "fr"), "in the|in this|this", "en");
  return { texte: adapte, changements: Array.from(vus, ([avant, apres]) => ({ avant, apres })) };
}

// ─── Le format et ce que la version reçoit ───────────────────────────────────

const VIDEOS = ["feed_video", "reel", "trial_reel", "short"];

/**
 * Le format de la version : le sien s'il convient aux visuels, sinon l'équivalent du réseau.
 * null : ce réseau n'a pas d'équivalent (une story LinkedIn).
 */
export function formatPourVersion(source: LignePost, reseau: string, medias: GenreMedia[], actuel: string | null | undefined): FormatPost | null {
  const depuis = formatMontre(source.platform, source.postFormat, source.linkedinDocument) ?? "feed_image";
  if (depuis === "story") return formatPermis(reseau, "story") ? "story" : null;
  if (actuel && actuel !== "story") {
    const p = problemesFormat({ reseau, format: actuel, medias, texte: "" });
    if (p.length === 0 || (p.every((x) => x === "trop_de_medias") && (regleFormat(reseau, actuel)?.max ?? 0) > 1)) return actuel as FormatPost;
  }
  if (depuis === "carousel" || depuis === "document" || medias.length > 1) {
    // Sur LinkedIn, le carrousel qui se feuillette est un document PDF (choix de Jeanne, 28 déc. 2026).
    return reseauDe(reseau) === "linkedin" ? "document" : formatParDefaut(reseau, ["image", "image"]);
  }
  if (medias.includes("video") || VIDEOS.includes(depuis)) return formatParDefaut(reseau, ["video"]);
  if (depuis === "poll" && formatPermis(reseau, "poll")) return "poll";
  return formatParDefaut(reseau, medias);
}

export interface Reprise {
  patch: Record<string, unknown>;
  changements: Changement[];
  /** Nombre de visuels repris (0 : la version a gardé les siens, ou il n'y en a pas). */
  visuels: number;
  /** Le premier commentaire a été repris aussi. */
  commentaire: boolean;
  /** Ce que le réseau refuserait encore : trop de visuels, texte trop long… Rien n'est coupé en silence. */
  aRevoir: ProblemeFormat[];
}

const AVEC_COMMENTAIRE = ["instagram", "linkedin", "facebook"];

/** Ce que `cible` reçoit de `source` ; jamais sa date, son titre ni son état. null : pas de format équivalent. */
export function champsReprise(a: { source: LignePost; medias: GenreMedia[]; cible: LignePost; mediasCible: GenreMedia[]; remplacer?: boolean }): Reprise | null {
  const { source, cible } = a;
  const reseau = reseauDe(cible.platform);
  if (!reseau) return null;
  const garder = a.mediasCible.length > 0 && (!a.remplacer || a.medias.length === 0);
  const medias = garder ? a.mediasCible : a.medias;
  const format = formatPourVersion(source, reseau, medias, formatMontre(cible.platform, cible.postFormat, cible.linkedinDocument));
  if (!format) return null;
  const { texte, changements } = adapterTexte(
    source.body ?? "", { reseau: source.platform, format: formatMontre(source.platform, source.postFormat, source.linkedinDocument) }, { reseau, format });
  const commentaire = !!source.premierCommentaire?.trim() && !cible.premierCommentaire?.trim() && AVEC_COMMENTAIRE.includes(reseau);
  const patch: Record<string, unknown> = {
    ...(texte.trim() ? { body: texte, langue: source.langue ?? null } : {}),
    postFormat: format,
    linkedinDocument: reseau === "linkedin" && (format === "document" || format === "carousel") ? format === "document" : null,
    ...(commentaire ? { premierCommentaire: source.premierCommentaire } : {}),
    ...(garder || a.medias.length === 0 ? {} : {
      mediaIds: Array.isArray(source.mediaIds) ? [...source.mediaIds] : [],
      mediaUrl: source.mediaUrl ?? null, mediaFileName: source.mediaFileName ?? null, videoMeta: source.videoMeta ?? null,
      couvertureUrl: source.couvertureUrl ?? null, couvertureOffsetMs: source.couvertureOffsetMs ?? null,
    }),
  };
  return {
    patch, changements, commentaire, visuels: garder ? 0 : a.medias.length,
    aRevoir: problemesFormat({ reseau, format, medias, texte }),
  };
}

// ─── Ce que la ligne d'une version dit ───────────────────────────────────────

export type EtatVersion =
  | "vide" | "a_relire" | "publie" | "programme" | "brouillon_metricool" | "attente_client" | "envoi" | "echec" | "a_publier" | "valide";

/** `parMetricool` : le projet du post publie par Metricool. */
export function etatVersion(p: LignePost, parMetricool: boolean): EtatVersion {
  const etat = etatPost(p as any);
  if (etat === "publie") return "publie";
  if (etat !== "valide") return versionVide(p) ? "vide" : "a_relire";
  if (p.postStatus === "failed") return "echec";
  if (EN_COURS.includes(p.postStatus)) return "envoi";
  switch (etatCarteMetricool(p, parMetricool)?.etat) {
    case "programme": return "programme";
    case "brouillon": return "brouillon_metricool";
    case "attente_client": return "attente_client";
    case "a_la_main": return "a_publier";
    case "a_envoyer": return "valide";
  }
  return p.autoPost === true ? "programme" : "a_publier";
}

/** Une version telle que l'écran la reçoit. */
export interface VersionVue {
  id: number; reseau: Reseau; nom: string; titre: string; format: string | null; date: string | null; etat: EtatVersion;
  /** Peut-on la remplir avec le post ouvert, et remplir le post ouvert avec elle ? */
  recevoir: "oui" | "remplacer" | "non"; donner: "oui" | "remplacer" | "non";
}
export interface VersionsVue {
  /** Le post ouvert, dit comme les autres. */
  post: Omit<VersionVue, "recevoir" | "donner">;
  versions: VersionVue[];
  /** Les réseaux où le post peut encore sortir. */
  possibles: Array<{ reseau: Reseau; nom: string }>;
}
