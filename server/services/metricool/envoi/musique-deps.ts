// Le top Instagram du jour (spec § 3) : lu une fois par jour au premier besoin, gardé en mémoire.
// Une page illisible rend un top vide (le Reel part sans musique ajoutée), relue au plus toutes
// les 30 minutes.
import { lireTopInstagram, type TopInstagram } from "./musique";

const URL_TOP = "https://instagram-trending.snaplytics.io/";
const RELECTURE_SI_VIDE_MS = 30 * 60_000;

/** `METRICOOL_TOP_URL` ne sert qu'aux essais locaux (faux serveur sur cette machine). */
function urlTop(env: NodeJS.ProcessEnv = process.env): string {
  const u = (env.METRICOOL_TOP_URL ?? "").trim();
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/[^\s]*)?$/.test(u) ? u : URL_TOP;
}

const jourParis = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);

let cache: { jour: string; lu: number; top: TopInstagram } | null = null;

export async function topDuJour(f: typeof fetch = fetch, maintenant = new Date()): Promise<TopInstagram> {
  const jour = jourParis(maintenant);
  if (cache && cache.jour === jour && (cache.top.morceaux.length || maintenant.getTime() - cache.lu < RELECTURE_SI_VIDE_MS)) return cache.top;
  let top: TopInstagram = { jour: null, morceaux: [] };
  try {
    const res = await f(urlTop(), { headers: { Accept: "text/html", "User-Agent": "Naya" }, signal: AbortSignal.timeout(10_000) });
    if (res.ok) top = lireTopInstagram(await res.text());
    else console.warn(`[metricool] top Instagram : HTTP ${res.status}`);
  } catch (e: any) {
    console.warn("[metricool] top Instagram illisible :", e?.message ?? e);
  }
  cache = { jour, lu: maintenant.getTime(), top };
  return top;
}
