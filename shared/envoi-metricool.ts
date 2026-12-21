// Envoi à Metricool (spec 2026-12-21-metricool-envoi) : ce que le post garde pour Metricool. PUR,
// partagé entre le serveur et l'écran.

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

export interface EnvoiMetricool {
  /** Absent : pas encore choisi (la proposition du jour s'applique) ; null : « Sans musique ». */
  musique?: MorceauMc | null;
  /** Reel d'essai Instagram (montré d'abord aux non-abonnés). Absent : Reel classique. */
  essai?: boolean;
  /** Comptes identifiés sur le visuel (noms Instagram, sans @). */
  identifications?: string[];
  /** Marque Metricool du dernier envoi (blogId) : la même sert à la mise à jour et au retrait. */
  blogId?: string | null;
  /** Parti en brouillon Metricool (mode du premier vrai envoi) : il le reste à chaque mise à jour. */
  brouillon?: boolean;
  /** Empreinte de ce qui est parti au dernier envoi (changement repéré par le rattrapage). */
  empreinte?: string | null;
  envoyeLe?: string | null;
  /** Validé dans Naya, pas encore par le client (lot 8) : il partira dès que le client l'aura validé. */
  attendClient?: boolean;
}

/** Préfixe de `provider_container_id` pour l'uuid Metricool d'un post envoyé par Naya. */
export const PREFIXE_UUID_MC = "mc:";

/** Un post envoyé par Naya à Metricool (jamais un post écrit hors de Naya). */
export function estEnvoyeParNaya(p: { metricoolRef?: string | null; origine?: string | null }): boolean {
  return !!p.metricoolRef && !(p.origine ?? "").startsWith("metricool");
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
  /** null : pas validé (rien n'est parti) ; « a_envoyer » : validé par un autre chemin, à envoyer depuis la mise en route. */
  etat: "programme" | "brouillon" | "envoi" | "echec" | "attente_client" | "a_envoyer" | null;
  message: string | null;
  musique: MorceauMc | null | undefined;
  essai: boolean;
  identifications: string[];
}

export function etatCarteMetricool(p: Record<string, any>, parMetricool: boolean): CarteMetricool | null {
  if (!parMetricool || (p.origine ?? "").startsWith("metricool")) return null;
  const e: EnvoiMetricool = p.envoiMetricool ?? {};
  const base = { message: null, musique: e.musique, essai: e.essai === true, identifications: e.identifications ?? [] };
  const publie = p.publishedAt != null || p.postStatus === "posted";
  const valide = p.contentStatus === "ready" || p.autoPost === true;
  if (publie || !valide) return { ...base, etat: null };
  if (p.postStatus === "uploading") return { ...base, etat: "envoi" };
  if (p.postStatus === "failed") return { ...base, etat: "echec", message: p.lastError ?? null };
  if (estEnvoyeParNaya(p)) return { ...base, etat: e.brouillon ? "brouillon" : "programme" };
  if (e.attendClient === true) return { ...base, etat: "attente_client" };
  return { ...base, etat: "a_envoyer" };
}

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

/** Ce que la carte peut changer : la musique (ou « Sans musique »), le Reel d'essai, les identifications. null si invalide. */
export function lireChoixMetricool(v: unknown): Pick<EnvoiMetricool, "musique" | "essai" | "identifications"> | null {
  if (!v || typeof v !== "object") return null;
  const b = v as Record<string, unknown>;
  const sortie: Pick<EnvoiMetricool, "musique" | "essai" | "identifications"> = {};
  if ("musique" in b) {
    if (b.musique === null) sortie.musique = null;
    else {
      const m = lireMorceau(b.musique);
      if (!m) return null;
      sortie.musique = m;
    }
  }
  if ("essai" in b) {
    if (typeof b.essai !== "boolean") return null;
    sortie.essai = b.essai;
  }
  if ("identifications" in b) {
    const ids = lireIdentifications(b.identifications);
    if (!ids) return null;
    sortie.identifications = ids;
  }
  return sortie;
}
