// L'édito : le tour des magazines. Un titre en panne n'arrête pas les autres et se nomme à l'écran ;
// tous en panne, c'est le réseau : l'étape échoue et sera retentée.
import type { Magazine } from "@shared/edition";
import { lireFlux, lireUne, type ArticleLu } from "./flux";
import { cleAdresse, garderRecents } from "./regrouper";

export interface DepsTour {
  telecharger(url: string): Promise<string>;
  instagram(profil: string, magazine: string): Promise<ArticleLu[]>;
  /** Les titres récents d'un site, vus par la recherche. */
  rechercher(m: Magazine): Promise<ArticleLu[]>;
}

export const ARTICLES_PAR_TITRE = 60;

/** Exécute `fn` sur chaque élément, `n` à la fois au plus. L'ordre des résultats est celui des éléments. */
export async function aPlusieurs<T, R>(elements: T[], n: number, fn: (e: T) => Promise<R>): Promise<R[]> {
  const sortie: R[] = new Array(elements.length);
  let suivant = 0;
  await Promise.all(Array.from({ length: Math.min(n, elements.length) }, async () => {
    while (suivant < elements.length) { const i = suivant++; sortie[i] = await fn(elements[i]); }
  }));
  return sortie;
}

export const lireMagazine = async (d: DepsTour, m: Magazine): Promise<ArticleLu[]> =>
  m.type === "instagram" ? d.instagram(m.url, m.nom)
    : m.type === "recherche" ? d.rechercher(m)
    : m.type === "une" ? lireUne(await d.telecharger(m.url), m.url, m.nom)
      : lireFlux(await d.telecharger(m.url), m.nom);

/** 48 heures ; 72 le lundi, pour rattraper le week-end. */
export const fenetreHeures = (jour: string): number => (new Date(`${jour}T12:00:00Z`).getUTCDay() === 1 ? 72 : 48);

export async function faireLeTour(
  d: DepsTour, magazines: Magazine[], jour: string, maintenant: Date, dejaVus: ReadonlySet<string> = new Set(),
): Promise<{ articles: ArticleLu[]; muets: string[]; sansDate: string[] }> {
  const actifs = magazines.filter((m) => m.actif);
  const muets: string[] = [];
  const lus = await aPlusieurs(actifs, 8, async (m) => {
    try {
      const l = await lireMagazine(d, m);
      // Un titre très bavard (200 communiqués par jour) ne doit pas noyer les autres.
      if (l.length) return garderRecents(l, maintenant, fenetreHeures(jour)).slice(0, ARTICLES_PAR_TITRE);
    } catch (e: any) {
      console.warn(`[edition] ${m.nom} :`, e?.message ?? e);
    }
    muets.push(m.nom);
    return [];
  });
  if (actifs.length && muets.length === actifs.length) throw new Error("aucun magazine n'a répondu");
  const recents = lus.flat();
  // Une page d'accueil ne date pas ses articles : ce qui y était déjà au passage précédent n'est pas neuf.
  const sansDate = recents.filter((a) => !a.date).map((a) => cleAdresse(a.url));
  return { articles: recents.filter((a) => a.date || !dejaVus.has(cleAdresse(a.url))), muets: muets.sort(), sansDate };
}
