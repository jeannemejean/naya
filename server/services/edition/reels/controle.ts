// Les Reels de L'édito : ce que le code vérifie dans un texte avant de le montrer (PUR). Un défaut grave
// touche un fait ou une règle absolue ; un défaut léger touche la forme. Le reste est relu par l'IA.
import type { DossierReel, EcritReel } from "@shared/edition";
import { ticsIA } from "../../articles/tics";
import { mots } from "../memoire";
import { normaliser } from "./dossier";

/** Un nombre : le rang de la page, à partir de 0. `phrase` vide : le défaut touche l'ensemble. */
export type Endroit = "titre" | "sousTitre" | "fin" | "legende" | number;
export interface Defaut { ou: Endroit; phrase: string; raison: string; grave: boolean }

export const PAGES_MIN = 5;
export const PAGES_MAX = 7;
/** Visé : 50 à 85. Au-delà de ces bornes, la vidéo sortirait des 25 à 45 secondes. */
export const MOTS_MIN = 45;
const MOTS_MAX = 105;
const LEGENDE_MOTS = [60, 130] as const;

/** Une phrase finit à un point, un « ? » ou un « ! » suivi d'un blanc ; jamais à l'intérieur de guillemets. */
export function phrases(t: string): string[] {
  const l: string[] = [];
  let debut = 0, dedans = false;
  for (let i = 0; i < t.length; i++) {
    if (t[i] === "«") dedans = true;
    else if (t[i] === "»") dedans = false;
    const fin = t[i] === "\n" || (!dedans && /[.!?…]/.test(t[i]) && (i + 1 >= t.length || /\s/.test(t[i + 1])) && !/^\s*[.!?…»]/.test(t.slice(i + 1, i + 3)));
    if (!fin) continue;
    l.push(t.slice(debut, i + 1));
    debut = i + 1;
  }
  return [...l, t.slice(debut)].map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const estSignature = (l: string): boolean => l.trim().toUpperCase() === "JMD";

/** Chaque phrase du Reel et de la légende, avec sa place. */
export function unites(e: EcritReel): { ou: Endroit; phrase: string }[] {
  const { titre, sousTitre, pages, fin } = e.texte;
  return [
    { ou: "titre" as const, phrase: titre }, ...(sousTitre ? [{ ou: "sousTitre" as const, phrase: sousTitre }] : []),
    ...pages.flatMap((p, i) => phrases(p).map((phrase) => ({ ou: i, phrase }))),
    { ou: "fin" as const, phrase: fin.formule }, ...fin.lignes.filter((l) => !estSignature(l)).map((phrase) => ({ ou: "fin" as const, phrase })),
    ...phrases(e.legende).map((phrase) => ({ ou: "legende" as const, phrase })),
  ];
}

const compter = (t: string): number => t.split(/\s+/).filter((m) => /[\p{L}\p{N}]/u.test(m)).length;

/** « 30 000 », « 30,000 » et « 30.000 » sont le même nombre ; « 1,5 » et « 1.5 » aussi. */
function nombres(t: string): string[] {
  let s = t;
  for (let avant = ""; avant !== s;) { avant = s; s = s.replace(/(\d)[\s\u00a0\u202f.,](\d{3})(?!\d)/gu, "$1$2"); }
  return (s.match(/\d+(?:[.,]\d+)?/g) ?? []).map((n) => String(Number(n.replace(",", "."))));
}

// Les lieux et les fêtes changent de nom d'une langue à l'autre : la source est souvent en anglais.
const TRADUITS: Record<string, string> = {
  japon: "japan japanese", coree: "korea korean", londres: "london", angleterre: "england english british", royaume: "uk united kingdom british", uni: "uk united kingdom british",
  etats: "us usa united states american america", unis: "us usa united states american america", amerique: "america american", italie: "italy italian", espagne: "spain spanish", allemagne: "germany german",
  chine: "china chinese", suisse: "switzerland swiss", belgique: "belgium belgian", bresil: "brazil brazilian", mexique: "mexico mexican", inde: "india indian", grece: "greece greek", danemark: "denmark danish", suede: "sweden swedish",
  france: "french", europe: "european", noel: "christmas holiday", jeux: "olympic olympics games", olympiques: "olympic olympics", nouvel: "new", an: "year", vienne: "vienna", venise: "venice", geneve: "geneva", lisbonne: "lisbon", seoul: "seoul", pekin: "beijing",
};

const MOIS = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];
const PASSE = /(?:^|[^\p{L}])(a|ont|est|sont|avait|avaient|était|étaient|s['’]est|n['’]a)\s+(?:été\s+|déjà\s+|bien\s+)?\p{L}{2,}(?:é|i|u|t|s|é[es]|ées|ie|ies|ue|ues|te|tes)(?!\p{L})/iu;
const A_VENIR = /prév|annonc|attend|programm|promi|promet|dès le|à partir|jusqu|d['’]ici|\p{L}{2,}(?:ra|ront|rons)(?!\p{L})|(?:va|vont|doit|doivent) \p{L}+(?:er|ir|re)(?!\p{L})/iu;

/** Les dates citées qui viennent après aujourd'hui. Sans année, c'est la plus proche. */
function datesAVenir(t: string, jour: string): string[] {
  const s = t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const ici = Date.parse(`${jour}T12:00:00Z`);
  return Array.from(s.matchAll(new RegExp(`(\\d{1,2})(?:er)?\\s+(${MOIS.join("|")})(?:\\s+(\\d{4}))?`, "g"))).filter((m) => {
    const le = (annee: number) => Date.UTC(annee, MOIS.indexOf(m[2]), Number(m[1]), 12);
    const annee = new Date(ici).getUTCFullYear();
    const d = m[3] ? le(Number(m[3])) : [annee - 1, annee, annee + 1].map(le).sort((a, b) => Math.abs(a - ici) - Math.abs(b - ici))[0];
    return d > ici;
  }).map((m) => m[0]);
}

const sansCitations = (t: string): string => t.replace(/«[^»]*»?/g, " ");

// Ce que Jeanne ne veut pas lire sous le nom de JMD : tournures toutes faites, mots de commentaire, leçons aux marques.
const TOURNURES: [RegExp, string][] = [
  [/n['’](?:est|était) pas\b[^.!?]*[.!?,;:]\s*c['’](?:est|était)\b/i, "tournure « ce n'est pas X, c'est Y »"],
  [/\bderrière\b[^.!?]*\bil y a\b/i, "tournure « derrière X, il y a Y »"],
  [/\bil ne s['’]agit pas\b/i, "tournure « il ne s'agit pas de »"],
  [/\b(?:c['’]est )?avant tout\b|\bpas moins de\b|\bà l['’]heure où\b|\bplus que jamais\b|\b(?:vrai|véritable) enjeu\b|\bse joue\b/i, "formule toute faite"],
  [/\b(?:vibrante?s?|incarn\p{L}*|disrupti\p{L}*|storytelling|résonn\p{L}*|trajectoires?|puissante?s?|ADN)(?!\p{L})/iu, "mot banni de la voix JMD"],
  [/\b(?:questionne\p{L}*|interroge\p{L}*|révèle\p{L}*|souligne\p{L}*|satir\p{L}*|dispositifs?|univers|décalage|paradoxe|mise en scène|met en scène|récit)(?!\p{L})/iu, "mot de commentaire : montre, n'explique pas"],
  [/\b(?:une|les|la|toute) marques? (?:doi\p{L}+|peu\p{L}+|gagne\p{L}*|aur\p{L}+ intérêt)|\bleçons?\b|\bstratégi\p{L}+/iu, "conseil ou leçon aux marques"],
];

export function controler(e: EcritReel, d: DossierReel, sujet: { marque: string; campagne: string }, jour: string): Defaut[] {
  const defauts: Defaut[] = [];
  const dire = (ou: Endroit, phrase: string, raison: string, grave: boolean) => { defauts.push({ ou, phrase, raison, grave }); };
  const dossier = [...d.faits.flatMap((f) => [f.fait, f.extrait]), ...d.sources.map((s) => s.titre), sujet.marque, sujet.campagne].join("\n");
  const connus = new Set(mots(dossier)), chiffres = new Set(nombres(dossier)), cite = normaliser(dossier);
  const connu = (m: string): boolean => connus.has(m) || (TRADUITS[m]?.split(" ").some((x) => connus.has(x)) ?? false);

  for (const { ou, phrase } of unites(e)) {
    for (const n of nombres(phrase)) if (!chiffres.has(n)) dire(ou, phrase, `le nombre ${n} n'est pas dans le dossier`, true);
    for (const c of phrase.matchAll(/«\s*([^»]+?)\s*»/g)) if (!cite.includes(normaliser(c[1]))) dire(ou, phrase, `la citation « ${c[1]} » n'est pas dans le dossier`, true);
    const libre = sansCitations(phrase);
    // Titre et fin sont en capitales : les noms propres n'y ressortent pas, la relecture s'en charge.
    if (ou !== "titre" && ou !== "fin") {
      const suite = libre.replace(/^[^\p{L}\p{N}]*[\p{L}\p{N}]+/u, "").replace(/:\s*\p{Lu}/gu, ": ");
      const inconnus = (suite.match(/(?<![\p{L}\p{N}])\p{Lu}[\p{L}\p{N}]*/gu) ?? []).filter((m) => m !== "JMD" && !mots(m).every(connu));
      if (inconnus.length) dire(ou, phrase, `nom absent du dossier : ${Array.from(new Set(inconnus)).join(", ")}`, true);
    }
    if (/(?<!\p{L})(?:je(?!\p{L})|j['’])/iu.test(libre)) dire(ou, phrase, "écrit au « je » : JMD parle au « nous »", true);
    if (/agencejmd\.com|lien en bio/i.test(phrase)) dire(ou, phrase, "renvoie vers le site : l'article n'y est pas", true);
    const arobase = phrase.match(/@[\w.]+/);
    if (arobase) dire(ou, phrase, `${arobase[0]} : écris le nom, le compte est ajouté ensuite`, true);
    const futures = datesAVenir(phrase, jour);
    if (futures.length && PASSE.test(libre) && !A_VENIR.test(libre)) dire(ou, phrase, `${futures[0]} est à venir et la phrase la raconte au passé`, true);
  }

  const { titre, pages } = e.texte;
  if (!pages.some((p) => /(?<!\p{L})(?:nous|notre|nos)(?!\p{L})/iu.test(p))) dire(Math.max(0, pages.length - 1), "", "aucune page au « nous »", true);
  if (pages.length < PAGES_MIN || pages.length > PAGES_MAX) dire(0, "", `${pages.length} pages, attendu entre ${PAGES_MIN} et ${PAGES_MAX}`, pages.length < PAGES_MIN);
  const total = compter(pages.join(" "));
  if (total < MOTS_MIN || total > MOTS_MAX) dire(0, "", `${total} mots dans les pages, attendu entre 50 et 85`, true);
  if (compter(titre) < 1 || compter(titre) > 5) dire("titre", titre, "le titre doit tenir en 1 à 5 mots", false);
  pages.forEach((p, i) => { if (compter(p) > 30) dire(i, p, "page trop longue à lire", false); });
  const l = compter(e.legende);
  if (l < LEGENDE_MOTS[0] || l > LEGENDE_MOTS[1]) dire("legende", "", `légende de ${l} mots, attendu entre ${LEGENDE_MOTS[0]} et ${LEGENDE_MOTS[1]}`, false);

  // Une tournure peut tenir sur deux phrases : elle se cherche dans la page entière.
  const blocs: [Endroit, string][] = [...pages.map((p, i): [Endroit, string] => [i, p]), ...e.legende.split(/\n+/).map((p): [Endroit, string] => ["legende", p])];
  for (const [ou, bloc] of blocs) {
    for (const [motif, raison] of TOURNURES) { const m = sansCitations(bloc).match(motif); if (m) dire(ou, m[0].trim(), raison, false); }
    for (const t of ticsIA(bloc)) if (t.code !== "ce_nest_pas") dire(ou, t.extrait, "tournure d'IA", false);
  }
  return defauts;
}
