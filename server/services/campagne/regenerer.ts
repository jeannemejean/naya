// « Déployer » et « Régénérer le calendrier » : ce qui peut être replacé, ce qui reste. PUR.
//
// Seule une idée brute (posée par Naya depuis le plan, jamais touchée, identique à son sujet) est
// remplacée : elle est recréée à l'identique, rien ne se perd. Tout autre post reste à sa place, et son
// sujet n'est pas recréé en double.
import { estPublieOuEnCours } from "../refus-post/pur";
import { mapFormatToPostFormat } from "./production";

export interface PostLu {
  id: number;
  title?: string | null; body?: string | null; platform?: string | null; postFormat?: string | null;
  pillar?: string | null; goal?: string | null;
  contentStatus?: string | null; postStatus?: string | null; publishedAt?: unknown; scheduledFor?: unknown;
  autoPost?: boolean | null; mediaUrl?: string | null; mediaIds?: unknown; couvertureUrl?: string | null;
  premierCommentaire?: string | null; script?: string | null; consigne?: string | null; origine?: string | null; sourceTaskId?: number | null; sourceId?: number | null;
}
export interface PieceLue { angle?: string; copyDirections?: string; platform?: string; format?: string; pillar?: string; goal?: string }

const cle = (v: unknown) => String(v ?? "").trim().toLowerCase();

/**
 * Le post porte du travail (d'elle ou de Naya) : texte rédigé, validé, programmé, visuel, script, note,
 * date choisie, étape faite… `touches` : les posts dont l'historique ou les tâches disent qu'ils ont servi.
 */
export function postTravaille(p: PostLu, touches: ReadonlySet<number>): boolean {
  return touches.has(p.id) || estPublieOuEnCours(p as any) || !["", "idea"].includes(cle(p.contentStatus))
    || p.autoPost === true || !!p.mediaUrl || (Array.isArray(p.mediaIds) && p.mediaIds.length > 0) || !!p.couvertureUrl
    || !!cle(p.premierCommentaire) || !!cle(p.script) || !!cle(p.consigne) || !!p.origine || p.sourceTaskId != null;
}

export interface TriRegeneration {
  /** Idées brutes encore au plan : remplacées par la même, replacée. */
  remplaces: number[];
  /** Idées brutes dont le jour est passé et le sujet sorti du plan : à la corbeille. */
  perimes: number[];
  /** Posts non publiés laissés à leur place. */
  gardes: number[];
  /** Sujets du plan (index) déjà portés par un post qui reste, avec le jour de ce post. */
  portees: Map<number, Date | null>;
}

export function trierPourRegenerer(
  { plan, posts, touches, aujourdhui }: { plan: PieceLue[]; posts: PostLu[]; touches: ReadonlySet<number>; aujourdhui: Date },
): TriRegeneration {
  const libres = new Set(plan.map((_, i) => i));
  const prendre = (ok: (x: PieceLue) => boolean): number | null => {
    for (const i of Array.from(libres)) if (ok(plan[i])) { libres.delete(i); return i; }
    return null;
  };
  const jour = (p: PostLu) => (p.scheduledFor ? new Date(p.scheduledFor as any) : null);
  const tri: TriRegeneration = { remplaces: [], perimes: [], gardes: [], portees: new Map() };
  const restent: PostLu[] = [];
  // Une source garde sa place dès qu'une de ses déclinaisons a servi ; une déclinaison suit sa source.
  const travailles = new Set(posts.filter((p) => postTravaille(p, touches)).map((p) => p.id));
  for (const p of posts) if (p.sourceId != null && travailles.has(p.id)) travailles.add(p.sourceId);
  for (const p of posts.filter((x) => x.sourceId == null)) {
    if (travailles.has(p.id)) { restent.push(p); continue; }
    const i = prendre((x) => cle(x.angle) === cle(p.title) && cle(x.copyDirections) === cle(p.body) && cle(x.platform) === cle(p.platform));
    const le = jour(p);
    if (i !== null) tri.remplaces.push(p.id);
    else if (le && le < aujourdhui) tri.perimes.push(p.id);
    else restent.push(p);
  }
  for (const p of posts.filter((x) => x.sourceId != null)) {
    if (!travailles.has(p.id) && tri.remplaces.includes(p.sourceId!)) tri.remplaces.push(p.id);
    else if (!travailles.has(p.id) && tri.perimes.includes(p.sourceId!)) tri.perimes.push(p.id);
    else restent.push(p);
  }
  // Le titre d'abord, pour tous ; puis, si elle l'a réécrit, le même sujet par ses autres traits.
  const sansSujet = restent.filter((p) => p.sourceId == null).filter((p) => {
    const i = prendre((x) => cle(x.angle) === cle(p.title) && cle(x.platform) === cle(p.platform))
      ?? prendre((x) => cle(x.angle) === cle(p.title));
    if (i !== null) tri.portees.set(i, jour(p));
    return i === null;
  });
  for (const p of sansSujet) {
    if (p.origine || p.sourceTaskId != null || !cle(p.goal)) continue;
    const i = prendre((x) => cle(x.platform) === cle(p.platform) && cle(x.goal) === cle(p.goal) && cle(x.pillar) === cle(p.pillar)
      && mapFormatToPostFormat(x.format ?? "") === p.postFormat);
    if (i !== null) tri.portees.set(i, jour(p));
  }
  tri.gardes = restent.filter((p) => !estPublieOuEnCours(p as any)).map((p) => p.id);
  return tri;
}
