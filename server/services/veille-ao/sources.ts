// Veille AO : les deux sources publiques, sans clé.
// - BOAMP : jeu open data de la DILA (Opendatasoft, API Explore v2.1, syntaxe ODSQL).
// - TED : API de recherche v3 du Journal officiel de l'UE (requête « expert »).
// Le fetch est injecté (tests sans réseau). Requêtes séquentielles, délai d'expiration,
// nombre de pages plafonné : on reste poli avec des services publics.
import { mapperBoamp, mapperTed, type AvisCollecte } from "./mapping";
import { PAQUET_SUIVI, clauseSuivi, modificationDepuisBoamp, type ModificationBoamp } from "./modifications";

export const BOAMP_URL = "https://boamp-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/boamp/records";
export const TED_URL = "https://api.ted.europa.eu/v3/notices/search";

/**
 * CPV des consignes de veille (communication, création, contenus, événementiel, audiovisuel),
 * vérifiés dans la nomenclature CPV 2008 : 79340000 publicité et marketing, 79341000 publicité,
 * 79341400 campagnes publicitaires, 79342000 marketing, 79413000 conseil en marketing,
 * 79416000 relations publiques, 79822500 conception graphique, 79950000 organisation
 * d'expositions/foires/congrès, 79952000 organisation d'événements, 92111000 production de
 * films et vidéos, 92312000 services artistiques, 72413000 conception de sites web.
 * 79000000 (trop large) n'est pas interrogé : les consignes ne le gardent que si l'objet est bien
 * de la communication, ce que couvrent déjà les descripteurs et mots clés.
 */
export const CPV_VEILLE = [
  "79340000", "79341000", "79341400", "79342000", "79413000", "79416000",
  "79822500", "79950000", "79952000", "92111000", "92312000", "72413000",
] as const;

/** Descripteurs du thésaurus BOAMP (champ descripteur_libelle) qui recoupent le périmètre. */
export const DESCRIPTEURS_BOAMP = [
  "Publicité, Communication", "Evénementiel", "Audiovisuel", "Vidéo, cinéma", "Edition", "Film",
] as const;

/**
 * Mots cherchés dans l'objet. Un mot par terme : la recherche ODSQL `search()` ne sait pas
 * chercher une expression (« identité visuelle » ne renvoie rien).
 */
export const MOTS_OBJET = [
  "communication", "audiovisuel", "audiovisuelle", "graphique", "attractivité",
  "campagne", "marketing", "influence", "contenus", "photographique",
] as const;

export interface FenetreVeille {
  /** Premier jour de publication interrogé (AAAA-MM-JJ). */
  depuis: string;
  /** Aujourd'hui (AAAA-MM-JJ) : les avis dont la date limite est passée sont exclus. */
  aujourdhui: string;
}

