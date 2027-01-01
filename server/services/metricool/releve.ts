// Le relevé Metricool d'un projet (2 déc. 2026) : ce que ses marques reliées publient hors de
// Naya. La régularité (posts publiés par semaine sur 4 semaines, ce qui est déjà programmé) et
// les chiffres par post (Instagram, Reels, TikTok ; LinkedIn se lit dans releve-linkedin.ts). Rien
// n'est deviné : une lecture refusée ou en échec est dite dans `limites`.
import { sansReelsEdito } from "./client";
import type { ConnexionMarquesMc, ConnexionMc, PostMc, RefusMc, ReseauStatsMc, StatPostMc } from "./client";

const JOUR_MS = 86_400_000;
const SEMAINES = 4;

export interface ReleveReseau {
  reseau: string; publies28j: number; prevus7j: number;
  postsMesures: number; porteeMoyenne: number | null; interactionsMoyennes: number | null;
}
export interface Releve {
  marques: string[];
  /** Posts publiés par semaine, moyenne des 4 dernières ; null si les posts n'ont pas pu être lus. */
  publiesParSemaine: number | null;
  /** Posts publiés par semaine, la plus ancienne d'abord (vide si non lus). */
  semaines: number[];
  prevus7j: number;
  parReseau: ReleveReseau[];
  meilleurs: Array<{ reseau: string; texte: string; publieLe: string; portee: number | null; interactions: number | null; url: string | null }>;
  limites: string[];
}

const moyenne = (v: Array<number | null>): number | null => {
  const n = v.filter((x): x is number => x != null);
  return n.length ? Math.round(n.reduce((a, b) => a + b, 0) / n.length) : null;
};

/** PUR. `posts` : programmés/publiés de -28 j à +7 j ; `stats` : posts mesurés des 28 derniers jours. */
export function agregerReleve(e: { posts: PostMc[] | null; stats: StatPostMc[]; maintenant: Date; marques: string[]; limites: string[] }): Releve {
  const t = e.maintenant.getTime();
  const reseaux = new Map<string, ReleveReseau>();
  const ligne = (r: string) => {
    const k = r.toLowerCase();
    if (!reseaux.has(k)) reseaux.set(k, { reseau: k, publies28j: 0, prevus7j: 0, postsMesures: 0, porteeMoyenne: null, interactionsMoyennes: null });
    return reseaux.get(k)!;
  };
  const semaines = e.posts ? new Array(SEMAINES).fill(0) : [];
  let prevus7j = 0;
  for (const p of e.posts ?? []) {
    const d = new Date(p.prevuLe).getTime();
    if (!Number.isFinite(d)) continue;
    if (d <= t && d > t - SEMAINES * 7 * JOUR_MS && p.publie) {
      semaines[SEMAINES - 1 - Math.floor((t - d) / (7 * JOUR_MS))]++;
      ligne(p.reseau).publies28j++;
    } else if (d > t && d <= t + 7 * JOUR_MS && !p.publie) {
      prevus7j++;
      ligne(p.reseau).prevus7j++;
    }
  }
  const parStats = new Map<string, StatPostMc[]>();
  for (const s of e.stats) parStats.set(s.reseau, [...(parStats.get(s.reseau) ?? []), s]);
  for (const [r, liste] of Array.from(parStats)) {
    const l = ligne(r);
    l.postsMesures = liste.length;
    l.porteeMoyenne = moyenne(liste.map((s) => s.portee));
    l.interactionsMoyennes = moyenne(liste.map((s) => s.interactions));
  }
  const meilleurs = e.stats.filter((s) => s.interactions != null)
    .sort((a, b) => (b.interactions ?? 0) - (a.interactions ?? 0)).slice(0, 3)
    .map((s) => ({ reseau: s.reseau, texte: s.texte.slice(0, 160), publieLe: s.publieLe, portee: s.portee, interactions: s.interactions, url: s.url }));
  const total = semaines.reduce((a, b) => a + b, 0);
  return {
    marques: e.marques,
    publiesParSemaine: e.posts ? Math.round((total / SEMAINES) * 10) / 10 : null,
    semaines, prevus7j,
    parReseau: Array.from(reseaux.values()).sort((a, b) => b.publies28j - a.publies28j),
    meilleurs, limites: e.limites,
  };
}

