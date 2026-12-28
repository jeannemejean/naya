// Atelier v2 (spec 2026-12-06-atelier-board, objectif 4) : « Ce qui marche » sur 30 jours.
// PUR, sans IA : des constats CALCULÉS sur les stats par post Metricool, rapprochées des posts de
// Naya pour connaître format, pilier et essai. Un constat n'apparaît que sur ≥ 3 posts et un écart
// net (×1,5 ou ×0,5 de la moyenne du projet) ; au plus 2 ✓ et 2 ✕.
import type { StatPostMc } from "../metricool/client";

export type StatType = StatPostMc & { type: "reel" | "post" };
export type PostNaya = { id: number; platform: string; postFormat: string | null; pillar: string | null; essaiId: number | null; scheduledFor: string; /** Son jour prévu, s'il a été publié un autre jour. */ prevuLe?: string; body: string };
export type Mesure = { reseau: string; format: string; pilier: string | null; essaiId: number | null; engagement: number; publieLe: string };
export type GroupeConstat = { dimension: "format" | "pilier" | "reseau" | "essai"; valeur: string };
export type Constat = {
  cle: string; sens: "suivre" | "eviter"; groupe: GroupeConstat; n: number; engagement: number; moyenne: number;
  comparaison: { libelle: string; engagement: number } | null;
};
export type EtatCeQuiMarche =
  | { statut: "ok"; mesures: number; constats: Constat[] }
  | { statut: "pas_assez"; mesures: number }
  /** Assez de posts mesurés, mais aucun groupe ne s'écarte nettement de la moyenne. */
  | { statut: "rien_de_net"; mesures: number }
  | { statut: "illisible" }
  | { statut: "non_connecte" };

export const MIN_POSTS = 3;
export const SEUIL_HAUT = 1.5;
export const SEUIL_BAS = 0.5;
const MAX_PAR_SENS = 2;
const LONGUEUR = 40;
const MIN_COMMUN = 15;

const jourParis = (iso: string) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date(iso));

export function normaliserDebut(texte: string): string {
  return texte.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim().slice(0, LONGUEUR).trim();
}

/** Deux débuts de texte désignent le même post : l'un prolonge l'autre, sur au moins 15 caractères. */
const memeTexte = (a: string, b: string) => {
  const [court, long] = a.length <= b.length ? [a, b] : [b, a];
  return court.length >= MIN_COMMUN && long.startsWith(court);
};

const FORMATS: Record<string, string> = {
  carousel: "carrousel", reel: "reel", short: "reel", feed_video: "reel", feed_image: "image", text: "texte", story: "story",
};
const reseauDe = (platform: string) => (platform.toLowerCase().startsWith("instagram") ? "instagram" : platform.toLowerCase());

/** Pour chaque stat, le post de Naya qui lui correspond : même réseau, même jour, même début de texte. */
export function retrouveur(posts: PostNaya[]): (s: { reseau: string; publieLe: string; texte: string }) => PostNaya | undefined {
  // Un post publié à la main est daté du moment où il a été coché : son jour prévu compte aussi.
  const naya = posts.map((p) => ({ p, jours: [p.scheduledFor, p.prevuLe ?? p.scheduledFor].map(jourParis), reseau: reseauDe(p.platform), debut: normaliserDebut(p.body) }));
  return (s) => {
    const jour = jourParis(s.publieLe);
    const debut = normaliserDebut(s.texte);
    return naya.find((n) => n.jours.includes(jour) && n.reseau === s.reseau && memeTexte(n.debut, debut))?.p;
  };
}

export function rapprocher(stats: StatType[], posts: PostNaya[]): Mesure[] {
  const retrouver = retrouveur(posts);
  const mesures: Mesure[] = [];
  for (const s of stats) {
    if (!s.portee || s.interactions == null) continue;
    const jour = jourParis(s.publieLe);
    const trouve = retrouver(s);
    mesures.push({
      reseau: s.reseau,
      format: trouve ? FORMATS[trouve.postFormat ?? ""] ?? s.type : s.type,
      pilier: trouve?.pillar ?? null,
      essaiId: trouve?.essaiId ?? null,
      engagement: s.interactions / s.portee,
      publieLe: jour,
    });
  }
  return mesures;
}

const moyenneDe = (ms: Mesure[]) => ms.reduce((a, x) => a + x.engagement, 0) / ms.length;