const echapper = (s: string) => s.replace(/"/g, '\\"');

export function clauseBoamp(f: FenetreVeille): string {
  const desc = `descripteur_libelle in (${DESCRIPTEURS_BOAMP.map((d) => `"${echapper(d)}"`).join(",")})`;
  const cpv = CPV_VEILLE.map((c) => `search(donnees,"${c}")`).join(" OR ");
  const mots = MOTS_OBJET.map((m) => `search(objet,"${echapper(m)}")`).join(" OR ");
  return [
    `dateparution>=date'${f.depuis}'`,
    // Avis de marché seulement : ni attribution, ni rectificatif, ni annulation.
    `nature='APPEL_OFFRE'`,
    `(datelimitereponse is null OR datelimitereponse>=date'${f.aujourdhui}')`,
    `(${desc} OR ${cpv} OR ${mots})`,
  ].join(" AND ");
}

export function urlBoamp(f: FenetreVeille, offset: number, limit: number): string {
  const p = new URLSearchParams({
    where: clauseBoamp(f),
    order_by: "dateparution desc",
    limit: String(limit),
    offset: String(offset),
  });
  return `${BOAMP_URL}?${p.toString()}`;
}

export const CHAMPS_TED = [
  "publication-number", "title-proc", "notice-title", "buyer-name", "buyer-country", "notice-type", "procedure-type",
  "deadline-receipt-tender-date-lot", "deadline-receipt-tender-time-lot", "deadline-receipt-request-date-lot",
  "classification-cpv", "estimated-value-proc", "estimated-value-cur-proc", "estimated-value-lot",
  "description-proc", "description-lot", "award-criterion-name-lot", "award-criterion-number-lot",
  "award-criterion-type-lot", "selection-criterion-description-lot", "document-url-lot",
  "place-of-performance-subdiv-lot", "contract-duration-period-lot", "publication-date", "links",
] as const;

export function corpsTed(f: FenetreVeille, page: number, limit: number) {
  const depuis = f.depuis.replace(/-/g, "");
  return {
    // Acheteurs français, avis de marché (standard, social, concours), publiés depuis `depuis`.
    query: `classification-cpv IN (${CPV_VEILLE.join(" ")}) AND buyer-country IN (FRA) AND publication-date>=${depuis} AND notice-type IN (cn-standard cn-social cn-desg)`,
    fields: [...CHAMPS_TED],
    limit,
    page,
    scope: "ACTIVE",
  };
}

export interface ReponseFetch {
  ok: boolean;
  status: number;
  headers?: { get(nom: string): string | null };
  body?: ReadableStream<Uint8Array> | null;
  text?(): Promise<string>;
  json(): Promise<any>;
}
export type Fetch = (url: string, init?: any) => Promise<ReponseFetch>;

export interface OptionsCollecte {
  timeoutMs?: number;
  pagesMax?: number;
  parPage?: number;
  /** Taille maximale d'une réponse (octets). */
  tailleMax?: number;
}

export const TAILLE_MAX_REPONSE = 10 * 1024 * 1024;

const ENTETES = { Accept: "application/json", "User-Agent": "Naya veille appels d'offres (hellonaya.app)" };

/** Corps lu en flux, interrompu dès qu'il dépasse `max` octets. */
async function lireCorps(r: ReponseFetch, max: number): Promise<string> {
  const annonce = Number(r.headers?.get("content-length") ?? NaN);
  if (Number.isFinite(annonce) && annonce > max) throw new Error(`réponse trop lourde (${annonce} octets)`);
  if (r.body && typeof (r.body as any).getReader === "function") {
    const lecteur = r.body.getReader();
    const morceaux: Uint8Array[] = [];
    let total = 0;
    for (;;) {
      const { done, value } = await lecteur.read();
      if (done) break;
      total += value.byteLength;
      if (total > max) { await lecteur.cancel().catch(() => {}); throw new Error("réponse trop lourde"); }
      morceaux.push(value);
    }
    return Buffer.concat(morceaux).toString("utf8");
  }
  if (r.text) {
    const t = await r.text();
    if (Buffer.byteLength(t, "utf8") > max) throw new Error("réponse trop lourde");
    return t;
  }
  return JSON.stringify(await r.json());
}

async function lireJson(fetch: Fetch, url: string, init: any, timeoutMs: number, tailleMax: number): Promise<any> {
  const ctrl = new AbortController();
  const minuteur = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    // Pas de redirection suivie : une source publique qui redirige est une anomalie.
    const r = await fetch(url, { ...init, redirect: "error", signal: ctrl.signal });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return JSON.parse(await lireCorps(r, tailleMax));
  } finally {
    clearTimeout(minuteur);
  }
}

export async function collecterBoamp(fetch: Fetch, f: FenetreVeille, o: OptionsCollecte = {}): Promise<AvisCollecte[]> {
  const parPage = o.parPage ?? 100, pagesMax = o.pagesMax ?? 3, timeoutMs = o.timeoutMs ?? 20_000, tailleMax = o.tailleMax ?? TAILLE_MAX_REPONSE;
  const avis: AvisCollecte[] = [];
  for (let page = 0; page < pagesMax; page++) {
    const d = await lireJson(fetch, urlBoamp(f, page * parPage, parPage), { headers: ENTETES }, timeoutMs, tailleMax);
    const res: unknown[] = Array.isArray(d?.results) ? d.results : [];
    for (const r of res) {
      const a = mapperBoamp(r as any);
      const suivi = a ? modificationDepuisBoamp(r as any) : null;
      if (a) avis.push(suivi ? { ...a, suivi } : a);
    }
    if (res.length < parPage || (page + 1) * parPage >= (Number(d?.total_count) || 0)) break;
  }
  return avis;
}