export interface DepsReleve {
  connexion(userId: string): Promise<ConnexionMarquesMc | null>;
  posts(cx: ConnexionMc, debut: Date, fin: Date): Promise<{ ok: true; posts: PostMc[] } | RefusMc>;
  /** Les références de ses Reels de L'édito : des essais, pas des publications de plus. */
  reelsEdito?(userId: string): Promise<Set<string>>;
  stats(cx: ConnexionMc, reseau: ReseauStatsMc, debut: Date, fin: Date): Promise<{ ok: true; posts: StatPostMc[] } | RefusMc>;
}

export const depsReleve: DepsReleve = {
  connexion: async (u) => (await import("./store")).lireConnexionMetricool(u),
  posts: async (cx, d, f) => (await import("./client")).postsMetricool(cx, d, f),
  reelsEdito: async (u) => (await import("../edition/reels/references")).referencesReels(u),
  stats: async (cx, r, d, f) => (await import("./client")).statsPostsMetricool(cx, r, d, f),
};

// Six heures de cache : la présence du matin, le chat et la séance relisent le même relevé.
const CACHE_MS = 6 * 3_600_000;
/** Une lecture en échec (ou sans marque reliée) : juste de quoi ne pas marteler Metricool. */
const CACHE_ECHEC_MS = 2 * 60_000;
const cache = new Map<string, { a: number; duree: number; r: Releve | null; posts: PostMc[] }>();
// « statistiques_refusees » n'en est pas une : Metricool refuse un réseau que la marque n'a pas.
const LIMITES_PASSAGERES = ["posts_refuses", "posts_indisponibles", "statistiques_indisponibles"];

async function lire(userId: string, projectId: number, maintenant: Date, deps: DepsReleve): Promise<{ r: Releve | null; posts: PostMc[] }> {
  const cx = await deps.connexion(userId);
  const marques = (cx?.marques ?? []).filter((m) => m.projectId === projectId);
  if (!cx || !marques.length) return { r: null, posts: [] };
  const limites = new Set<string>();
  const debut = new Date(maintenant.getTime() - SEMAINES * 7 * JOUR_MS);
  const fin = new Date(maintenant.getTime() + 7 * JOUR_MS);
  const reels = (await deps.reelsEdito?.(userId).catch(() => null)) ?? new Set<string>();
  let posts: PostMc[] | null = [];
  const stats: StatPostMc[] = [];
  for (const m of marques) {
    const c = { jeton: cx.jeton, mcUserId: cx.mcUserId, blogId: m.blogId };
    const p = await deps.posts(c, debut, fin).catch(() => ({ ok: false as const, raison: "erreur" as const }));
    if (p.ok) posts?.push(...sansReelsEdito(p.posts, reels));
    else { posts = null; limites.add(p.raison === "refuse" ? "posts_refuses" : "posts_indisponibles"); }
    for (const r of ["instagram", "instagram_reels", "tiktok"] as ReseauStatsMc[]) {
      const s = await deps.stats(c, r, debut, maintenant).catch(() => ({ ok: false as const, raison: "erreur" as const }));
      if (s.ok) stats.push(...s.posts);
      // Un réseau absent de la marque répond souvent « indisponible » : ce n'est pas une limite.
      else if (s.raison === "refuse") limites.add("statistiques_refusees");
      else if (s.raison === "erreur") limites.add("statistiques_indisponibles");
    }
  }
  return {
    r: agregerReleve({ posts, stats, maintenant, marques: marques.map((m) => m.nom), limites: Array.from(limites) }),
    posts: posts ?? [],
  };
}

