// Client de l'API publique Metricool (offres Advanced et Custom). Documentation lue le 25 nov. 2026 :
// https://help.metricool.com/basic-guide-for-api-integration-r97af
//   - base : https://app.metricool.com/api ;
//   - authentification : jeton dans l'en-tête X-Mc-Auth, userId et blogId en paramètres ;
//   - GET /v2/scheduler/posts : « liste les posts programmés entre deux dates » ; statut de
//     publication par réseau : PENDING, PUBLISHING, PUBLISHED, ERROR, AWAITING_CONFIRMATION.
// Les noms des paramètres de dates (start, end, timezone) viennent du Swagger lié depuis le compte,
// non public : ils sont vérifiés à la connexion (un refus de forme rend « indisponible »).
//   - GET /admin/simpleProfiles?userId= : liste les marques du compte (gérées ou partagées) ;
//     chaque entrée porte son id (= blogId) et son nom (label).
// Statistiques par post : statsPostsMetricool (Swagger public, voir plus bas).

export const URL_API_METRICOOL = "https://app.metricool.com/api";
/**
 * L'adresse de l'API. `METRICOOL_API_URL` ne sert qu'aux essais locaux, avec un faux serveur sur
 * cette machine : toute autre adresse est ignorée (jamais un tiers ne reçoit le jeton).
 */
export function urlApiMetricool(env: Record<string, string | undefined> = process.env): string {
  const u = (env.METRICOOL_API_URL ?? "").trim();
  return /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/[^\s]*)?$/.test(u) ? u.replace(/\/+$/, "") : URL_API_METRICOOL;
}
export interface ConnexionMc { jeton: string; mcUserId: string; blogId: string }
export type RefusMc = { ok: false; raison: "refuse" | "indisponible" | "erreur" };
export interface MarqueMc { blogId: string; nom: string; /** Projet Naya de la marque (null : aucun). */ projectId?: number | null }
/** Connexion enregistrée : un jeton, un compte, plusieurs marques suivies. */
export interface ConnexionMarquesMc { jeton: string; mcUserId: string; marques: MarqueMc[] }
export interface PostMc { id?: string; /** Reste le même quand l'id change. */ uuid?: string; reseau: string; prevuLe: string; publie: boolean; texte: string }

import { wallClockToInstant } from "../../utils/timezone";

const FUSEAU = "Europe/Paris";
// Heure murale de Paris sans fuseau, comme l'attend le planificateur (AAAA-MM-JJTHH:MM:SS).
export const heureMurale = (d: Date, fuseau = FUSEAU) =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: fuseau, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false })
    .format(d).replace(" ", "T");

/** « 2026-11-12T09:00:00 » + « Europe/Paris » → l'instant ISO (sans quoi un serveur en UTC décale d'une heure). */
export function instantMc(dateTime: string, fuseau: string | undefined): string {
  if (/[zZ]|[+-]\d{2}:?\d{2}$/.test(dateTime)) return new Date(dateTime).toISOString();
  const [jour, heure = "00:00"] = dateTime.split("T");
  try {
    return wallClockToInstant(fuseau || FUSEAU, jour, heure.slice(0, 5)).toISOString();
  } catch {
    return dateTime;
  }
}

/** Reel d'essai de news : TRIAL_REEL Instagram portant #ReadingRoom (compté nulle part, voir la spec posts-metricool). */
export function estReelEssaiNews(p: any): boolean {
  return String(p?.instagramData?.type ?? "").toUpperCase() === "TRIAL_REEL" && /#ReadingRoom/i.test(String(p?.text ?? ""));
}

