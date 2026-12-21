// Musique d'un Reel (spec 2026-12-21-metricool-envoi, § 3) : le top Instagram du jour, lu sur une
// page publique (HTML rendu côté serveur), et le morceau que Naya propose. PUR.
import type { MorceauMc } from "@shared/envoi-metricool";

export interface MorceauTop { rang: number; audioId: string; titre: string; artiste: string; explicite: boolean }
export interface TopInstagram { jour: string | null; morceaux: MorceauTop[] }

const MAX = 50;
const MOIS: Record<string, string> = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };

const ENTITES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", "#39": "'", apos: "'", nbsp: " " };
const decoder = (s: string) => s
  .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
  .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&([a-z#0-9]+);/gi, (m, n) => ENTITES[n.toLowerCase()] ?? m);

/** Les morceaux de texte d'un bloc, dans l'ordre (balises, commentaires et dessins retirés). */
function morceauxDeTexte(bloc: string): string[] {
  return bloc
    .replace(/<!--.*?-->/gs, "")
    .replace(/<svg\b.*?<\/svg>/gs, "|")
    .replace(/<[^>]+>/g, "|")
    .split("|")
    .map((t) => decoder(t).replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/** La page du top → ses morceaux, par rang. Une page changée ou vide rend un top vide. */
export function lireTopInstagram(html: string): TopInstagram {
  const date = /\b([A-Z][a-z]{2}) (\d{1,2}), (\d{4}) \d{2}:\d{2} UTC/.exec(html ?? "");
  const jour = date && MOIS[date[1]] ? `${date[3]}-${MOIS[date[1]]}-${date[2].padStart(2, "0")}` : null;
  const morceaux: MorceauTop[] = [];
  const vus = new Set<string>();
  const motif = /<a href="https:\/\/www\.instagram\.com\/reels\/audio\/(\d+)\/?"[^>]*>(.*?)<\/a>/gs;
  for (const [, audioId, bloc] of Array.from((html ?? "").matchAll(motif))) {
    if (vus.has(audioId) || morceaux.length >= MAX) continue;
    const textes = morceauxDeTexte(bloc);
    if (textes.length < 3 || !/^\d+$/.test(textes[0])) continue;
    const explicite = /aria-label="Explicit"/i.test(bloc);
    const reste = textes.slice(1).filter((t, i) => !(explicite && i === 1 && t === "E"));
    const [titre, artisteBrut] = reste;
    const artiste = (artisteBrut ?? "").replace(/\s*·\s*\d+d$/, "").trim();
    if (!titre || !artiste) continue;
    vus.add(audioId);
    morceaux.push({ rang: Number(textes[0]), audioId, titre, artiste, explicite });
  }
  return morceaux.length ? { jour, morceaux } : { jour: null, morceaux: [] };
}

/** Le mieux classé que le projet n'a pas encore utilisé ; null s'il n'y en a pas. */
export function proposerMorceau(top: TopInstagram, dejaUtilises: ReadonlySet<string>): MorceauMc | null {
  const m = top.morceaux.find((x) => !dejaUtilises.has(x.audioId));
  return m ? { audioId: m.audioId, titre: m.titre, artiste: m.artiste, rang: m.rang, jour: top.jour } : null;
}
