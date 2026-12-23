// L'édito : lire un flux de magazine (RSS, Atom, RDF) ou sa page d'accueil. PUR, sans dépendance.
// Ce qui sort d'ici est du texte étranger : des données, jamais des consignes.
import { decodeEntites } from "./entites";

export interface ArticleLu { titre: string; resume: string; url: string; magazine: string; date: string | null }

const TITRE_MAX = 220;
const RESUME_MAX = 500;
const ARTICLES_MAX = 200;
const UNE_TITRE_MIN = 25;

const propre = (html: string, max: number): string =>
  decodeEntites(decodeEntites(html.replace(/<!\[CDATA\[|\]\]>/g, "")).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]*>/g, " "))
    .replace(/\s+/g, " ").trim().slice(0, max);

/** Adresse absolue http(s), sans ancre ; sinon null. */
export function adresse(brut: string, base?: string): string | null {
  try {
    const u = new URL(decodeEntites(brut.replace(/<!\[CDATA\[|\]\]>/g, "")).trim(), base);
    if (u.protocol !== "https:" && u.protocol !== "http:") return null;
    u.hash = "";
    return u.toString();
  } catch {
    return null;
  }
}

/** Une date lisible et plausible. Datée de plus d'un jour dans le futur : on ne la croit pas. */
export function lireDate(brut: string, maintenant: Date = new Date()): string | null {
  const t = Date.parse(propre(brut, 80));
  if (Number.isNaN(t) || t > maintenant.getTime() + 86_400_000 || t < Date.UTC(2000, 0, 1)) return null;
  return new Date(t).toISOString();
}

export function lireFlux(xml: string, magazine: string, maintenant: Date = new Date()): ArticleLu[] {
  const articles: ArticleLu[] = [];
  for (const [bloc] of xml.matchAll(/<(item|entry)(?=[\s>])[\s\S]*?<\/\1>/gi)) {
    const balise = (nom: string): string => bloc.match(new RegExp(`<${nom}(?:\\s[^>]*)?>([\\s\\S]*?)</${nom}>`, "i"))?.[1] ?? "";
    // Atom : <link rel="alternate" href="…"/>. RSS : <link>…</link>.
    const liens = Array.from(bloc.matchAll(/<link\s[^>]*>/gi), (m) => m[0]);
    const atom = (liens.find((l) => /rel=["']alternate["']/i.test(l)) ?? liens.find((l) => !/\brel=/i.test(l)))?.match(/href=["']([^"']+)["']/i)?.[1];
    const guid = /<guid[^>]*isPermaLink=["']false["']/i.test(bloc) ? "" : balise("guid");
    const url = [balise("link"), atom ?? "", guid].map((l) => (l.trim() ? adresse(l) : null)).find(Boolean);
    const titre = propre(balise("title"), TITRE_MAX);
    if (!url || !titre) continue;
    articles.push({
      titre, url, magazine,
      resume: propre(balise("description") || balise("summary") || balise("content"), RESUME_MAX),
      date: lireDate(balise("pubDate") || balise("dc:date") || balise("published") || balise("updated"), maintenant),
    });
    if (articles.length >= ARTICLES_MAX) break;
  }
  return articles;
}

/** Une page d'accueil : les liens du même site dont le texte ressemble à un titre d'article. Sans date. */
export function lireUne(html: string, base: string, magazine: string): ArticleLu[] {
  const site = (h: string) => h.replace(/^www\./, "");
  const hote = site(new URL(base).hostname);
  const corps = html.replace(/<(script|style|nav|footer|noscript)\b[\s\S]*?<\/\1>/gi, " ");
  const vus = new Map<string, ArticleLu>();
  const ajouter = (href: string, contenu: string) => {
    const url = adresse(href, base);
    if (!url || site(new URL(url).hostname) !== hote || new URL(url).pathname.split("/").filter(Boolean).length < 1) return;
    const titre = propre(contenu.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i)?.[1] ?? contenu, TITRE_MAX);
    if (titre.length < UNE_TITRE_MIN || titre.split(" ").length < 4) return;
    // Le même article a souvent plusieurs liens (image, titre, chapeau) : le premier titre reste.
    if (!vus.has(url)) vus.set(url, { titre, resume: "", url, magazine, date: null });
  };
  for (const m of corps.matchAll(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/gi)) {
    const lien = m[1].match(/<a\s[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/i);
    if (lien) ajouter(lien[1], lien[2]);
  }
  for (const m of corps.matchAll(/<a\s[^>]*?href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) ajouter(m[1], m[2]);
  const titres = new Set<string>();
  return Array.from(vus.values()).filter((a) => !titres.has(a.titre) && !!titres.add(a.titre)).slice(0, ARTICLES_MAX);
}

/** Le texte d'un article, sans menus ni habillage. Vide si la page n'en a pas (rendue par script, par exemple). */
export function lireTexte(html: string, max: number): string {
  const net = html.replace(/<!--[\s\S]*?-->/g, " ").replace(/<(script|style|nav|header|footer|aside|form|svg|noscript|iframe|figure)\b[\s\S]*?<\/\1>/gi, " ");
  const paragraphes = (zone: string): string[] =>
    Array.from(zone.matchAll(/<(p|h[1-3]|blockquote|li)\b[^>]*>([\s\S]*?)<\/\1>/gi), (m) => propre(m[2], 3000)).filter((x) => x.length >= 40);
  const zones = Array.from(net.matchAll(/<(article|main)\b[^>]*>([\s\S]*?)<\/\1>/gi), (m) => paragraphes(m[2]));
  const longueur = (l: string[]) => l.reduce((n, x) => n + x.length, 0);
  const meilleure = zones.sort((a, b) => longueur(b) - longueur(a))[0] ?? [];
  const choisis = longueur(meilleure) >= 400 ? meilleure : paragraphes(net);
  return Array.from(new Set(choisis)).join("\n").slice(0, max);
}