/** Lecture brute de GET /v2/scheduler/posts : la liste des posts, ou le refus. */
async function listePostsMc(cx: ConnexionMc, debut: Date, fin: Date, f: typeof fetch): Promise<{ ok: true; liste: any[] } | RefusMc> {
  const q = new URLSearchParams({
    userId: cx.mcUserId, blogId: cx.blogId, start: heureMurale(debut), end: heureMurale(fin), timezone: FUSEAU,
  });
  let res: Response;
  try {
    res = await f(`${urlApiMetricool()}/v2/scheduler/posts?${q}`, { headers: { "X-Mc-Auth": cx.jeton, Accept: "application/json" } });
  } catch {
    return { ok: false, raison: "erreur" };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, raison: "refuse" };
  if (res.status === 400 || res.status === 404) return { ok: false, raison: "indisponible" };
  if (!res.ok) return { ok: false, raison: "erreur" };
  const corps: any = await res.json().catch(() => null);
  const liste = Array.isArray(corps?.data) ? corps.data : Array.isArray(corps) ? corps : null;
  if (!liste) return { ok: false, raison: "indisponible" };
  return { ok: true, liste };
}

export async function postsMetricool(cx: ConnexionMc, debut: Date, fin: Date, f: typeof fetch = fetch): Promise<{ ok: true; posts: PostMc[] } | RefusMc> {
  const r = await listePostsMc(cx, debut, fin, f);
  if (!r.ok) return r;
  const posts: PostMc[] = [];
  for (const p of r.liste) {
    if (estReelEssaiNews(p)) continue;
    const prevuLe = instantMc(String(p?.publicationDate?.dateTime ?? ""), p?.publicationDate?.timezone);
    const texte = String(p?.text ?? "");
    for (const prov of Array.isArray(p?.providers) ? p.providers : []) {
      if (!prov?.network) continue;
      posts.push({ id: p?.id != null ? String(p.id) : undefined, ...(p?.uuid ? { uuid: String(p.uuid) } : {}), reseau: String(prov.network).toLowerCase(), prevuLe, publie: String(prov.status ?? "").toUpperCase() === "PUBLISHED", texte });
    }
  }
  return { ok: true, posts };
}

/** Sans les Reels de L'édito (leurs références, services/edition/reels/references.ts) : des essais, pas des publications. */
export const sansReelsEdito = (posts: PostMc[], refs: ReadonlySet<string>): PostMc[] =>
  (refs.size ? posts.filter((p) => !refs.has(`${p.id}:${p.reseau}`) && !(p.uuid && refs.has(`uuid:${p.uuid}`))) : posts);

/** Un post planifié dans Metricool, une entrée par réseau (id Metricool commun aux réseaux d'un même post). */
export interface PostPlanifieMc {
  id: string;
  reseau: string;
  statut: "PENDING" | "PUBLISHED" | "ERROR" | string;
  /** Instant prévu, ISO. */
  prevuLe: string;
  texte: string;
  /** Première image ou vidéo du post (null : aucune). */
  media: string | null;
  format: "reel" | "carousel" | "feed_image" | "feed_video" | "text";
  /** Reel d'essai de news (TRIAL_REEL + #ReadingRoom) : à ne pas stocker. */
  essaiNews: boolean;
  /** LinkedIn seulement : null si le post ne le dit pas (la marque le complète). */
  typeLinkedin: "organisation" | "personne" | null;
  /** Identifiant stable du post (l'id change à chaque modification, l'uuid reste). */
  uuid: string | null;
  /** Le détail de l'état donné par Metricool (une erreur de publication, surtout). */
  detail: string | null;
}

