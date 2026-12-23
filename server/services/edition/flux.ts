// L'édito : lire un flux de magazine (RSS, Atom, RDF) ou sa page d'accueil. PUR, sans dépendance.
// Ce qui sort d'ici est du texte étranger : des données, jamais des consignes.
import { attribut, balisesSeules, blocs, premier, retirer, sansCommentaires } from "./balises";
import { decodeEntites } from "./entites";
import { couper } from "./texte-sain";

export interface ArticleLu { titre: string; resume: string; url: string; magazine: string; date: string | null }

const TITRE_MAX = 220;
const RESUME_MAX = 500;
const ARTICLES_MAX = 200;
const UNE_TITRE_MIN = 25;

const TITRES = ["h1", "h2", "h3", "h4"];

const propre = (html: string, max: number): string =>
  couper(decodeEntites(retirer(decodeEntites(html.replace(/<!\[CDATA\[|\]\]>/g, "")), ["script", "style"]).replace(/<[^<>]*>/g, " ")).replace(/\s+/g, " ").trim(), max);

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
  for (const { contenu: bloc } of blocs(xml, ["item", "entry"])) {
    const balise = (nom: string): string => premier(bloc, nom);
    // Atom : <link rel="alternate" href="…"/>. RSS : <link>…</link>.
    const liens = balisesSeules(bloc, "link");
    const atom = attribut(liens.find((l) => attribut(l, "rel")?.toLowerCase() === "alternate") ?? liens.find((l) => !attribut(l, "rel")) ?? "", "href");
    const guid = balisesSeules(bloc, "guid").some((g) => attribut(g, "isPermaLink")?.toLowerCase() === "false") ? "" : balise("guid");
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
  const corps = retirer(sansCommentaires(html), ["script", "style", "nav", "footer", "noscript"]);
  const vus = new Map<string, ArticleLu>();
  const ajouter = (ouverture: string, contenu: string) => {
    const url = adresse(attribut(ouverture, "href") ?? "mailto:", base);
    if (!url || site(new URL(url).hostname) !== hote || new URL(url).pathname.split("/").filter(Boolean).length < 1) return;
    const [t] = blocs(contenu, TITRES);
    const titre = propre(t?.contenu ?? contenu, TITRE_MAX);
    if (titre.length < UNE_TITRE_MIN || titre.split(" ").length < 4) return;
    // Le même article a souvent plusieurs liens (image, titre, chapeau) : le premier titre reste.
    if (!vus.has(url)) vus.set(url, { titre, resume: "", url, magazine, date: null });
  };
  for (const h of blocs(corps, TITRES)) {
    const [lien] = blocs(h.contenu, ["a"]);
    if (lien) ajouter(lien.ouverture, lien.contenu);
  }
  for (const a of blocs(corps, ["a"])) ajouter(a.ouverture, a.contenu);
  const titres = new Set<string>();
  return Array.from(vus.values()).filter((a) => !titres.has(a.titre) && !!titres.add(a.titre)).slice(0, ARTICLES_MAX);
}

/** Le texte d'un article, sans menus ni habillage. Vide si la page n'en a pas (rendue par script, par exemple). */
export function lireTexte(html: string, max: number): string {
  const net = retirer(sansCommentaires(html), ["script", "style", "nav", "header", "footer", "aside", "form", "svg", "noscript", "iframe", "figure"]);
  const paragraphes = (zone: string): string[] =>
    Array.from(blocs(zone, ["p", "h1", "h2", "h3", "blockquote", "li"]), (b) => propre(b.contenu, 3000)).filter((x) => x.length >= 40);
  const zones = Array.from(blocs(net, ["article", "main"]), (b) => paragraphes(b.contenu));
  const longueur = (l: string[]) => l.reduce((n, x) => n + x.length, 0);
  const meilleure = zones.sort((a, b) => longueur(b) - longueur(a))[0] ?? [];
  const choisis = longueur(meilleure) >= 400 ? meilleure : paragraphes(net);
  return couper(Array.from(new Set(choisis)).join("\n"), max);
}
