// Les Reels de L'édito : ce qu'une page apporte à un dossier (PUR). Le texte, les photos de la campagne,
// les comptes Instagram et les liens. Tout vient d'inconnus : des données, jamais des consignes.
import type { ImageIa } from "../../ai/types";
import { attribut, balisesSeules, premier, retirer, sansCommentaires } from "../balises";
import { decodeEntites } from "../entites";
import { adresse, lireTexte } from "../flux";

export interface PageLue { titre: string; texte: string; images: string[]; comptes: string[]; liens: string[] }

const TEXTE_MAX = 12_000;
const IMAGES_MAX = 12;
const LIENS_MAX = 60;
/** Au-delà, l'image pèse sans rien montrer de plus à l'IA. */
const LARGEUR_MAX = 2000;
const LARGEUR_MIN = 300;
const DECOR = /logo|icon|avatar|sprite|pixel|placeholder|blank|spacer|gravatar|badge|emoji|advert|banner-ad/i;
const PAS_UN_COMPTE = new Set(["p", "reel", "reels", "tv", "explore", "stories", "accounts", "about", "share", "direct", "legal"]);

/** La plus grande version utile d'un `srcset`. Une virgule peut faire partie de l'adresse : seule une virgule suivie d'un blanc sépare. */
function plusGrande(srcset: string): string | null {
  const l = srcset.trim().split(/,\s+/).flatMap((x) => {
    const m = x.trim().match(/^(\S+)\s+(\d+)w$/);
    return m ? [{ url: m[1], l: Number(m[2]) }] : [];
  }).sort((a, b) => a.l - b.l);
  return (l.filter((x) => x.l <= LARGEUR_MAX).at(-1) ?? l[0])?.url ?? null;
}

/** La même photo en plusieurs tailles : « photo-1024x683.jpg », « photo.jpg?w=300 ». */
const clePhoto = (url: string): string => {
  const u = new URL(url);
  const nom = u.pathname.replace(/-\d{2,4}x\d{2,4}(?=\.\w+$)/, "").replace(/-scaled(?=\.\w+$)/, "").replace(/\/[wh]_[^/]+\//, "/");
  return `${u.hostname}${nom}`;
};

function photos(html: string, corps: string, url: string): string[] {
  const partage = balisesSeules(html, "meta").find((m) => /(?:property|name)=["']og:image["']/i.test(m));
  const brutes = [partage ? attribut(partage, "content") : null, ...balisesSeules(corps, "img").map((i) => {
    const largeur = Number(attribut(i, "width"));
    if (largeur && largeur < LARGEUR_MIN) return null;
    const jeu = attribut(i, "srcset") ?? attribut(i, "data-srcset");
    return (jeu && plusGrande(decodeEntites(jeu))) || [attribut(i, "data-src"), attribut(i, "data-lazy-src"), attribut(i, "src")].find((x) => x && !x.startsWith("data:")) || null;
  })];
  const vues = new Map<string, string>();
  for (const b of brutes) {
    const a = b ? adresse(b, url)?.replace(/^http:/, "https:") : null;
    if (!a || /\.(svg|gif)(\?|$)/i.test(a) || DECOR.test(new URL(a).pathname)) continue;
    if (!vues.has(clePhoto(a))) vues.set(clePhoto(a), a);
  }
  return Array.from(vues.values()).slice(0, IMAGES_MAX);
}

export function lirePage(html: string, url: string): PageLue {
  const net = sansCommentaires(html);
  const corps = retirer(net, ["script", "style", "nav", "header", "footer", "aside", "noscript"]);
  const comptes = new Set<string>(), liens = new Set<string>();
  const ici = new URL(url).hostname.replace(/^www\./, "");
  for (const a of [...balisesSeules(corps, "a"), ...balisesSeules(net, "a")]) {
    const vers = adresse(attribut(a, "href") ?? "mailto:", url);
    if (!vers) continue;
    const u = new URL(vers), hote = u.hostname.replace(/^www\./, "");
    if (hote === "instagram.com") {
      const compte = u.pathname.split("/").filter(Boolean)[0]?.toLowerCase();
      if (compte && /^[a-z0-9._]{1,30}$/.test(compte) && !PAS_UN_COMPTE.has(compte)) comptes.add(compte);
    } else if (hote !== ici && liens.size < LIENS_MAX) liens.add(vers);
  }
  return {
    titre: decodeEntites(premier(net, "title")).replace(/\s+/g, " ").trim().slice(0, 220),
    texte: lireTexte(net, TEXTE_MAX), images: photos(net, corps, url), comptes: Array.from(comptes).slice(0, 12), liens: Array.from(liens),
  };
}

/** Le format d'après les premiers octets : un site peut répondre une page à la place d'une photo. */
export function typeImage(o: Buffer): ImageIa["mediaType"] | null {
  if (o.length < 12) return null;
  if (o[0] === 0xff && o[1] === 0xd8 && o[2] === 0xff) return "image/jpeg";
  if (o.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return "image/png";
  return o.toString("latin1", 0, 4) === "RIFF" && o.toString("latin1", 8, 12) === "WEBP" ? "image/webp" : null;
}
