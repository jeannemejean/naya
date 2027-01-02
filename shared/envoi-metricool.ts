// Envoi à Metricool (spec 2026-12-21-metricool-envoi) : ce que le post garde pour Metricool. PUR,
// partagé entre le serveur et l'écran.
import { storyTropTardPourProgrammer } from "./stories-du-jour";

/** Metricool demande quelques minutes d'avance : plus près de son heure, un post ne part plus. */
export const MARGE_ENVOI_MS = 5 * 60_000;

/**
 * Une story trop tard pour Metricool (heure passée, ou à moins de la marge), encore dans sa
 * journée : elle garde sa journée, publiée à la main avec la tâche « Publier » du jour.
 */
export const storyALaMain = (post: Parameters<typeof storyTropTardPourProgrammer>[0], maintenant: Date) =>
  storyTropTardPourProgrammer(post, maintenant, MARGE_ENVOI_MS);

/** Un morceau du top Instagram : l'id numérique de l'audio Instagram, son titre, son artiste. */
export interface MorceauMc {
  audioId: string;
  titre: string;
  artiste: string;
  /** Rang dans le top du jour où il a été choisi (null : choisi hors du top). */
  rang?: number | null;
  /** Jour du top (AAAA-MM-JJ, Paris). */
  jour?: string | null;
}

/** De 0 à 100 : la musique ajoutée, et le son de la vidéo (la voix). */
export interface VolumesReel { musique: number; video: number }
export const VOLUMES_PLEINS: VolumesReel = { musique: 100, video: 100 };

export interface EnvoiMetricool {
  /** Absent : pas encore choisi (la proposition du jour s'applique) ; null : « Sans musique ». */
  musique?: MorceauMc | null;
  /** Volumes du Reel ; absent : 100 % chacun. Ils restent quand la musique change. */
  volumes?: VolumesReel | null;
  /** Comptes identifiés sur le visuel (noms Instagram, sans @). */
  identifications?: string[];
  /** Marque Metricool du dernier envoi (blogId) : la même sert à la mise à jour et au retrait. */
  blogId?: string | null;
  /** Parti en brouillon Metricool (mode du premier vrai envoi) : il le reste à chaque mise à jour. */
  brouillon?: boolean;
  /** Empreinte de ce qui est parti au dernier envoi (changement repéré par le rattrapage). */
  empreinte?: string | null;
  envoyeLe?: string | null;
  /** La dernière version confiée à Metricool, notée avant l'appel : elle la retrouve si la réponse s'est perdue. null : il n'en a plus. */
  parti?: { legende: string; le: string | null; /** Absent sur un Reel de L'édito. */ reseau?: string } | null;
  /** Validé dans Naya, pas encore par le client (lot 8) : il partira dès que le client l'aura validé. */
  attendClient?: boolean;
  /** Story validée après son heure : publiée à la main (tâche « Publier »), Metricool ne la prend pas. */
  aLaMain?: boolean;
}

/** Préfixe de `provider_container_id` pour l'uuid Metricool d'un post envoyé par Naya. */
export const PREFIXE_UUID_MC = "mc:";

/** Un post envoyé par Naya à Metricool (jamais un post écrit hors de Naya). */
export function estEnvoyeParNaya(p: { metricoolRef?: string | null; origine?: string | null }): boolean {
  return !!p.metricoolRef && !(p.origine ?? "").startsWith("metricool");
}

/**
 * Metricool a ce post, ou l'a peut-être : sa référence, ou un envoi resté sans réponse (`parti`
 * gardé sans référence ; `parti` absent : un échec d'avant cette trace). À vérifier là-bas avant
 * de le retirer ou d'en créer un autre.
 */
export function confieAMetricool(p: { metricoolRef?: string | null; origine?: string | null; postStatus?: string | null; envoiMetricool?: unknown }): boolean {
  if (p.metricoolRef || (p.origine ?? "").startsWith("metricool")) return estEnvoyeParNaya(p);
  const e = p.envoiMetricool as EnvoiMetricool | null | undefined;
  return !!e?.parti || (e?.parti === undefined && !!e?.blogId && p.postStatus === "failed");
}

/**
 * Ce qu'une copie de post ne doit JAMAIS hériter : la trace de l'envoi à Metricool. Sans ça,
 * le double d'un post envoyé se ferait passer pour lui (même référence, même uuid).
 */
export function sansEnvoiMetricool<T extends Record<string, any>>(p: T): T {
  const copie: Record<string, any> = { ...p };
  delete copie.envoiMetricool;
  delete copie.metricoolRef;
  if (typeof copie.providerContainerId === "string" && copie.providerContainerId.startsWith(PREFIXE_UUID_MC)) delete copie.providerContainerId;
  return copie as T;
}

const NOM_MAX = 30;
/** Comptes identifiés : noms Instagram valides, sans @, sans doublon, 20 au plus. null si invalide. */
export function lireIdentifications(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const vus = new Set<string>();
  for (const x of v) {
    if (typeof x !== "string") return null;
    const n = x.trim().replace(/^@/, "").toLowerCase();
    if (!n) continue;
    if (n.length > NOM_MAX || !/^[a-z0-9._]+$/.test(n)) return null;
    vus.add(n);
  }
  return vus.size > 20 ? null : Array.from(vus);
}

