// Les options de chaque réseau qu'un post choisit sur sa carte (spec 2026-12-21-metricool-envoi,
// § 8) : colonne `content.options_reseau`. C'est le contenu du post : une copie les garde. PUR.
import { formatParDefaut, formatPermis, reseauDe, type FormatPost } from "./formats-reseaux";

export interface SondageReseau {
  /** LinkedIn seulement (sur X, la question est le texte du post). */
  question?: string;
  choix: string[];
  /** Durée en jours : 1, 3, 7 ou 14 (14 : LinkedIn seulement). */
  jours: number;
}

export interface OptionsReseau {
  /** YouTube, document LinkedIn, Pinterest, vidéo Facebook ; absent : le titre de la carte. */
  titre?: string;
  sondage?: SondageReseau;
  /** Pinterest : le nom du tableau (Metricool le résout) et le lien de l'épingle. */
  tableau?: string;
  lien?: string;
  /** YouTube : vidéo pour enfants (non par défaut) et visibilité (public par défaut). */
  pourEnfants?: boolean;
  visibilite?: "public" | "unlisted" | "private";
  /** Instagram relié à une page Facebook : la mention « Partenariat rémunéré », avec 0 à 2 marques. */
  partenariat?: { marques: string[] };
}

export const DUREES_SONDAGE = [1, 3, 7, 14] as const;
const VISIBILITES = ["public", "unlisted", "private"] as const;
const NOM_INSTAGRAM = /^[A-Za-z0-9._]{1,30}$/;

const chaine = (v: unknown, max: number): string | null | undefined => {
  if (v === undefined || v === null) return undefined;
  if (typeof v !== "string" || v.trim().length > max) return null;
  return v.trim() || undefined;
};

/**
 * Les options envoyées par la carte, nettoyées : null efface tout, undefined si l'une n'est pas
 * valable (rien n'est enregistré). Les règles propres à chaque réseau sont dans problemesOptions.
 */
export function lireOptionsReseau(v: unknown): OptionsReseau | null | undefined {
  if (v === null) return null;
  if (typeof v !== "object" || Array.isArray(v)) return undefined;
  const e = v as Record<string, unknown>;
  const o: OptionsReseau = {};
  for (const [cle, max] of [["titre", 200], ["tableau", 200]] as const) {
    const s = chaine(e[cle], max);
    if (s === null) return undefined;
    if (s) o[cle] = s;
  }
  const lien = chaine(e.lien, 2048);
  if (lien === null || (lien && !/^https?:\/\/[^\s]+$/i.test(lien))) return undefined;
  if (lien) o.lien = lien;
  if (e.pourEnfants !== undefined) {
    if (typeof e.pourEnfants !== "boolean") return undefined;
    o.pourEnfants = e.pourEnfants;
  }
  if (e.visibilite !== undefined) {
    if (!(VISIBILITES as readonly unknown[]).includes(e.visibilite)) return undefined;
    o.visibilite = e.visibilite as OptionsReseau["visibilite"];
  }
  if (e.sondage !== undefined && e.sondage !== null) {
    const s = e.sondage as Record<string, unknown>;
    if (typeof s !== "object" || !Array.isArray(s.choix) || s.choix.length > 4) return undefined;
    if (!(DUREES_SONDAGE as readonly unknown[]).includes(s.jours)) return undefined;
    const question = chaine(s.question, 140);
    if (question === null) return undefined;
    const choix: string[] = [];
    for (const c of s.choix) {
      if (typeof c !== "string" || c.trim().length > 30) return undefined;
      if (c.trim()) choix.push(c.trim());
    }
    o.sondage = { ...(question ? { question } : {}), choix, jours: s.jours as number };
  }
  if (e.partenariat !== undefined && e.partenariat !== null) {
    const m = (e.partenariat as Record<string, unknown>)?.marques;
    if (!Array.isArray(m) || m.length > 2) return undefined;
    const marques = m.map((x) => (typeof x === "string" ? x.trim().replace(/^@/, "") : "")).filter(Boolean);
    if (marques.length !== m.filter((x) => typeof x === "string" && x.trim()).length || !marques.every((x) => NOM_INSTAGRAM.test(x))) return undefined;
    o.partenariat = { marques };
  }
  return Object.keys(o).length ? o : null;
}

/** Le titre qui part : celui choisi, sinon celui de la carte. */
export const titreEffectif = (o: OptionsReseau | null | undefined, titreCarte: string | null | undefined) =>
  (o?.titre ?? "").trim() || (titreCarte ?? "").trim();

export type ProblemeOptions =
  | "titre_requis" | "titre_trop_long" | "tableau_requis" | "question_requise" | "choix_requis" | "choix_trop_longs" | "duree_sondage";

/** Ce que le réseau refuserait dans les options du post. */
export function problemesOptions(a: { reseau: string | null | undefined; format: string | null | undefined; options: OptionsReseau | null | undefined; titreCarte: string | null | undefined }): ProblemeOptions[] {
  const r = reseauDe(a.reseau);
  const p: ProblemeOptions[] = [];
  const titre = titreEffectif(a.options, a.titreCarte);
  if (r === "youtube") {
    if (!titre) p.push("titre_requis");
    else if (Array.from(titre).length > 100) p.push("titre_trop_long");
  }
  if (r === "pinterest") {
    if (!a.options?.tableau) p.push("tableau_requis");
    if (Array.from(titre).length > 100) p.push("titre_trop_long");
  }
  if (a.format === "poll" && (r === "linkedin" || r === "twitter")) {
    const s = a.options?.sondage;
    if (r === "linkedin" && !s?.question) p.push("question_requise");
    if (!s || s.choix.length < 2) p.push("choix_requis");
    if (r === "twitter" && s?.choix.some((c) => Array.from(c).length > 25)) p.push("choix_trop_longs");
    if (r === "twitter" && s && s.jours > 7) p.push("duree_sondage");
  }
  return p;
}

/** Le format que la carte montre : un carrousel LinkedIn publié en PDF est un document. */
export function formatMontre(reseau: string | null | undefined, postFormat: string | null | undefined, linkedinDocument: boolean | null | undefined): string | null {
  if (!postFormat) return null;
  return reseauDe(reseau) === "linkedin" && postFormat === "carousel" && linkedinDocument === true ? "document" : postFormat;
}

/** Les champs d'options que la carte propose pour ce réseau et ce format. */
export function champsOptions(reseau: string | null | undefined, format: string | null | undefined) {
  const r = reseauDe(reseau);
  return {
    titre: r === "youtube" || r === "pinterest" || (r === "linkedin" && format === "document") || (r === "facebook" && format === "feed_video"),
    /** « question » : LinkedIn (question, choix, durée) ; « choix » : X (le texte du post est la question). */
    sondage: format === "poll" ? (r === "linkedin" ? "question" as const : r === "twitter" ? "choix" as const : null) : null,
    pinterest: r === "pinterest",
    youtube: r === "youtube",
    partenariat: r === "instagram" && format !== "story",
  };
}

/**
 * Le format que Naya pose quand celui de la carte n'existe pas sur son réseau (une photo
 * TikTok) ; null s'il existe, ancien format gardé compris, ou si le réseau n'est pas publié.
 */
export function formatAPoser(reseau: string | null | undefined, postFormat: string | null | undefined, medias: Array<"image" | "video">): FormatPost | null {
  if (!reseauDe(reseau) || formatPermis(reseau, postFormat)) return null;
  return formatParDefaut(reseau, medias);
}
