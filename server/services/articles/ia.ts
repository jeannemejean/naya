/** Chantier D : la consigne de l'article de la semaine et sa lecture (PUR). */
import { extraireJson } from "../prospection-qualify-call";
import type { Tic } from "./tics";

export const MOTS_MIN = 1200;
export const MOTS_MAX = 2000;
const MOTS_PLANCHER = 300;

const INTERDITS = `Ce que tu n'écris JAMAIS (ce sont des tics d'IA que l'autrice déteste) :
- les énumérations en trois points : pas de listes de trois puces, pas de « X, Y et Z » en cascade ;
- les « ce n'est pas…, c'est… », « ce n'était pas…, c'était… », « pas seulement…, mais… » et toutes leurs variantes ;
- les questions rhétoriques à la suite ;
- les chutes en formule (« En somme », « Au final », « En définitive », « En conclusion ») ;
- le jargon de magazine et les phrases qu'on pourrait signer à la place de n'importe qui.`;

export function promptArticle(a: { script: string; legende: string; raison?: string | null }): string {
  return `Écris un article long pour la newsletter de l'autrice (Substack), repris ensuite tel quel en article LinkedIn sur son profil. Il est signé d'elle, dans sa voix.

POUR QUI : les directrices communication et marketing des marques lifestyle, mode et beauté. En refermant l'article, la lectrice doit se dire qu'elle est face à quelqu'un qui connaît son secteur mieux qu'elle, dont le regard lui plaît, et qui peut apporter de vraies solutions à ses problèmes.

LE POINT DE DÉPART : un Reel que l'autrice a tourné. L'article part de son idée et VA PLUS LOIN, ce n'est jamais le script remis à l'écrit :
- des exemples de marques précis et nommés ;
- la référence ou le concept du Reel, développé ;
- ce que ça change concrètement pour une directrice communication ou marketing ;
- une solution réelle, applicable.

Une marque citée l'est seulement pour la complimenter (ce qu'on y voit, comment on l'aurait prolongée) : aucune critique, aucun pitch, aucune prospection déguisée.

SCRIPT DU REEL
${a.script.slice(0, 8000)}

LÉGENDE DU REEL
${a.legende.slice(0, 1000)}
${a.raison ? `\nPOURQUOI CE REEL : ${a.raison}\n` : ""}
FORME : entre 1 200 et 2 000 mots. Intertitres en Markdown (##), paragraphes courts, une voix parlée et précise. Deux titres possibles, différents, et un sous-titre d'une phrase.

${INTERDITS}

Réponds en JSON strict, sans texte autour :
{"titres":["…","…"],"sousTitre":"…","corps":"…markdown…"}`;
}

export function promptReecriture(corps: string, tics: Tic[]): string {
  return `Voici un article. Réécris UNIQUEMENT les passages listés : ce sont des tics d'écriture à faire disparaître. Garde tout le reste mot pour mot, la voix et la longueur.

PASSAGES À RÉÉCRIRE
${tics.map((t) => `- [${t.code}] « ${t.extrait} »`).join("\n") || "- (aucun)"}

${INTERDITS}

ARTICLE
${corps}

Réponds en JSON strict, sans texte autour, avec les mêmes titres et sous-titre que tu proposerais :
{"titres":["…","…"],"sousTitre":"…","corps":"…markdown…"}`;
}

export function lireArticle(brut: string): { titres: [string, string]; sousTitre: string; corps: string } | null {
  const j: any = extraireJson(brut);
  if (!j || typeof j !== "object") return null;
  const titres = Array.isArray(j.titres) ? j.titres.map((t: unknown) => (typeof t === "string" ? t.trim() : "")).filter(Boolean) : [];
  const corps = typeof j.corps === "string" ? j.corps.trim() : "";
  if (titres.length !== 2 || corps.split(/\s+/).length < MOTS_PLANCHER) return null;
  return { titres: [titres[0], titres[1]], sousTitre: typeof j.sousTitre === "string" ? j.sousTitre.trim() : "", corps };
}
