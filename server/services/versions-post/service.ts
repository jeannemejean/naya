// Un même post sur plusieurs réseaux (demande de Jeanne, 29 déc. 2026). Chaque réseau garde sa
// ligne de contenu ; ici on lit les versions d'un post, on remplit l'une avec l'autre et on en
// ajoute une. Rien n'est validé, programmé, envoyé ni supprimé : c'est elle qui valide.
import type { GenreMedia } from "@shared/programmation";
import { copiePourDuplication } from "@shared/gestion-posts";
import { etatPost } from "@shared/atelier";
import { nomReseau, reseauDe, type ProblemeFormat, type Reseau } from "@shared/formats-reseaux";
import { formatMontre } from "@shared/options-reseau";
import { optionsPourReseau } from "@shared/options-post";
import { estExterne } from "@shared/posts-externes";
import {
  champsReprise, etatVersion, memePost, peutReprendre, versionsDe, versionVide, type Changement, type VersionVue, type VersionsVue,
} from "@shared/versions-post";

export interface DepsVersions {
  /** Post vivant de l'utilisatrice (hors corbeille). */
  post(id: number, userId: string): Promise<any | undefined>;
  /** Les posts où chercher ses versions : même groupe, ou même projet à quelques jours près. */
  voisins(userId: string, post: any): Promise<any[]>;
  medias(userId: string, post: any): Promise<GenreMedia[]>;
  /** Écrit sur un post pas encore validé ; false s'il vient de l'être. */
  enregistrer(userId: string, post: any, patch: Record<string, unknown>): Promise<boolean>;
  relier(userId: string, ids: number[], groupe: string): Promise<void>;
  creer(row: Record<string, any>): Promise<any>;
  journaliser(userId: string, contentId: number, evenement: "cree", details: Record<string, unknown>): Promise<void>;
  parMetricool(userId: string, projectId: number | null): Promise<boolean>;
  /** Les réseaux de la marque Metricool du projet ; null : pas de marque, ou illisible. */
  reseauxDeLaMarque(userId: string, projectId: number | null): Promise<string[] | null>;
  nouveauGroupe(): string;
  maintenant(): Date;
}

/** Ce qui a été repris, pour le dire en une phrase. */
export interface VersionReprise {
  id: number; reseau: Reseau; nom: string; format: string; texte: boolean; visuels: number; commentaire: boolean;
  changements: Changement[]; aRevoir: ProblemeFormat[];
}
export type RefusReprise = "introuvable" | "pas_le_meme_post" | "rien_a_reprendre" | "deja_valide" | "deja_ecrit" | "format_reseau" | "en_cours";

/** Sans marque Metricool lisible : les réseaux où ses posts sortent d'habitude. */
const RESEAUX_COURANTS: Reseau[] = ["linkedin", "instagram", "facebook", "tiktok"];
/** Des visuels que ce réseau ne prend pas du tout (une photo sur YouTube) : inutile de le proposer. */
const IMPOSSIBLES: ProblemeFormat[] = ["video_requise", "images_seulement", "sans_media", "format_reseau"];

const reseauxProposes = (marque: string[] | null): Reseau[] =>
  marque ? Array.from(new Set(marque.map(reseauDe).filter((r): r is Reseau => r !== null))) : RESEAUX_COURANTS;

/** Où peut sortir un post de ce projet : pour un post qui n'existe pas encore. */
export async function reseauxDuProjet(deps: DepsVersions, userId: string, projectId: number | null): Promise<Array<{ reseau: Reseau; nom: string }>> {
  return reseauxProposes(await deps.reseauxDeLaMarque(userId, projectId)).map((reseau) => ({ reseau, nom: nomReseau(reseau) }));
}

const iso = (d: unknown) => (d ? new Date(d as any).toISOString() : null);

function vue(p: any, parMetricool: boolean): Omit<VersionVue, "recevoir" | "donner"> {
  return {
    id: p.id, reseau: reseauDe(p.platform)!, nom: nomReseau(p.platform), titre: p.title,
    format: formatMontre(p.platform, p.postFormat, p.linkedinDocument), date: iso(p.scheduledFor), etat: etatVersion(p, parMetricool),
  };
}

const cibleVierge = (reseau: Reseau) => ({ platform: reseau, mediaIds: [], body: "" });

export async function lireVersions(deps: DepsVersions, userId: string, id: number): Promise<VersionsVue | { post: null; versions: []; possibles: [] } | null> {
  const post = await deps.post(id, userId);
  if (!post) return null;
  if (!reseauDe(post.platform) || estExterne(post)) return { post: null, versions: [], possibles: [] };
  const [voisins, medias, parMetricool, marque] = await Promise.all([
    deps.voisins(userId, post), deps.medias(userId, post), deps.parMetricool(userId, post.projectId ?? null),
    deps.reseauxDeLaMarque(userId, post.projectId ?? null),
  ]);
  const versions = versionsDe(post, voisins);
  const pris = new Set([reseauDe(post.platform), ...versions.map((v) => reseauDe(v.platform))]);
  const possibles = reseauxProposes(marque).filter((r) => {
    if (pris.has(r)) return false;
    const essai = champsReprise({ source: post, medias, cible: cibleVierge(r), mediasCible: [] });
    return !!essai && !essai.aRevoir.some((x) => IMPOSSIBLES.includes(x));
  });
  return {
    post: vue(post, parMetricool),
    versions: versions.map((v) => ({ ...vue(v, parMetricool), recevoir: peutReprendre(post, v), donner: peutReprendre(v, post) })),
    possibles: possibles.map((reseau) => ({ reseau, nom: nomReseau(reseau) })),
  };
}