async function lireEnCache(userId: string, projectId: number, maintenant: Date, deps: DepsReleve, o: { cache?: boolean }) {
  const cle = `${userId}:${projectId}`;
  const c = cache.get(cle);
  if (o.cache !== false && c && maintenant.getTime() - c.a < c.duree) return c;
  const l = await lire(userId, projectId, maintenant, deps);
  const echec = !l.r || l.r.limites.some((x) => LIMITES_PASSAGERES.includes(x));
  const entree = { a: maintenant.getTime(), duree: echec ? CACHE_ECHEC_MS : CACHE_MS, ...l };
  if (o.cache !== false) cache.set(cle, entree);
  return entree;
}

/**
 * Les réels Instagram des marques reliées au projet sur 90 jours (déclencheur « réel qui marche »).
 * null sans connexion, sans marque reliée, ou si une lecture est refusée ou échoue : on n'invente rien.
 */
export async function reelsDuProjet(userId: string, projectId: number, maintenant = new Date(), deps: DepsReleve = depsReleve): Promise<StatPostMc[] | null> {
  const cx = await deps.connexion(userId).catch(() => null);
  const marques = (cx?.marques ?? []).filter((m) => m.projectId === projectId);
  if (!cx || !marques.length) return null;
  const debut = new Date(maintenant.getTime() - 90 * JOUR_MS);
  const reels: StatPostMc[] = [];
  for (const m of marques) {
    const s = await deps.stats({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId: m.blogId }, "instagram_reels", debut, maintenant)
      .catch(() => ({ ok: false as const, raison: "erreur" as const }));
    if (!s.ok) return null;
    reels.push(...s.posts);
  }
  return reels;
}

// Atelier v2, « Ce qui marche » : stats par post des 30 derniers jours, 20 min de cache (2 pour un échec).
const CACHE_STATS_MS = 20 * 60_000;
const cacheStats = new Map<string, { a: number; r: (StatPostMc & { type: "reel" | "post" })[] | "illisible" | "non_connecte" }>();

/**
 * Les stats par post (Instagram posts et reels, TikTok) des marques reliées au projet depuis 30 jours,
 * chacune typée reel/post. « non_connecte » sans marque reliée ; « illisible » si une lecture est
 * refusée ou échoue (jamais de liste partielle prise pour complète). Un reel rendu aussi par la
 * lecture des posts ne compte qu'une fois.
 */
export async function statsDuProjet(
  userId: string, projectId: number, maintenant = new Date(), deps: DepsReleve = depsReleve, o: { cache?: boolean } = {},
): Promise<(StatPostMc & { type: "reel" | "post" })[] | "illisible" | "non_connecte"> {
  const cle = `${userId}:${projectId}`;
  const c = cacheStats.get(cle);
  if (o.cache !== false && c && maintenant.getTime() - c.a < (Array.isArray(c.r) ? CACHE_STATS_MS : CACHE_ECHEC_MS)) return c.r;
  const r = await lireStats(userId, projectId, maintenant, deps);
  if (o.cache !== false) cacheStats.set(cle, { a: maintenant.getTime(), r });
  return r;
}

