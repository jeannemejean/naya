// Les chiffres LinkedIn des marques Metricool reliées à un projet, sur 180 jours (spec
// 2026-12-28-chiffres-linkedin). À part de `statsDuProjet` : « Ce qui marche », les bilans d'essai et
// les campagnes ne lisent pas LinkedIn, dont les petites audiences fausseraient leurs moyennes.
import type { ConnexionMarquesMc, ConnexionMc, RefusMc, StatLinkedinMc } from "./client";

export const PERIODE_LUE_MS = 180 * 86_400_000;
const CACHE_MS = 20 * 60_000;
const CACHE_ECHEC_MS = 2 * 60_000;

export interface CompteLinkedinLu { blogId: string; nom: string; statut: "ok" | "absent" | "illisible"; posts: StatLinkedinMc[] }
export interface DepsLinkedin {
  connexion(userId: string): Promise<ConnexionMarquesMc | null>;
  stats(cx: ConnexionMc, debut: Date, fin: Date): Promise<{ ok: true; posts: StatLinkedinMc[] } | RefusMc>;
}
export const depsLinkedin: DepsLinkedin = {
  connexion: async (u) => (await import("./store")).lireConnexionMetricool(u),
  stats: async (cx, d, f) => (await import("./client")).statsLinkedinMetricool(cx, d, f),
};

const cache = new Map<string, { a: number; duree: number; r: CompteLinkedinLu[] | null }>();

/**
 * Un compte par marque reliée ; null sans connexion ou sans marque. Metricool refuse (ou dit
 * indisponible) un réseau que la marque n'a pas : « absent ». Une panne : « illisible ».
 */
export async function linkedinDuProjet(
  userId: string, projectId: number, maintenant = new Date(), deps: DepsLinkedin = depsLinkedin, o: { cache?: boolean } = {},
): Promise<CompteLinkedinLu[] | null> {
  const cle = `${userId}:${projectId}`;
  const c = cache.get(cle);
  if (o.cache !== false && c && maintenant.getTime() - c.a < c.duree) return c.r;
  const r = await lire(userId, projectId, maintenant, deps);
  const complet = r != null && r.every((x) => x.statut !== "illisible");
  if (o.cache !== false) cache.set(cle, { a: maintenant.getTime(), duree: complet ? CACHE_MS : CACHE_ECHEC_MS, r });
  return r;
}

async function lire(userId: string, projectId: number, maintenant: Date, deps: DepsLinkedin): Promise<CompteLinkedinLu[] | null> {
  const cx = await deps.connexion(userId);
  const marques = (cx?.marques ?? []).filter((m) => m.projectId === projectId);
  if (!cx || !marques.length) return null;
  const debut = new Date(maintenant.getTime() - PERIODE_LUE_MS);
  return Promise.all(marques.map(async (m) => {
    const s = await deps.stats({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId: m.blogId }, debut, maintenant)
      .catch(() => ({ ok: false as const, raison: "erreur" as const }));
    return {
      blogId: m.blogId, nom: m.nom,
      statut: s.ok ? "ok" as const : s.raison === "erreur" ? "illisible" as const : "absent" as const,
      posts: s.ok ? s.posts : [],
    };
  }));
}