/** Ce que la carte de l'atelier dit de l'envoi (null : le projet ne publie pas par Metricool). */
export interface CarteMetricool {
  /**
   * null : pas validé (rien n'est parti) ; « a_envoyer » : validé par un autre chemin, à envoyer depuis
   * la mise en route ; « a_la_main » : story validée après son heure, publiée à la main (tâche « Publier »).
   */
  etat: "programme" | "brouillon" | "envoi" | "echec" | "attente_client" | "a_envoyer" | "a_la_main" | null;
  message: string | null;
  musique: MorceauMc | null | undefined;
  /** Absents : 100 % chacun. */
  volumes?: VolumesReel;
  identifications: string[];
  /** Le post partira en brouillon : c'est dans Metricool qu'il se programme. */
  enBrouillon?: boolean;
}

export function etatCarteMetricool(p: Record<string, any>, parMetricool: boolean): CarteMetricool | null {
  if (!parMetricool || (p.origine ?? "").startsWith("metricool")) return null;
  const e: EnvoiMetricool = p.envoiMetricool ?? {};
  const base = { message: null, musique: e.musique, ...(e.volumes ? { volumes: e.volumes } : {}), identifications: e.identifications ?? [] };
  const publie = p.publishedAt != null || p.postStatus === "posted";
  const valide = p.contentStatus === "ready" || p.autoPost === true;
  if (publie || !valide) return { ...base, etat: null };
  if (p.postStatus === "uploading") return { ...base, etat: "envoi" };
  if (p.postStatus === "failed") return { ...base, etat: "echec", message: p.lastError ?? null };
  if (estEnvoyeParNaya(p)) return { ...base, etat: e.brouillon ? "brouillon" : "programme" };
  if (e.attendClient === true) return { ...base, etat: "attente_client" };
  // Une story passée à la main : Metricool ne la prend pas, la tâche « Publier » du jour la porte.
  if (e.aLaMain === true) return { ...base, etat: "a_la_main" };
  return { ...base, etat: "a_envoyer" };
}

/**
 * Ce que la fenêtre du calendrier dit d'un post que Naya n'envoie pas elle-même au réseau : écrit
 * dans Metricool, à publier à la main, refusé (avec la raison), ou envoyé à la marque du projet.
 */
export type AnnonceMetricool =
  | { par: "externe" }
  | { par: "a_la_main" }
  /** Déjà publié, par un compte que Naya ne connaît pas avec certitude. */
  | { par: "publie" }
  | { par: "refus"; message: string }
  /** `compte` : page ou profil LinkedIn ; null : un autre réseau, ou Metricool ne le dit pas. */
  | { par: "metricool"; marque: string; compte: "page" | "profil" | null; carte: CarteMetricool };

const TEXTE_MAX = 200;
const texte = (v: unknown): string | null => (typeof v === "string" && v.trim() && v.trim().length <= TEXTE_MAX ? v.trim() : null);

function lireMorceau(v: unknown): MorceauMc | null {
  if (!v || typeof v !== "object") return null;
  const m = v as Record<string, unknown>;
  const audioId = typeof m.audioId === "string" && /^\d{1,30}$/.test(m.audioId) ? m.audioId : null;
  const titre = texte(m.titre);
  const artiste = texte(m.artiste);
  if (!audioId || !titre || !artiste) return null;
  const rang = Number.isInteger(m.rang) && (m.rang as number) >= 1 && (m.rang as number) <= 50 ? (m.rang as number) : null;
  const jour = typeof m.jour === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.jour) ? m.jour : null;
  return { audioId, titre, artiste, rang, jour };
}

function lireVolumes(v: unknown): VolumesReel | null {
  const { musique, video } = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const juste = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 0 && (n as number) <= 100;
  return juste(musique) && juste(video) ? { musique, video } : null;
}

/**
 * Ce que la carte peut changer : la musique (ou « Sans musique »), les volumes et les identifications.
 * null si invalide. (Le Reel d'essai se choisit par le format, `trial_reel` : spec § 8.)
 */
export type ChoixMc = Pick<EnvoiMetricool, "musique" | "volumes" | "identifications">;
export function lireChoixMetricool(v: unknown): ChoixMc | null {
  if (!v || typeof v !== "object") return null;
  const b = v as Record<string, unknown>;
  const sortie: ChoixMc = {};
  if ("musique" in b) {
    if (b.musique === null) sortie.musique = null;
    else {
      const m = lireMorceau(b.musique);
      if (!m) return null;
      sortie.musique = m;
    }
  }
  if ("volumes" in b) {
    const volumes = lireVolumes(b.volumes);
    if (!volumes) return null;
    sortie.volumes = volumes;
  }
  if ("identifications" in b) {
    const ids = lireIdentifications(b.identifications);
    if (!ids) return null;
    sortie.identifications = ids;
  }
  return sortie;
}

/**
 * Le type des comptes d'une marque Metricool (spec § 8), lu dans /admin/simpleProfiles. Absent :
 * Metricool ne l'a pas dit.
 */
export interface ComptesMarque {
  /** relie : relié à une page Facebook ; seul : connexion Instagram seule. */
  instagram?: "relie" | "seul";
  tiktok?: "pro" | "perso";
  linkedin?: "page" | "profil";
}

export type OptionCompte = "musique" | "partenariat" | "couverture";

/**
 * Les options que le compte n'a pas : la carte les retire et dit pourquoi, et l'envoi ne les
 * envoie jamais (Metricool refuserait tout le post, ou les ignorerait sans le dire).
 */
export function optionsRetirees(reseau: string, c: ComptesMarque | null | undefined): OptionCompte[] {
  if (reseau === "instagram" && c?.instagram === "seul") return ["musique", "partenariat"];
  if (reseau === "tiktok" && c?.tiktok === "perso") return ["couverture"];
  return [];
}