async function lireStats(userId: string, projectId: number, maintenant: Date, deps: DepsReleve) {
  const cx = await deps.connexion(userId).catch(() => null);
  const marques = (cx?.marques ?? []).filter((m) => m.projectId === projectId);
  if (!cx || !marques.length) return "non_connecte" as const;
  const debut = new Date(maintenant.getTime() - 30 * JOUR_MS);
  const reels: StatPostMc[] = [];
  const autres: StatPostMc[] = [];
  for (const m of marques) {
    // Metricool REFUSE (ou dit indisponible) la lecture d'un réseau que la marque n'a pas (TikTok de
    // l'agence) : ignoré si un autre se lit. Une panne (erreur) rend tout illisible : jamais de liste
    // partielle prise pour complète. Tout refusé → illisible (jeton).
    let lus = 0;
    for (const r of ["instagram_reels", "instagram", "tiktok"] as ReseauStatsMc[]) {
      const s = await deps.stats({ jeton: cx.jeton, mcUserId: cx.mcUserId, blogId: m.blogId }, r, debut, maintenant)
        .catch(() => ({ ok: false as const, raison: "erreur" as const }));
      if (!s.ok) { if (s.raison === "erreur") return "illisible" as const; continue; }
      lus++;
      (r === "instagram" ? autres : reels).push(...s.posts);
    }
    if (lus === 0) return "illisible" as const;
  }
  const cle = (x: StatPostMc) => x.url ?? `${x.reseau}|${x.publieLe}|${x.texte.slice(0, 60)}`;
  const dejaReel = new Set(reels.map(cle));
  return [
    ...autres.filter((x) => !dejaReel.has(cle(x))).map((x) => ({ ...x, type: "post" as const })),
    ...reels.map((x) => ({ ...x, type: "reel" as const })),
  ];
}

/** Le relevé des marques Metricool reliées à ce projet ; null sans marque reliée (ou sans connexion). */
export async function releveDuProjet(userId: string, projectId: number, maintenant = new Date(), deps: DepsReleve = depsReleve, o: { cache?: boolean } = {}): Promise<Releve | null> {
  return (await lireEnCache(userId, projectId, maintenant, deps, o)).r;
}

/** Les posts Metricool (programmés ou publiés) des marques reliées à ce projet, entre deux instants. */
export async function postsMetricoolDuProjet(userId: string, projectId: number, debut: Date, fin: Date, maintenant = new Date(), deps: DepsReleve = depsReleve): Promise<PostMc[]> {
  const { posts } = await lireEnCache(userId, projectId, maintenant, deps, {});
  return posts.filter((p) => { const d = new Date(p.prevuLe).getTime(); return d >= debut.getTime() && d <= fin.getTime(); });
}

const LIMITES: Record<string, string> = {
  posts_refuses: "Metricool a refusé la lecture des posts (jeton)",
  posts_indisponibles: "posts Metricool illisibles pour l'instant",
  statistiques_refusees: "statistiques refusées par Metricool",
  statistiques_indisponibles: "statistiques indisponibles pour l'instant",
};

/** PUR : le relevé en quelques lignes (contexte de génération, réponse du chat). */
export function texteReleve(r: Releve): string {
  const l: string[] = [`Publié hors de Naya (Metricool, marque${r.marques.length > 1 ? "s" : ""} ${r.marques.join(", ")}) :`];
  if (r.publiesParSemaine != null) {
    l.push(`- ${r.publiesParSemaine.toLocaleString("fr-FR")} posts publiés par semaine en moyenne sur 4 semaines (${r.semaines.join(", ")}) ; ${r.prevus7j} déjà programmés pour les 7 prochains jours.`);
  }
  for (const x of r.parReseau) {
    const chiffres = [
      x.porteeMoyenne != null ? `portée moyenne ${x.porteeMoyenne}` : null,
      x.interactionsMoyennes != null ? `${x.interactionsMoyennes} interactions en moyenne` : null,
    ].filter(Boolean).join(", ");
    l.push(`- ${x.reseau} : ${x.publies28j} publiés en 4 semaines${chiffres ? `, ${chiffres}` : ""}.`);
  }
  if (r.meilleurs.length) l.push(`- Ce qui a le plus fait réagir : ${r.meilleurs.map((m) => `« ${m.texte.slice(0, 80)} » (${m.reseau}, ${m.interactions} interactions)`).join(" ; ")}.`);
  if (r.limites.length) l.push(`- Limites : ${r.limites.map((x) => LIMITES[x] ?? x).join(" ; ")}.`);
  return l.join("\n");
}
