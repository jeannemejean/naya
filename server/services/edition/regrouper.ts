// L'édito : des centaines d'articles aux pistes (PUR). Une piste réunit les articles qui parlent de la
// même chose ; le nombre de magazines qui en parlent est un signal, pas un critère.
import type { SourceSujet } from "@shared/edition";
import type { ArticleLu } from "./flux";
import { distinctifs } from "./memoire";

export type Origine = "magazine" | "recherche" | "anticipation";
export interface Piste { n: number; titre: string; resume: string; articles: SourceSujet[]; magazines: number; origine: Origine }

/** Seulement les articles assez récents. Sans date (une page d'accueil), l'article reste, sans date. */
export function garderRecents(articles: ArticleLu[], maintenant: Date, heures: number): ArticleLu[] {
  const limite = maintenant.getTime() - heures * 3_600_000;
  return articles.filter((a) => !a.date || Date.parse(a.date) >= limite);
}

/** La même page, quels que soient ses paramètres de suivi. */
export function cleAdresse(url: string): string {
  try {
    const u = new URL(url);
    const utiles = Array.from(u.searchParams).filter(([k]) => !/^(utm_|fbclid|gclid|mc_|ref$|source$|cmp|rss)/i.test(k)).map(([k, v]) => `${k}=${v}`).sort();
    return `${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${utiles.length ? `?${utiles.join("&")}` : ""}`.toLowerCase();
  } catch {
    return url;
  }
}

const TITRE_FREQUENT = 12; // un mot présent dans plus de 12 titres ne rapproche plus rien
const SOURCES_MAX = 6;

export function regrouper(articles: (ArticleLu & { origine?: Origine })[]): Piste[] {
  const uniques = new Map<string, ArticleLu & { origine?: Origine }>();
  for (const a of articles) {
    const cle = cleAdresse(a.url);
    const deja = uniques.get(cle);
    if (!deja || (!deja.date && a.date)) uniques.set(cle, a);
  }
  const liste = Array.from(uniques.values());
  const frequence = new Map<string, number>();
  const motsDe = liste.map((a) => distinctifs(a.titre));
  for (const l of motsDe) for (const m of l) frequence.set(m, (frequence.get(m) ?? 0) + 1);

  // Chaque article rejoint le premier groupe dont le TITRE DE TÊTE lui ressemble : comparer à toute
  // la chaîne ferait glisser un groupe d'un sujet à l'autre.
  const groupes: { tete: string[]; membres: (ArticleLu & { origine?: Origine })[] }[] = [];
  const parMot = new Map<string, number[]>();
  liste.forEach((a, i) => {
    const mots = motsDe[i].filter((m) => (frequence.get(m) ?? 0) <= TITRE_FREQUENT);
    const communs = new Map<number, number>();
    for (const m of mots) for (const g of parMot.get(m) ?? []) communs.set(g, (communs.get(g) ?? 0) + 1);
    const proche = Array.from(communs).filter(([g, n]) => n >= 2 && n >= 0.5 * Math.min(mots.length, groupes[g].tete.length)).sort((x, y) => y[1] - x[1])[0];
    if (proche) { groupes[proche[0]].membres.push(a); return; }
    const g = groupes.push({ tete: mots, membres: [a] }) - 1;
    for (const m of mots) parMot.set(m, [...(parMot.get(m) ?? []), g]);
  });

  return groupes.map((g, i) => {
    const magazines = new Set(g.membres.map((m) => m.magazine));
    const parleur = g.membres.reduce((a, b) => (b.resume.length > a.resume.length ? b : a));
    return {
      n: i + 1, titre: g.membres[0].titre, resume: parleur.resume, magazines: magazines.size,
      origine: g.membres.some((m) => m.origine === "anticipation") ? "anticipation" : g.membres.every((m) => m.origine === "recherche") ? "recherche" : "magazine",
      articles: g.membres.slice(0, SOURCES_MAX).map(({ titre, url, magazine, date }) => ({ titre, url, magazine, date })),
    };
  });
}
