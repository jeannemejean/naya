/**
 * Prix, volumes, délais et résultats qu'un message avance sans qu'on les lui ait donnés. PURE.
 *
 * 23 déc. 2026 : la campagne annonçait « une grille de prix » sans aucun prix, et l'IA écrivait
 * « 1 500 à 2 500 euros » ou « quatre à six contenus par mois ». Mesuré sur les 1 062 écritures du
 * 15 au 25 déc. : 26 inventions, toutes relevées, et rien d'autre. Les nombres sans enjeu (« SS27 »,
 * « entre deux saisons », « vingt minutes ») ne sont volontairement pas regardés.
 */

const MOTS: Record<string, number> = {
  deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12, treize: 13,
  quatorze: 14, quinze: 15, seize: 16, vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60, cent: 100,
  two: 2, three: 3, four: 4, five: 5, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, eighty: 80, ninety: 90, hundred: 100,
};
const MOT = `(?:${Object.keys(MOTS).sort((a, b) => b.length - a.length).join("|")})`;
// « SS27 » n'est pas un nombre : ni lettre ni chiffre juste avant.
const NOMBRE = `(?<![\\p{L}\\d])(?:\\d+(?:[ \\u00a0\\u202f.,]\\d{3}(?!\\d))*(?:[.,]\\d+)?|${MOT}(?:-${MOT})*(?!\\p{L})(?:\\s+(?:mille|thousand)(?!\\p{L}))?)`;
/** Un nombre, ou une fourchette (« 8 à 12 », « four to six », « deux ou trois »). */
const QUANTITE = `${NOMBRE}(?:\\s*(?:à|a|to|ou|or|et|and|-|–)\\s*${NOMBRE})?`;
/** Au plus un mot entre le nombre et ce qu'il compte (« quatre nouveaux posts », pas « £800 per client »). */
const ENTRE = "\\s+(?:(?!(?:par|per|pour|for)\\s)[\\p{L}'’-]+\\s+)?";

const CONTENUS = "(?:contenus?|posts?|publications?|visuels?|formats?|photos?|vid[ée]os?|reels?|carrousels?|carousels?|articles?|stories|images?|assets?|visuals?|pieces?|livrables?|deliverables?)";
const RESULTATS = "(?:clients?|marques?|brands?|projets?|projects?|campagnes?|campaigns?|entreprises?|companies|abonn[ée]s|followers|vues|views|leads)";
const DUREES = "(?:h|heures?|hours?|jours?|days?|semaines?|weeks?)";

type Famille = "prix" | "part" | "volume" | "resultat" | "delai";
const motif = (s: string) => new RegExp(s, "giu");
const FAMILLES: Array<[Famille, RegExp[]]> = [
  ["prix", [
    motif(`(${QUANTITE})\\s*(?<k>k)?\\s?(?:€|£|\\$|(?:euros?|pounds?|dollars?|livres sterling)(?!\\p{L}))`),
    motif(`[€£$]\\s?(${QUANTITE})(?<k>k(?!\\p{L}))?`),
  ]],
  ["part", [motif(`(${QUANTITE})\\s*(?:%|(?:pour ?cent|per ?cent)(?!\\p{L}))`)]],
  ["volume", [motif(`(${QUANTITE})${ENTRE}${CONTENUS}(?!\\p{L})`)]],
  ["resultat", [motif(`(${QUANTITE})${ENTRE}${RESULTATS}(?!\\p{L})`)]],
  ["delai", [
    motif(`(${QUANTITE})\\s+(?:jours?|heures?)\\s+ouvr[ée]\\p{L}*`),
    motif(`(${QUANTITE})\\s+(?:working|business)\\s+(?:days?|hours?)`),
    motif(`(?<!\\p{L})(?:sous|within)\\s+(${QUANTITE})\\s*${DUREES}(?!\\p{L})`),
  ]],
];
const RYTHME = /(?:par|chaque|per|an?|each|every)\s+(?:mois|semaine|month|week)|mensuel|monthly|hebdo|weekly/i;

function valeur(brut: string): number {
  const t = brut.toLowerCase().trim();
  if (/^\d/.test(t)) return Number(t.replace(/[ \u00a0\u202f.,](?=\d{3}(?!\d))/g, "").replace(",", "."));
  const [mot, mille] = t.split(/\s+/);
  const parts = mot.split("-");
  const base = /^quatre-vingts?/.test(mot) ? 80 + parts.slice(2).reduce((s, p) => s + MOTS[p], 0) : parts.reduce((s, p) => s + MOTS[p], 0);
  return mille ? base * 1000 : base;
}

interface Chiffre { famille: Famille; valeurs: number[]; texte: string; phrase: string }

function relever(texte: string): Chiffre[] {
  const out: Chiffre[] = [];
  for (const [famille, motifs] of FAMILLES) {
    for (const re of motifs) {
      for (const m of Array.from(texte.matchAll(re))) {
        const k = m.groups?.k ? 1000 : 1;
        const debut = Math.max(texte.lastIndexOf(".", m.index!), texte.lastIndexOf("\n", m.index!)) + 1;
        out.push({
          famille,
          valeurs: (m[1].match(motif(NOMBRE)) ?? []).map((n) => valeur(n) * k),
          texte: m[0].replace(/\s+/g, " ").trim(),
          phrase: texte.slice(debut).split(/[.\n]/)[0],
        });
      }
    }
  }
  return out;
}

/** « deux ou trois formats » décrit une idée ; « quatre contenus » ou « deux articles par mois » est un engagement. */
function engage(c: Chiffre): boolean {
  if (c.famille !== "volume" && c.famille !== "resultat") return true;
  // Une année (« Spring 2027 campaigns ») ne compte rien.
  if (c.valeurs.every((v) => v >= 1900 && v <= 2100)) return false;
  return Math.max(...c.valeurs) >= 4 || RYTHME.test(c.phrase);
}

/**
 * Les prix, parts, volumes, délais et résultats du texte que les sources ne donnent pas, tels qu'écrits.
 * Le nombre doit y figurer pour la même chose : « 5 contacts par semaine » ne justifie pas « cinq contenus ».
 */
export function chiffresSansSource(texte: string, sources: string): string[] {
  const donnes = relever(sources);
  const out: string[] = [];
  for (const c of relever(texte)) {
    if (!engage(c)) continue;
    if (c.valeurs.every((v) => donnes.some((d) => d.famille === c.famille && d.valeurs.includes(v)))) continue;
    if (!out.some((t) => t.toLowerCase() === c.texte.toLowerCase())) out.push(c.texte);
  }
  return out;
}