/** Le post tel qu'il est à l'écran : un texte pas encore enregistré compte. */
function avecTexteAffiche(post: any, texte: unknown) {
  if (typeof texte !== "string" || !texte.trim() || texte === post.body) return post;
  const etat = etatPost(post);
  return { ...post, body: texte, ...(etat === "a_rediger" ? { contentStatus: "draft" } : {}) };
}

const dit = (id: number, reseau: Reseau, r: NonNullable<ReturnType<typeof champsReprise>>): VersionReprise => ({
  id, reseau, nom: nomReseau(reseau), format: r.patch.postFormat as string, texte: typeof r.patch.body === "string", visuels: r.visuels, commentaire: r.commentaire,
  changements: r.changements, aRevoir: r.aRevoir,
});

/** Remplit `cibleId` avec le post `id` ; jamais par-dessus un texte écrit sans `remplacer`. */
export async function reprendreVersion(
  deps: DepsVersions, userId: string, id: number, cibleId: number, options: { texte?: unknown; remplacer?: boolean } = {},
): Promise<VersionReprise | { refus: RefusReprise }> {
  const [lu, cible] = await Promise.all([deps.post(id, userId), deps.post(cibleId, userId)]);
  if (!lu || !cible) return { refus: "introuvable" };
  if (!memePost(lu, cible)) return { refus: "pas_le_meme_post" };
  const source = avecTexteAffiche(lu, options.texte);
  if (versionVide(source)) return { refus: "rien_a_reprendre" };
  const droit = peutReprendre(source, cible);
  if (droit === "non") return { refus: "deja_valide" };
  if (droit === "remplacer" && options.remplacer !== true) return { refus: "deja_ecrit" };
  const [medias, mediasCible] = await Promise.all([deps.medias(userId, source), deps.medias(userId, cible)]);
  const r = champsReprise({ source, medias, cible, mediasCible, remplacer: options.remplacer === true });
  if (!r) return { refus: "format_reseau" };
  if (!(await deps.enregistrer(userId, cible, r.patch))) return { refus: "deja_valide" };
  await deps.relier(userId, [lu.id, cible.id], lu.crossPostGroupId ?? cible.crossPostGroupId ?? deps.nouveauGroupe());
  return dit(cible.id, reseauDe(cible.platform)!, r);
}

/** Deux clics d'affilée ne créent pas deux fois la même version. */
const ajoutsEnCours = new Set<string>();

/** Crée les versions qui manquent, remplies avec le post s'il est écrit. */
export async function ajouterVersions(
  deps: DepsVersions, userId: string, id: number, reseaux: Reseau[], texte?: unknown,
): Promise<{ crees: VersionReprise[]; refuses: Reseau[] } | { refus: "introuvable" | "en_cours" }> {
  const cle = `${userId}:${id}`;
  if (ajoutsEnCours.has(cle)) return { refus: "en_cours" };
  ajoutsEnCours.add(cle);
  try {
    const lu = await deps.post(id, userId);
    if (!lu || !reseauDe(lu.platform) || estExterne(lu)) return { refus: "introuvable" };
    const post = avecTexteAffiche(lu, texte);
    const pris = new Set([reseauDe(post.platform), ...versionsDe(post, await deps.voisins(userId, post)).map((v) => reseauDe(v.platform))]);
    const medias = await deps.medias(userId, post);
    const vide = versionVide(post);
    const groupe = post.crossPostGroupId ?? deps.nouveauGroupe();
    const date = post.scheduledFor && new Date(post.scheduledFor) > deps.maintenant() ? post.scheduledFor : null;
    const crees: VersionReprise[] = [];
    const refuses: Reseau[] = [];
    for (const reseau of Array.from(new Set(reseaux)).filter((r) => !pris.has(r))) {
      const r = champsReprise({ source: post, medias, cible: cibleVierge(reseau), mediasCible: [] });
      if (!r) { refuses.push(reseau); continue; }
      const format = r.patch.postFormat as string;
      const copie = copiePourDuplication(post, { projectId: post.projectId ?? null, scheduledFor: date });
      const cree = await deps.creer({
        ...copie, platform: reseau, body: "", mediaIds: [], mediaUrl: null, mediaFileName: null, videoMeta: null,
        couvertureUrl: null, couvertureOffsetMs: null, premierCommentaire: null, texteAlternatif: null, collaborateurs: null, reelDansLeFil: null, nomAudio: null,
        ...optionsPourReseau(copie, reseau, format),
        ...(vide
          // Rien d'écrit encore : la version attend, avec la même idée ; elle se remplira d'un clic.
          ? { postFormat: format, linkedinDocument: r.patch.linkedinDocument, contentStatus: "idea", consigne: post.consigne ?? ((post.body ?? "").trim() || null) }
          : { ...r.patch, contentStatus: "draft" }),
        // Les options d'un réseau ne valent pas pour un autre ; un sondage garde sa question et ses choix.
        optionsReseau: format === "poll" && post.optionsReseau?.sondage ? { sondage: structuredClone(post.optionsReseau.sondage) } : null,
        finirSurTelephone: false,
        // Rattachée au premier post : elle ne compte pas dans le budget de production.
        sourceId: post.sourceId ?? post.id,
        crossPostGroupId: groupe,
      });
      await deps.journaliser(userId, cree.id, "cree", { depuis: post.id });
      crees.push(vide ? { ...dit(cree.id, reseau, r), texte: false, visuels: 0, commentaire: false, changements: [], aRevoir: [] } : dit(cree.id, reseau, r));
    }
    if (crees.length && post.crossPostGroupId !== groupe) await deps.relier(userId, [post.id], groupe);
    return { crees, refuses };
  } finally {
    ajoutsEnCours.delete(cle);
  }
}
