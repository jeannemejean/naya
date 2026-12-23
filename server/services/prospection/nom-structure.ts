/**
 * Le nom de la structure de l'expéditrice dans un message : « Agence JMD », jamais « JMD ». PURE.
 *
 * Un nom abrégé mettait le message « à revoir » (8 messages entre le 15 et le 23 déc. 2026) alors que
 * la correction ne demande aucun jugement : le code complète le nom, et ne laisse signalé que ce
 * qu'il faudrait deviner (« production JMD » : « de l'Agence JMD » ? « par l'Agence JMD » ?).
 */

/** Article d'un nom de structure qui en prend un (« l'Agence JMD », « la Maison X »), sinon "". */
export function articleDeStructure(nom: string | null | undefined): string {
  const premier = (nom ?? "").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const articles: Record<string, string> = { agence: "l'", atelier: "l'", maison: "la ", studio: "le ", cabinet: "le " };
  return articles[premier] ?? "";
}

// Mots génériques d'un nom de structure : seuls les autres mots (« JMD ») le désignent.
const MOTS_GENERIQUES = new Set(["agence", "studio", "maison", "atelier", "cabinet", "la", "le", "les", "de", "du", "des", "et", "l"]);
const echapper = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Le nom de la structure apparaît-il ailleurs qu'en entier, tel qu'il s'écrit ? */
export function nomAbrege(texte: string, nom: string): boolean {
  const complet = nom.trim();
  const mots = complet.split(/\s+/);
  if (mots.length < 2) return false;
  const distinctifs = mots.filter((w) => !MOTS_GENERIQUES.has(w.toLowerCase()));
  if (!distinctifs.length) return false;
  const entiers = texte.split(complet).length - 1;
  return distinctifs.some((w) => (texte.match(new RegExp(`(?<![\\p{L}\\d])${echapper(w)}(?![\\p{L}\\d])`, "giu")) || []).length > entiers);
}

/** Mots après lesquels un nom de structure prend forcément son article (« par l'Agence JMD »). */
const AVANT_ARTICLE =
  /(?:^|[^\p{L}])(?:et|ou|mais|donc|car|par|avec|pour|chez|sans|dans|sur|entre|de|à|que|où|si|quand|dont|comme|est|dirige)[ \t]$/iu;

/**
 * Complète le nom abrégé (« JMD » → « l'Agence JMD ») et rétablit sa casse. Une adresse
 * (« jmd.fr ») et une tournure ambiguë sont laissées telles quelles.
 */
export function completerNomStructure(texte: string, nom: string | null | undefined, langue: "fr" | "en"): string {
  const complet = (nom ?? "").trim();
  const article = articleDeStructure(complet);
  const [generique, ...suite] = complet.split(/\s+/);
  if (!texte || !article || !suite.length) return texte;
  const abrege = echapper(suite.join(" "));

  const casse = new RegExp(`(?<![\\p{L}\\d])${echapper(generique)}[ \\t]+${abrege}(?![\\p{L}\\d])`, "giu");
  const seul = new RegExp(`(?<![\\p{L}\\d@./_-])${abrege}(?![\\p{L}\\d@/_-]|\\.[\\p{L}\\d])`, "giu");
  const out = texte.replace(casse, complet).replace(seul, (trouve: string, position: number, tout: string) => {
    const avant = tout.slice(0, position);
    const apres = tout.slice(position + trouve.length);
    if (avant.endsWith(`${generique} `)) return trouve;
    if (langue === "en") return complet;
    if (AVANT_ARTICLE.test(avant)) return article + complet;
    // Début de phrase, ou après une virgule : sujet d'un verbe (« JMD produit »), ou signature.
    const debut = /(?:^|[.!?:;]\s+|\n\s*)$/.test(avant);
    if (!debut && !/,\s+$/.test(avant)) return trouve;
    if (!/^[ \t]+\p{Ll}/u.test(apres)) return complet;
    return (debut ? article[0].toUpperCase() + article.slice(1) : article) + complet;
  });
  // « de le Studio X », « à le Studio X » : l'article se contracte.
  return article === "le "
    ? out.replace(new RegExp(`(?<!\\p{L})(de|à) le (?=${echapper(complet)})`, "giu"), (_m, p: string) => (/^d/i.test(p) ? "du " : "au "))
    : out;
}
