/**
 * Chantier B : les posts PUBLIÉS d'une marque lus dans Metricool (l'entreprise publie hors de
 * Naya). Pour chaque post : l'URN LinkedIn à repartager et l'adresse Instagram (stories).
 */
import { instantMc, URL_API_METRICOOL, type ConnexionMc } from "../metricool/client";

export type PostSource = {
  cle: string; texte: string; media: string | null; publieLe: string;
  linkedinUrn: string | null; instagramUrl: string | null;
};

// Seules ces URN se repartagent (API Posts, reshareContext.parent) ; une URN « activity » non.
const URN = /urn:li:(?:share|ugcPost):\d+/;

/** PURE. Le corps de /v2/scheduler/posts → les posts publiés sur LinkedIn et/ou Instagram. */
export function lirePostsPublies(corps: unknown): PostSource[] {
  const liste: any[] = Array.isArray((corps as any)?.data) ? (corps as any).data : Array.isArray(corps) ? (corps as any) : [];
  const out: PostSource[] = [];
  for (const p of liste) {
    const publies = (Array.isArray(p?.providers) ? p.providers : []).filter((x: any) => String(x?.status ?? "").toUpperCase() === "PUBLISHED");
    if (publies.length === 0 || p?.id == null) continue;
    const li = publies.find((x: any) => String(x.network).toLowerCase() === "linkedin");
    const ig = publies.find((x: any) => String(x.network).toLowerCase() === "instagram");
    const urn = li ? (String(li.id ?? "").match(URN)?.[0] ?? String(li.publicUrl ?? "").match(URN)?.[0] ?? null) : null;
    const instagramUrl = ig && typeof ig.publicUrl === "string" && ig.publicUrl.startsWith("https://") ? ig.publicUrl : null;
    if (!urn && !instagramUrl) continue;
    const m0 = Array.isArray(p.media) ? p.media[0] : null;
    const media = typeof m0 === "string" ? m0 : typeof m0?.url === "string" ? m0.url : null;
    out.push({
      cle: `mc:${p.id}`, texte: String(p.text ?? ""), media,
      publieLe: instantMc(String(p?.publicationDate?.dateTime ?? ""), p?.publicationDate?.timezone),
      linkedinUrn: urn, instagramUrl,
    });
  }
  return out;
}

const local = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(d).replace(" ", "T");

export async function postsPubliesMetricool(cx: ConnexionMc, debut: Date, fin: Date, f: typeof fetch = fetch): Promise<PostSource[]> {
  const q = new URLSearchParams({ userId: cx.mcUserId, blogId: cx.blogId, start: local(debut), end: local(fin), timezone: "Europe/Paris" });
  const res = await f(`${URL_API_METRICOOL}/v2/scheduler/posts?${q}`, { headers: { "X-Mc-Auth": cx.jeton, Accept: "application/json" } });
  if (!res.ok) return [];
  return lirePostsPublies(await res.json().catch(() => null));
}
