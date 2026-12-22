// La carte de création (spec 2026-12-22-carte-creation) : ce que chaque format montre et accepte.
// PUR : les blocs de la carte lisent ces règles, ils n'en décident aucune.
import type { RegleFormat } from "@shared/formats-reseaux";
import { formatPublieParNaya, type GenreMedia } from "@shared/programmation";
import { peutAvoirScript } from "@shared/articles";
import { champsOptions } from "@shared/options-reseau";

export type LigneOption = "couverture" | "musique" | "commentaire" | "collaborateurs" | "reseau" | "script" | "plus";

/** Réseaux où Naya (ou Metricool) poste le premier commentaire juste après la publication. */
const RESEAUX_COMMENTAIRE = ["instagram", "linkedin", "facebook"];

export const aUneCouverture = (a: { reseau: string; formatPublie: string; medias: GenreMedia[]; parMetricool: boolean }): boolean =>
  a.medias.length === 1 && a.medias[0] === "video" && a.formatPublie !== "story"
  && (a.reseau === "instagram" ? ["reel", "trial_reel", "feed_video"].includes(a.formatPublie)
    : a.parMetricool && ["facebook", "tiktok", "youtube", "linkedin"].includes(a.reseau));

/** Le réseau montre-t-il la couverture en 9:16 ? (Une vidéo Instagram part toujours en Reel.) */
export const couvertureVerticale = (reseau: string, format: string): boolean =>
  ["instagram", "tiktok"].includes(reseau) || ["reel", "short"].includes(format);

/** Les lignes repliées sous la légende : seulement celles qui servent à ce format, dans l'ordre. */
export function lignesOptions(a: { reseau: string; format: string; formatPublie: string; medias: GenreMedia[]; parMetricool: boolean; publie: boolean }): LigneOption[] {
  const l: LigneOption[] = [];
  const story = a.formatPublie === "story";
  if (aUneCouverture(a)) l.push("couverture");
  if (a.parMetricool && !a.publie && a.reseau === "instagram" && !story) l.push("musique");
  if (peutAvoirScript(a.format)) l.push("script");
  if (RESEAUX_COMMENTAIRE.includes(a.reseau) && !story && a.format !== "article") l.push("commentaire");
  // Instagram refuse les collaborateurs sur un Reel d'essai et sur une story.
  if (a.reseau === "instagram" && !story && a.formatPublie !== "trial_reel") l.push("collaborateurs");
  const o = champsOptions(a.reseau, a.format);
  if (o.titre || o.sondage || o.pinterest || o.youtube || (o.partenariat && a.parMetricool)) l.push("reseau");
  l.push("plus");
  return l;
}

/** La zone de dépôt d'un format : null s'il ne prend aucun média. */
export function depotDe(regle: RegleFormat | null): { accept: string; plusieurs: boolean; max: number } | null {
  if (!regle) return { accept: "image/*,video/*", plusieurs: true, max: 10 };
  if (regle.medias === "aucun" || regle.max === 0) return null;
  const accept = regle.medias === "videos" ? "video/*" : regle.medias === "images" ? "image/*" : "image/*,video/*";
  return { accept, plusieurs: regle.max > 1, max: regle.max };
}

export type RefusDepot = "video_seule" | "image_seule" | "type" | "trop";

/**
 * Trie ce qu'elle dépose AVANT tout envoi : ce que le format ne prend pas est refusé, avec la raison.
 * Un format à un seul média le remplace (`remplace`), un carrousel ajoute à la suite.
 */
export function trierDepot<F extends { type: string }>(fichiers: F[], regle: RegleFormat | null, dejaLa: number): { gardes: F[]; refus: RefusDepot | null; remplace: boolean } {
  const zone = depotDe(regle);
  if (!zone) return { gardes: [], refus: null, remplace: false };
  const bons = fichiers.filter((f) => zone.accept.split(",").some((a) => f.type.startsWith(a.replace("*", ""))));
  let refus: RefusDepot | null = bons.length === fichiers.length ? null
    : zone.accept === "video/*" ? "video_seule" : zone.accept === "image/*" ? "image_seule" : "type";
  const place = zone.plusieurs ? Math.max(0, zone.max - dejaLa) : 1;
  if (bons.length > place) refus = refus ?? "trop";
  return { gardes: bons.slice(0, place), refus, remplace: !zone.plusieurs && dejaLa > 0 && bons.length > 0 };
}

/** Le bloc de texte de la carte : une légende, le texte à poser sur une story, ou le texte lui-même. */
export const genreTexte = (format: string): "legende" | "story" | "texte" =>
  format === "story" ? "story" : ["text", "poll", "article"].includes(format) ? "texte" : "legende";

/** « Programmer » seulement si le post partira seul à son heure ; sinon elle le publiera elle-même. */
export const partiraSeul = (p: { reseau: string; format: string; parMetricool: boolean; compteConnecte: boolean; finirSurTelephone: boolean }): boolean =>
  !p.finirSurTelephone && p.format !== "article" && (p.parMetricool || (p.compteConnecte && formatPublieParNaya(p.reseau, p.format)));

/** L'idée d'origine, montrée seulement si elle dit autre chose que le titre et que le texte affiché. */
export function ideeAMontrer(p: { consigne: string | null; body: string | null; title: string; etat: string }): string | null {
  const idee = (p.consigne ?? (p.etat === "a_rediger" ? p.body : "") ?? "").trim();
  return !idee || idee === "—" || idee === p.title.trim() || (p.consigne !== null && idee === (p.body ?? "").trim()) ? null : idee;
}
