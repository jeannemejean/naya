// Ajouter des contenus de tous formats à l'atelier d'un projet, depuis le connecteur (Claude,
// ChatGPT) ou l'agent de Naya. Pur : vérifier la demande et écrire la ligne `content` de la carte.
// Une carte ainsi créée n'est jamais programmée ni publiée avant « Valider » dans l'atelier.
// Les règles réseau × format sont celles de l'atelier et de l'envoi à Metricool
// (@shared/formats-reseaux, spec Metricool § 8), article Substack compris.
import { parisWallClockToInstant } from "../../utils/timezone";
import { RESEAUX, FORMATS_POST, formatsDu, nomReseau, reseauDe, texteMaxReseau, type FormatPost } from "@shared/formats-reseaux";
import { lireOptionsReseau, problemesOptions, type OptionsReseau } from "@shared/options-reseau";
import { peutAvoirScript, texteMax } from "@shared/articles";
import { messageProbleme } from "../metricool/envoi/charge";
import { SCRIPT_MAX, TITRE_MAX } from "../reels/ajout";

export const CONTENUS_MAX = 50;
export const HEURE_PAR_DEFAUT = "10:00";

export type FormatContenu = FormatPost;
export interface ContenuAAjouter {
  reseau: string; format: FormatContenu; jour: string; heure: string; titre: string; texte: string | null; script: string | null;
  /** Les options du réseau (titre YouTube, sondage, tableau Pinterest…), ou null. */
  options: OptionsReseau | null;
}

/** Le texte le plus long que publie le réseau (un article a la place d'un article). */
const longueurMax = (reseau: string, format: string): number => Math.min(texteMax(format), texteMaxReseau(reseau) ?? Infinity);
/** Ce qui manque encore (titre, tableau, question) se complète sur la carte : seules les valeurs refusées sont dites ici. */
const MANQUES_A_COMPLETER = new Set(["titre_requis", "tableau_requis", "question_requise", "choix_requis"]);

/** « instagram : feed_image, … ; linkedin : text, … » : ce que l'atelier publie, pour l'IA de la discussion. */
export const FORMATS_PAR_RESEAU = RESEAUX.map((r) => `${r} : ${formatsDu(r).join(", ")}`).join(" ; ");
/** « instagram, facebook, … ou substack ». */
export const LISTE_RESEAUX = `${RESEAUX.slice(0, -1).join(", ")} ou ${RESEAUX[RESEAUX.length - 1]}`;
/** Ce que chaque option veut dire, pour l'IA qui appelle l'outil. */
export const AIDE_OPTIONS =
  "Facultatif, selon le réseau : titre (YouTube, document LinkedIn, épingle, vidéo Facebook ; sinon le titre de la carte), " +
  "sondage { question (LinkedIn), choix (2 à 4), jours (1, 3, 7 ou 14) }, tableau et lien (Pinterest), " +
  "pourEnfants et visibilite public|unlisted|private (YouTube), partenariat { marques } (Instagram).";

const texte = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const jourValide = (j: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(j) && new Date(`${j}T12:00:00Z`).toISOString().slice(0, 10) === j;
/** « 9:30 » → « 09:30 » ; null si ce n'est pas une heure. */
function heureLue(v: string): string | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec(v);
  if (!m || Number(m[1]) > 23 || Number(m[2]) > 59) return null;
  return `${m[1].padStart(2, "0")}:${m[2]}`;
}