function groupes(mesures: Mesure[]): { groupe: GroupeConstat; membres: Mesure[] }[] {
  const dims: [GroupeConstat["dimension"], (m: Mesure) => string | null][] = [
    ["format", (m) => m.format], ["pilier", (m) => m.pilier], ["reseau", (m) => m.reseau], ["essai", (m) => (m.essaiId != null ? String(m.essaiId) : null)],
  ];
  const sortie: { groupe: GroupeConstat; membres: Mesure[] }[] = [];
  const signatures = new Set<string>();
  for (const [dimension, cle] of dims) {
    const parValeur = new Map<string, Mesure[]>();
    for (const m of mesures) {
      const v = cle(m);
      if (v != null) parValeur.set(v, [...(parValeur.get(v) ?? []), m]);
    }
    for (const [valeur, membres] of Array.from(parValeur.entries())) {
      // Le même ensemble de posts sous deux noms (format et pilier confondus) : un seul constat.
      const signature = membres.map((m) => mesures.indexOf(m)).sort((a, b) => a - b).join(",");
      if (signatures.has(signature)) continue;
      signatures.add(signature);
      sortie.push({ groupe: { dimension, valeur }, membres });
    }
  }
  return sortie;
}

/**
 * `dejaRetenu` : un constat dont la règle est déjà retenue laisse sa place au suivant. `sansPlafond` :
 * tous les constats, pour retrouver celui sur lequel l'utilisatrice vient de cliquer.
 */
export type OptionsConstats = { dejaRetenu?: (c: Constat) => boolean; sansPlafond?: boolean };

export function constats(mesures: Mesure[], masques: Record<string, string>, aujourdhui: string, options: OptionsConstats = {}): Constat[] {
  if (mesures.length === 0) return [];
  const moyenne = moyenneDe(mesures);
  if (moyenne <= 0) return [];
  const tous = groupes(mesures);
  const formats = tous.filter((g) => g.groupe.dimension === "format" && g.membres.length >= MIN_POSTS);
  const candidats: (Constat & { ratio: number })[] = [];
  for (const { groupe, membres } of tous) {
    if (membres.length < MIN_POSTS || membres.length === mesures.length) continue;
    const engagement = moyenneDe(membres);
    const ratio = engagement / moyenne;
    const sens = ratio >= SEUIL_HAUT ? "suivre" : ratio <= SEUIL_BAS ? "eviter" : null;
    if (!sens) continue;
    const cle = `${groupe.dimension}:${groupe.valeur}:${sens}`;
    if ((masques[cle] ?? "") >= aujourdhui) continue;
    let comparaison: Constat["comparaison"] = null;
    if (groupe.dimension === "format") {
      const autre = formats.filter((f) => f.groupe.valeur !== groupe.valeur).sort((a, b) => b.membres.length - a.membres.length)[0];
      if (autre) comparaison = { libelle: autre.groupe.valeur, engagement: moyenneDe(autre.membres) };
    }
    const constat: Constat = { cle, sens, groupe, n: membres.length, engagement, moyenne, comparaison };
    if (options.dejaRetenu?.(constat)) continue;
    candidats.push({ ...constat, ratio });
  }
  const max = options.sansPlafond ? candidats.length : MAX_PAR_SENS;
  const suivre = candidats.filter((c) => c.sens === "suivre").sort((a, b) => b.ratio - a.ratio).slice(0, max);
  const eviter = candidats.filter((c) => c.sens === "eviter").sort((a, b) => a.ratio - b.ratio).slice(0, max);
  return [...suivre, ...eviter].map(({ ratio: _r, ...c }) => c);
}

export function etatCeQuiMarche(
  stats: StatType[] | "illisible" | "non_connecte", posts: PostNaya[], masques: Record<string, string>, aujourdhui: string,
  options: OptionsConstats = {},
): EtatCeQuiMarche {
  if (stats === "illisible" || stats === "non_connecte") return { statut: stats };
  const mesures = rapprocher(stats, posts);
  const liste = constats(mesures, masques, aujourdhui, options);
  if (liste.length) return { statut: "ok", mesures: mesures.length, constats: liste };
  // Moins de 2 groupes possibles de 3 posts : trop peu pour comparer ; sinon, rien de net.
  return mesures.length >= 2 * MIN_POSTS ? { statut: "rien_de_net", mesures: mesures.length } : { statut: "pas_assez", mesures: mesures.length };
}
