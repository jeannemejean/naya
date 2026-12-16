/**
 * Sourcing de prospects via Bright Data SERP API.
 * On exécute des requêtes Google X-ray (site:linkedin.com/in …) générées par l'IA,
 * et on parse les résultats organiques en prospects (nom + URL LinkedIn + rôle/société).
 *
 * Env : BRIGHT_DATA_API_KEY, BRIGHT_DATA_SERP_ZONE (def. "naya").
 */

import { recordSpend, SERP_COST_EUR } from "./usage";
import { lirePosteEtEntreprise } from "./prospection-entreprises";

const SERP_ENDPOINT = "https://api.brightdata.com/request";

export interface SerpResult { link: string; title: string; description?: string; source?: string; publishedAtRaw?: string }
export interface ExtractedLead { name: string; role: string | null; company: string | null; linkedinUrl: string }

/**
 * Verticale, fenêtre de fraîcheur, localisation et page. Générique : la lecture s'en sert
 * (verticale actualités, France), la prospection aussi (gl/hl du marché + pagination).
 */
export interface SerpOptions {
  vertical?: "web" | "news";
  /** week : 7 jours (veille) ; trimestre : 3 mois (déclencheurs de prospection). */
  freshness?: "week" | "trimestre";
  pays?: string;
  langue?: string;
  /** Page de résultats, 0 = première. Google pagine par 10 (`start=`). */
  page?: number;
}

export function serpConfigured(): boolean {
  return !!process.env.BRIGHT_DATA_API_KEY;
}

/**
 * Construit l'URL Google interrogée via la SERP API. Pur — testé isolément.
 * Encodage manuel via encodeURIComponent (et non URLSearchParams, qui encode
 * l'espace en "+" au lieu de "%20" — incompatible avec les opérateurs Google
 * de type `site:` ou les guillemets d'une requête exacte).
 */
export function buildSerpUrl(query: string, opts: SerpOptions = {}): string {
  const params = [`q=${encodeURIComponent(query)}`];
  if (opts.vertical === "news") params.push("tbm=nws");
  if (opts.freshness) params.push(`tbs=${encodeURIComponent(opts.freshness === "week" ? "qdr:w" : "qdr:m3")}`);
  // Sans gl/hl, Bright Data sort de Google depuis un pays de sortie aléatoire
  // (constaté : Germany, Croatia, Peru, Brasil, parfois aucun) — résultats non
  // déterministes (jusqu'à 0 sur 3 appels identiques) et dates en anglais.
  // Épingler pays + langue corrige ce bug, ce n'est pas une préférence.
  if (opts.pays) params.push(`gl=${encodeURIComponent(opts.pays)}`);
  if (opts.langue) params.push(`hl=${encodeURIComponent(opts.langue)}`);
  if (opts.page && opts.page > 0) params.push(`start=${Math.floor(opts.page) * 10}`);
  return `https://www.google.com/search?${params.join("&")}`;
}

/**
 * Extrait les résultats du corps SERP. Deux formes possibles :
 * `organic` (recherche web, ce que lit la prospection) et `news` (verticale actualités,
 * qui porte en plus une date brute — c'est elle qui rend la fraîcheur fiable).
 * Pur, tolérant : toute forme inattendue rend une liste vide plutôt que de jeter.
 */
export function parseSerpBody(body: any): SerpResult[] {
  const raw: any[] = Array.isArray(body?.news) ? body.news : Array.isArray(body?.organic) ? body.organic : [];
  return raw
    .map((o) => ({
      link: o?.link || o?.url || "",
      title: o?.title || "",
      description: o?.description || o?.snippet || undefined,
      source: o?.source || o?.publisher || undefined,
      publishedAtRaw: o?.date || o?.published || undefined,
    }))
    .filter((r) => r.link);
}

/** Exécute une requête Google via la SERP API et renvoie les résultats organiques (ou actualités). */
/**
 * Recherche SERP qui LÈVE en cas d'échec (clé absente, HTTP non OK, réponse illisible,
 * erreur réseau), avec une raison lisible. Le sourcing s'en sert pour dire « Bright Data a
 * refusé la recherche (HTTP 401) » au lieu d'afficher « 0 prospect » en silence.
 */