/** Tout ou rien : un seul contenu qui ne va pas, et aucun n'est ajouté. */
export function verifierContenus(contenus: unknown, maintenant: Date): { contenus: ContenuAAjouter[] } | { erreur: string } {
  if (!Array.isArray(contenus) || contenus.length === 0) return { erreur: "Aucun contenu à ajouter." };
  if (contenus.length > CONTENUS_MAX) return { erreur: `${CONTENUS_MAX} contenus au plus par demande.` };
  const ok: ContenuAAjouter[] = [];
  for (const [i, c] of contenus.entries()) {
    const n = `Contenu ${i + 1}`;
    const titre = texte(c?.titre);
    if (!titre) return { erreur: `${n} : le titre est vide.` };
    if (titre.length > TITRE_MAX) return { erreur: `${n} : le titre dépasse ${TITRE_MAX} caractères.` };

    const format = texte(c?.format).toLowerCase();
    if (!(FORMATS_POST as readonly string[]).includes(format)) {
      return { erreur: `${n} : format « ${format} » inconnu (${FORMATS_POST.join(", ")}).` };
    }
    // Un article va sur Substack : le réseau peut être omis. « x » est X (twitter).
    const donne = texte(c?.reseau).toLowerCase() || (format === "article" ? "substack" : "");
    if (!donne) return { erreur: `${n} : le réseau manque (${LISTE_RESEAUX}).` };
    const reseau = reseauDe(donne);
    if (!reseau) return { erreur: `${n} : réseau « ${donne} » inconnu (${LISTE_RESEAUX}).` };
    if (format === "article" && reseau !== "substack") return { erreur: `${n} : un article va sur substack.` };
    // Seuls les formats que la carte propose : jamais un ancien format gardé pour les vieilles cartes.
    if (!(formatsDu(reseau) as string[]).includes(format)) {
      return { erreur: `${n} : pas de ${format} sur ${reseau}. Formats possibles : ${formatsDu(reseau).join(", ")}.` };
    }

    const jour = texte(c?.jour);
    if (!jourValide(jour)) return { erreur: `${n} : le jour doit être au format AAAA-MM-JJ.` };
    const heure = texte(c?.heure) ? heureLue(texte(c?.heure)) : HEURE_PAR_DEFAUT;
    if (!heure) return { erreur: `${n} : l'heure doit être au format HH:MM.` };
    if (parisWallClockToInstant(jour, heure).getTime() <= maintenant.getTime()) return { erreur: `${n} : le ${jour} à ${heure} est passé.` };

    const corps = texte(c?.texte);
    const max = longueurMax(reseau, format);
    if (Array.from(corps).length > max) return { erreur: `${n} : le texte dépasse ${max} caractères, la limite de ${reseau}.` };
    const script = texte(c?.script);
    if (script && !peutAvoirScript(format)) return { erreur: `${n} : un script ne va qu'avec une vidéo (reel, short ou feed_video).` };
    if (script.length > SCRIPT_MAX) return { erreur: `${n} : le script dépasse ${SCRIPT_MAX} caractères.` };

    const options = c?.options === undefined ? null : lireOptionsReseau(c.options);
    if (options === undefined) return { erreur: `${n} : options du réseau invalides.` };
    const refus = problemesOptions({ reseau, format, options, titreCarte: titre }).filter((p) => !MANQUES_A_COMPLETER.has(p));
    if (refus.length) return { erreur: `${n} : ${messageProbleme(refus[0], reseau, format)}` };

    ok.push({ reseau, format: format as FormatContenu, jour, heure, titre, texte: corps || null, script: script || null, options });
  }
  return { contenus: ok };
}

const NOMS_FORMATS: Record<FormatContenu, string> = {
  feed_image: "post photo", text: "post texte", carousel: "carrousel", feed_video: "post vidéo",
  reel: "Reel", trial_reel: "Reel d'essai", short: "vidéo courte", story: "story", document: "document PDF", poll: "sondage",
  article: "article",
};

/** « post texte LinkedIn », « carrousel Instagram » : pour les messages et les propositions. */
export const etiquette = (c: Pick<ContenuAAjouter, "format" | "reseau">) => `${NOMS_FORMATS[c.format]} ${nomReseau(c.reseau) || c.reseau}`;

/**
 * La ligne `content` de la carte. Un Reel est la même carte que celle de l'ajout de Reels. Texte en
 * place : brouillon (« à relire ») ; sans texte : idée (« à écrire »), que Naya ne rédige jamais
 * seule (post manuel). `autoPost: false` explicite (la colonne vaut « oui » par défaut) : seul
 * « Valider » programme un post. Aucun compte forcé : celui du projet est pris à la validation.
 */
export function ligneCarteContenu(userId: string, projectId: number, c: ContenuAAjouter, origine: "connecteur" | "agent") {
  return {
    userId, projectId, origine, title: c.titre, body: c.texte ?? "", script: c.script,
    platform: c.reseau, postFormat: c.format,
    // Un document LinkedIn part en PDF (Metricool comme l'ancienne publication le lisent ainsi).
    ...(c.format === "document" ? { linkedinDocument: true } : {}),
    optionsReseau: c.options ?? null,
    contentType: c.format === "article" ? "article" : c.format === "story" ? "story" : "post",
    pillar: c.format, goal: c.format === "article" ? "autorite" : "visibility",
    contentStatus: c.texte ? "draft" : "idea", autoPost: false,
    scheduledFor: parisWallClockToInstant(c.jour, c.heure),
  };
}