export async function collecterTed(fetch: Fetch, f: FenetreVeille, o: OptionsCollecte = {}): Promise<AvisCollecte[]> {
  const parPage = o.parPage ?? 100, pagesMax = o.pagesMax ?? 2, timeoutMs = o.timeoutMs ?? 20_000, tailleMax = o.tailleMax ?? TAILLE_MAX_REPONSE;
  const avis: AvisCollecte[] = [];
  for (let page = 1; page <= pagesMax; page++) {
    const d = await lireJson(fetch, TED_URL, {
      method: "POST",
      headers: { ...ENTETES, "Content-Type": "application/json" },
      body: JSON.stringify(corpsTed(f, page, parPage)),
    }, timeoutMs, tailleMax);
    const res: unknown[] = Array.isArray(d?.notices) ? d.notices : [];
    for (const n of res) { const a = mapperTed(n as any); if (a) avis.push(a); }
    if (res.length < parPage || page * parPage >= (Number(d?.totalNoticeCount) || 0)) break;
  }
  return avis;
}

/**
 * Suivi des rectificatifs (spec 2026-12-09) : les avis publiés depuis `depuis` qui citent un des
 * n° suivis ou partagent un dossier eForms. Paquets de PAQUET_SUIVI identifiants, du plus ancien
 * au plus récent (une chaîne de rectificatifs s'applique dans l'ordre).
 */
export async function collecterModifications(
  fetch: Fetch, numeros: string[], dossiers: string[], depuis: string, o: OptionsCollecte = {},
): Promise<ModificationBoamp[]> {
  const timeoutMs = o.timeoutMs ?? 20_000, tailleMax = o.tailleMax ?? TAILLE_MAX_REPONSE, parPage = o.parPage ?? 100;
  const ids = [...numeros.map((n) => ({ n })), ...dossiers.map((d) => ({ d }))];
  const vus = new Map<string, ModificationBoamp>();
  for (let i = 0; i < ids.length; i += PAQUET_SUIVI) {
    const paquet = ids.slice(i, i + PAQUET_SUIVI);
    const where = clauseSuivi(paquet.flatMap((x) => ("n" in x ? [x.n] : [])), paquet.flatMap((x) => ("d" in x ? [x.d] : [])), depuis);
    if (!where) continue;
    const p = new URLSearchParams({ where, order_by: "dateparution asc", limit: String(parPage) });
    const d = await lireJson(fetch, `${BOAMP_URL}?${p.toString()}`, { headers: ENTETES }, timeoutMs, tailleMax);
    // Jamais vu (40 n° sur 7 jours) ; dit plutôt que perdu en silence. Les suivants viendront au passage suivant.
    if (Number(d?.total_count) > parPage) console.warn(`[veille-ao] suivi : ${d.total_count} avis pour un paquet, ${parPage} lus`);
    for (const r of Array.isArray(d?.results) ? d.results : []) {
      const m = modificationDepuisBoamp(r);
      if (m && !vus.has(m.avisId)) vus.set(m.avisId, m);
    }
  }
  return Array.from(vus.values()).sort((a, b) => (a.publieLe ?? "").localeCompare(b.publieLe ?? ""));
}

/** Identifiants attendus (n° BOAMP « 26-123456 », n° TED « 123456-2026 ») : rien d'autre ne part dans une requête. */
const ID_SUR = /^[A-Za-z0-9-]{3,40}$/;

/**
 * Premier jet : relit UN avis à sa source officielle (API publiques documentées, comme la veille)
 * et rend son texte complet. null si la source n'est pas relisible ou l'avis introuvable.
 */
export async function relireAvis(fetch: Fetch, source: string, sourceId: string, timeoutMs = 20_000): Promise<string | null> {
  if (!ID_SUR.test(sourceId)) return null;
  if (source === "boamp") {
    const p = new URLSearchParams({ where: `idweb="${sourceId}"`, limit: "1" });
    const d = await lireJson(fetch, `${BOAMP_URL}?${p.toString()}`, { headers: ENTETES }, timeoutMs, TAILLE_MAX_REPONSE);
    const r = Array.isArray(d?.results) ? d.results[0] : null;
    return r ? mapperBoamp(r)?.texte ?? null : null;
  }
  if (source === "ted") {
    const d = await lireJson(fetch, TED_URL, {
      method: "POST",
      headers: { ...ENTETES, "Content-Type": "application/json" },
      body: JSON.stringify({ query: `publication-number=${sourceId}`, fields: [...CHAMPS_TED], limit: 1, page: 1, scope: "ALL" }),
    }, timeoutMs, TAILLE_MAX_REPONSE);
    const n = Array.isArray(d?.notices) ? d.notices[0] : null;
    return n ? mapperTed(n)?.texte ?? null : null;
  }
  return null;
}