export async function serpSearchStrict(query: string, userId?: string, opts: SerpOptions = {}): Promise<SerpResult[]> {
  const premier = await tentativeSerp(query, userId, opts);
  if (Array.isArray(premier)) return premier;
  // Bright Data se fait parfois bloquer par Google (captcha) puis refuse la même requête
  // pendant au moins 15 s : une seule relance, après 16 s.
  await new Promise((r) => setTimeout(r, SERP_RELANCE_MS));
  const second = await tentativeSerp(query, userId, opts);
  if (Array.isArray(second)) return second;
  throw new RechercheBloquee(second.bloque);
}

const SERP_RELANCE_MS = 16_000;

/** Google a bloqué la recherche (captcha…) : passager, la même requête peut passer plus tard. */
export class RechercheBloquee extends Error {
  constructor(cause: string) { super(`Bright Data SERP : Google a bloqué la recherche (${cause})`); }
}

/** Une requête : les résultats, ou `{ bloque }` quand Bright Data signale un blocage passager. */
async function tentativeSerp(query: string, userId: string | undefined, opts: SerpOptions): Promise<SerpResult[] | { bloque: string }> {
  const apiKey = process.env.BRIGHT_DATA_API_KEY;
  if (!apiKey) throw new Error("Bright Data SERP : BRIGHT_DATA_API_KEY absente");
  const zone = process.env.BRIGHT_DATA_SERP_ZONE || "naya";
  const url = buildSerpUrl(query, opts);
  let res: any;
  try {
    res = await fetch(SERP_ENDPOINT, {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ zone, url, format: "json", data_format: "parsed_light" }),
    });
  } catch (e: any) {
    throw new Error(`Bright Data SERP : erreur réseau (${e?.message || e})`);
  }
  // Imputation du coût Bright Data (1 requête facturée), même si le parsing échoue ensuite.
  if (userId) recordSpend(userId, SERP_COST_EUR).catch(() => {});
  if (!res.ok) {
    const detail = await (res.text?.() ?? Promise.resolve("")).catch(() => "");
    throw new Error(`Bright Data SERP : HTTP ${res.status}${detail ? ` (${String(detail).slice(0, 120)})` : ""}`);
  }
  let wrapper: any;
  try { wrapper = await res.json(); } catch { throw new Error("Bright Data SERP : réponse illisible"); }
  // La réponse SERP API : { status_code, headers, body } où body est une STRING JSON.
  const code = Number(wrapper?.status_code ?? 200);
  if (code >= 400) return { bloque: String(wrapper?.headers?.["x-brd-error-code"] ?? `HTTP ${code}`) };
  let body: any = wrapper?.body;
  if (typeof body === "string") {
    try { body = JSON.parse(body); } catch { throw new Error("Bright Data SERP : réponse illisible"); }
  }
  return parseSerpBody(body);
}

/** Comme serpSearchStrict, mais renvoie [] en cas d'échec (appelants historiques) — en le journalisant. */
export async function serpSearch(query: string, userId?: string, opts: SerpOptions = {}): Promise<SerpResult[]> {
  if (!process.env.BRIGHT_DATA_API_KEY) return [];
  try {
    return await serpSearchStrict(query, userId, opts);
  } catch (e: any) {
    console.warn(`[serp] ${e?.message || e}`);
    return [];
  }
}

/** Transforme un résultat Google en prospect, uniquement si c'est un profil LinkedIn /in/. */
export function extractLinkedInLead(result: SerpResult): ExtractedLead | null {
  const link = result.link || "";
  if (!/linkedin\.com\/in\//i.test(link)) return null;

  // Nettoie le titre : retire " | LinkedIn", " - LinkedIn", etc.
  const cleanedTitle = (result.title || "").replace(/\s*[|\-–]\s*LinkedIn.*$/i, "").trim();
  const parts = cleanedTitle.split(/\s+[-–]\s+/).map((s) => s.trim()).filter(Boolean);
  const name = parts[0] || "";
  if (!name) return null;

  const { role, company } = parts.length >= 3
    ? lirePosteEtEntreprise(parts[1], parts[2])
    : lirePosteEtEntreprise(null, parts[1] ?? null);

  const linkedinUrl = link.split("?")[0];
  return { name, role, company, linkedinUrl };
}

// Le sourcing de prospects (pagination, cible, plafond d'appels, gl/hl) vit dans
// prospection-sourcing.ts → sourcerJusquaCible, appelé par prospection-pipeline.ts.