const EXT_VIDEO = /\.(mp4|mov|m4v|webm)(\?|#|$)/i;

function formatMc(p: any, reseau: string, media: string[]): PostPlanifieMc["format"] {
  const typeIg = String(p?.instagramData?.type ?? "").toUpperCase();
  if (reseau === "instagram" && (typeIg === "REEL" || typeIg === "TRIAL_REEL")) return "reel";
  if (media.length === 0) return "text";
  if (media.length > 1 || p?.linkedinData?.publishImagesAsPDF) return "carousel";
  return EXT_VIDEO.test(media[0]) ? "feed_video" : "feed_image";
}

function typeLinkedinMc(p: any): PostPlanifieMc["typeLinkedin"] {
  const d = p?.linkedinData;
  if (!d || typeof d !== "object") return null;
  const brut = JSON.stringify(d);
  if (brut.includes("urn:li:organization")) return "organisation";
  if (brut.includes("urn:li:person")) return "personne";
  return null;
}

/** PURE : la réponse de GET /v2/scheduler/posts → une entrée par post ET par réseau. */
export function lirePostsPlanifies(corps: unknown): PostPlanifieMc[] {
  const c: any = corps;
  const liste = Array.isArray(c?.data) ? c.data : Array.isArray(c) ? c : [];
  const sortie: PostPlanifieMc[] = [];
  for (const p of liste) {
    if (p?.id == null) continue;
    const prevuLe = instantMc(String(p?.publicationDate?.dateTime ?? ""), p?.publicationDate?.timezone);
    const media: string[] = (Array.isArray(p?.media) ? p.media : []).filter((m: unknown): m is string => typeof m === "string" && m !== "");
    const essaiNews = estReelEssaiNews(p);
    for (const prov of Array.isArray(p?.providers) ? p.providers : []) {
      if (!prov?.network) continue;
      const reseau = String(prov.network).toLowerCase();
      sortie.push({
        id: String(p.id), reseau, statut: String(prov.status ?? "").toUpperCase(), prevuLe, texte: String(p?.text ?? ""),
        media: media[0] ?? null, format: formatMc(p, reseau, media),
        // Tout le post est un essai : chaque réseau où il part est marqué (jamais compté, jamais rapproché).
        essaiNews,
        typeLinkedin: reseau === "linkedin" ? typeLinkedinMc(p) : null,
        uuid: p?.uuid != null && p.uuid !== "" ? String(p.uuid) : null,
        detail: typeof prov.detailedStatus === "string" && prov.detailedStatus.trim() ? prov.detailedStatus.trim().slice(0, 300) : null,
      });
    }
  }
  return sortie;
}

export async function postsPlanifiesMetricool(cx: ConnexionMc, debut: Date, fin: Date, f: typeof fetch = fetch): Promise<{ ok: true; posts: PostPlanifieMc[] } | RefusMc> {
  const r = await listePostsMc(cx, debut, fin, f);
  if (!r.ok) return r;
  const posts = lirePostsPlanifies(r.liste);
  // Des posts reçus mais aucun lisible (format changé ?) : ce n'est pas « Metricool est vide ».
  if (r.liste.length > 0 && posts.length === 0) return { ok: false, raison: "indisponible" };
  return { ok: true, posts };
}

/** Les marques du compte : il suffit du jeton et du userId (les blogId en découlent). */
export async function marquesMetricool(jeton: string, mcUserId: string, f: typeof fetch = fetch): Promise<{ ok: true; marques: MarqueMc[] } | RefusMc> {
  let res: Response;
  try {
    res = await f(`${urlApiMetricool()}/admin/simpleProfiles?${new URLSearchParams({ userId: mcUserId })}`, { headers: { "X-Mc-Auth": jeton, Accept: "application/json" } });
  } catch {
    return { ok: false, raison: "erreur" };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, raison: "refuse" };
  if (res.status === 400 || res.status === 404) return { ok: false, raison: "indisponible" };
  if (!res.ok) return { ok: false, raison: "erreur" };
  const corps: any = await res.json().catch(() => null);
  const liste = Array.isArray(corps) ? corps : Array.isArray(corps?.data) ? corps.data : null;
  if (!liste) return { ok: false, raison: "indisponible" };
  const marques: MarqueMc[] = [];
  for (const m of liste) {
    if (m?.id == null) continue;
    const blogId = String(m.id);
    marques.push({ blogId, nom: String(m.label ?? "").trim() || blogId });
  }
  return { ok: true, marques };
}

// Statistiques par post : endpoints du Swagger public lié depuis la documentation officielle
// (https://app.metricool.com/api/swagger.json, lu le 2 déc. 2026). LinkedIn se lit à part
// (statsLinkedinMetricool) : ses petites audiences fausseraient les taux d'engagement.
export type ReseauStatsMc = "instagram" | "instagram_reels" | "tiktok";
export interface StatPostMc {
  reseau: string; publieLe: string; texte: string; url: string | null;
  portee: number | null; vues: number | null; interactions: number | null; enregistrements: number | null; partages: number | null;
}
const CHEMINS_STATS: Record<ReseauStatsMc, string> = {
  instagram: "/v2/analytics/posts/instagram",
  instagram_reels: "/v2/analytics/reels/instagram",
  tiktok: "/v2/analytics/posts/tiktok",
};
const nombre = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const somme = (...v: unknown[]): number | null => {
  const n = v.map(nombre).filter((x): x is number => x != null);
  return n.length ? n.reduce((a, b) => a + b, 0) : null;
};
const dateMc = (d: any): string => typeof d === "string" ? instantMc(d, undefined) : instantMc(String(d?.dateTime ?? ""), d?.timezone);

export async function statsPostsMetricool(cx: ConnexionMc, reseau: ReseauStatsMc, debut: Date, fin: Date, f: typeof fetch = fetch): Promise<{ ok: true; posts: StatPostMc[] } | RefusMc> {
  const q = new URLSearchParams({ userId: cx.mcUserId, blogId: cx.blogId, from: heureMurale(debut), to: heureMurale(fin), timezone: FUSEAU });
  let res: Response;
  try {
    res = await f(`${urlApiMetricool()}${CHEMINS_STATS[reseau]}?${q}`, { headers: { "X-Mc-Auth": cx.jeton, Accept: "application/json" } });
  } catch {
    return { ok: false, raison: "erreur" };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, raison: "refuse" };
  if (res.status === 400 || res.status === 404) return { ok: false, raison: "indisponible" };
  if (!res.ok) return { ok: false, raison: "erreur" };
  const corps: any = await res.json().catch(() => null);
  const liste = Array.isArray(corps?.data) ? corps.data : null;
  if (!liste) return { ok: false, raison: "indisponible" };
  const posts: StatPostMc[] = liste.map((p: any) => reseau === "tiktok"
    ? {
      reseau: "tiktok", publieLe: dateMc(p?.createTime), texte: String(p?.videoDescription ?? p?.title ?? ""), url: p?.shareUrl ?? null,
      portee: nombre(p?.reach), vues: nombre(p?.viewCount), interactions: somme(p?.likeCount, p?.commentCount),
      enregistrements: nombre(p?.saves), partages: nombre(p?.shareCount),
    }
    : {
      reseau: "instagram", publieLe: dateMc(p?.publishedAt), texte: String(p?.content ?? ""), url: p?.url ?? null,
      portee: nombre(p?.reach), vues: nombre(p?.views), interactions: nombre(p?.interactions),
      enregistrements: nombre(p?.saved), partages: nombre(p?.shares),
    });
  return { ok: true, posts };
}

// LinkedIn : GET /v2/analytics/posts/linkedin (même Swagger public, relu le 28 déc. 2026). Les
// personnes ne sont données que pour un profil, et un profil n'a que ses posts partis par Metricool.
// Un chiffre que Metricool ne rend pas reste null : jamais un zéro inventé.
export interface StatLinkedinMc {
  id: string | null; publieLe: string; texte: string; url: string | null;
  vues: number | null; personnes: number | null; reactions: number | null; commentaires: number | null; partages: number | null;
}
const DELAI_LINKEDIN_MS = 15_000;

export async function statsLinkedinMetricool(cx: ConnexionMc, debut: Date, fin: Date, f: typeof fetch = fetch): Promise<{ ok: true; posts: StatLinkedinMc[] } | RefusMc> {
  const q = new URLSearchParams({ userId: cx.mcUserId, blogId: cx.blogId, from: heureMurale(debut), to: heureMurale(fin), timezone: FUSEAU });
  let res: Response;
  try {
    res = await f(`${urlApiMetricool()}/v2/analytics/posts/linkedin?${q}`, { headers: { "X-Mc-Auth": cx.jeton, Accept: "application/json" }, signal: AbortSignal.timeout(DELAI_LINKEDIN_MS) });
  } catch {
    return { ok: false, raison: "erreur" };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, raison: "refuse" };
  if (res.status === 400 || res.status === 404) return { ok: false, raison: "indisponible" };
  if (!res.ok) return { ok: false, raison: "erreur" };
  const corps: any = await res.json().catch(() => null);
  const liste = Array.isArray(corps?.data) ? corps.data : null;
  if (!liste) return { ok: false, raison: "indisponible" };
  const vus = new Set<string>();
  const posts: StatLinkedinMc[] = [];
  for (const p of liste) {
    const publieLe = dateMc(p?.created);
    if (Number.isNaN(Date.parse(publieLe))) continue;
    const texte = [p?.comment, p?.title, p?.description].find((x): x is string => typeof x === "string" && x.trim() !== "") ?? "";
    const id = p?.postId != null ? String(p.postId) : null;
    const cle = id ?? `${publieLe}|${texte.slice(0, 60)}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    posts.push({
      id, publieLe, texte, url: typeof p?.url === "string" && p.url.startsWith("https://") ? p.url : null,
      vues: nombre(p?.impressions), personnes: nombre(p?.uniqueImpressions), reactions: nombre(p?.likes),
      commentaires: nombre(p?.comments), partages: nombre(p?.shares),
    });
  }
  return { ok: true, posts };
}

// Stories publiées : GET /v2/analytics/stories/instagram (même Swagger public, relu le 22 déc. 2026).
// Metricool garde le texte et l'image d'une story après ses 24 h ; ses chiffres arrivent plus tard.
export interface StoryMc { id: string; publieeLe: string; texte: string; image: string | null; video: boolean; reponses: number | null }

export async function storiesMetricool(cx: ConnexionMc, debut: Date, fin: Date, f: typeof fetch = fetch): Promise<{ ok: true; stories: StoryMc[] } | RefusMc> {
  const q = new URLSearchParams({ userId: cx.mcUserId, blogId: cx.blogId, from: heureMurale(debut), to: heureMurale(fin), timezone: FUSEAU });
  let res: Response;
  try {
    res = await f(`${urlApiMetricool()}/v2/analytics/stories/instagram?${q}`, { headers: { "X-Mc-Auth": cx.jeton, Accept: "application/json" } });
  } catch {
    return { ok: false, raison: "erreur" };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, raison: "refuse" };
  if (res.status === 400 || res.status === 404) return { ok: false, raison: "indisponible" };
  if (!res.ok) return { ok: false, raison: "erreur" };
  const corps: any = await res.json().catch(() => null);
  const liste = Array.isArray(corps?.data) ? corps.data : null;
  if (!liste) return { ok: false, raison: "indisponible" };
  const stories: StoryMc[] = [];
  for (const s of liste) {
    const publieeLe = dateMc(s?.publishedAt);
    if (s?.postId == null || Number.isNaN(Date.parse(publieeLe))) continue;
    const image = [s?.thumbnailUrl, s?.mediaUrl].find((u) => typeof u === "string" && u !== "") ?? null;
    stories.push({
      id: String(s.postId), publieeLe, texte: String(s?.content ?? "").trim(), image,
      video: String(s?.type ?? "").toUpperCase() === "VIDEO", reponses: nombre(s?.replies),
    });
  }
  // Des stories reçues mais aucune lisible (format changé ?) : ce n'est pas « rien publié ».
  if (liste.length > 0 && stories.length === 0) return { ok: false, raison: "indisponible" };
  return { ok: true, stories: stories.sort((a, b) => Date.parse(a.publieeLe) - Date.parse(b.publieeLe)) };
}
