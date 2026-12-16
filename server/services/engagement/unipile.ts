/**
 * Chantier C : lecture des réactions, commentaires et abonnés LinkedIn via Unipile, sur le compte
 * de l'utilisatrice. Formes vérifiées le 8 déc. 2026 (scripts/engagement-verif-unipile.ts).
 * Chaque requête compte dans un budget du jour, avec une pause entre deux requêtes : ces lectures
 * passent par son compte LinkedIn et ne doivent jamais le mettre en danger.
 */
import { unipileDsn, unipileHeaders } from "../linkedin";

export type PersonneLi = { providerId: string; nom: string; titre: string | null; profilUrl: string | null; entreprise: boolean; relationDirecte: boolean };
export type PostLi = { socialId: string; texte: string; publieLe: string };
type Page = { personnes: PersonneLi[]; curseur: string | null };

const items = (c: any): any[] => (Array.isArray(c?.items) ? c.items : []);
const chaine = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const curseurDe = (c: any): string | null => chaine(c?.paging?.cursor) ?? chaine(c?.cursor);

function personne(id: unknown, nom: unknown, titre: unknown, url: unknown, entreprise: boolean, distance: unknown): PersonneLi | null {
  const providerId = chaine(id);
  if (!providerId) return null;
  return { providerId, nom: chaine(nom) ?? "", titre: chaine(titre), profilUrl: chaine(url), entreprise, relationDirecte: distance === "FIRST_DEGREE" };
}
const garder = (x: PersonneLi | null): x is PersonneLi => x !== null;

/** PURE. GET /api/v1/posts/{social_id}/reactions */
export function lireReactions(corps: unknown): Page {
  const personnes = items(corps).map((r) => {
    const a = r?.author ?? {};
    return personne(a.id, a.name, a.headline, a.profile_url, a.type === "COMPANY", a.network_distance);
  }).filter(garder);
  return { personnes, curseur: curseurDe(corps) };
}

/** PURE. GET /api/v1/posts/{social_id}/comments : `author` est le nom, `author_details` l'identité. */
export function lireCommentaires(corps: unknown): Page {
  const personnes = items(corps).map((c) => {
    const d = c?.author_details ?? {};
    return personne(d.id, typeof c?.author === "string" ? c.author : c?.author?.name, d.headline, d.profile_url, d.is_company === true, d.network_distance);
  }).filter(garder);
  return { personnes, curseur: curseurDe(corps) };
}

/** PURE. GET /api/v1/users/followers : pas de degré de relation dans la réponse. */
export function lireAbonnes(corps: unknown): Page {
  const personnes = items(corps).map((a) => personne(a?.id, a?.name, a?.headline, a?.profile_url, false, null)).filter(garder);
  return { personnes, curseur: curseurDe(corps) };
}

/** PURE. GET /api/v1/users/{provider_id}/posts */
export function lirePosts(corps: unknown): PostLi[] {
  const out: PostLi[] = [];
  for (const p of items(corps)) {
    const socialId = chaine(p?.social_id);
    const publieLe = chaine(p?.parsed_datetime);
    if (!socialId || !publieLe) continue;
    out.push({ socialId, texte: typeof p?.text === "string" ? p.text : "", publieLe });
  }
  return out;
}

export class BudgetEpuise extends Error {
  constructor() { super("budget de lectures Unipile épuisé"); }
}

export class ErreurUnipile extends Error {
  constructor(public status: number, public body: unknown) { super(`Unipile ${status}`); }
}

/** Dans le corps d'une réponse Unipile : un vrai signal de restriction du compte. */
export const SIGNAL_RESTRICTION = /checkpoint|challenge|captcha|restrict|security[_ ]verification/i;

const PAGES_MAX = 3;
/** Seule taille de page vérifiée sur le compte (8 déc.) ; une plus grande peut être refusée (400). */
const PAGE_VERIFIEE = "10";
const requeteRefusee = (e: unknown) =>
  e instanceof ErreurUnipile && e.status === 400 && !SIGNAL_RESTRICTION.test(JSON.stringify(e.body ?? ""));

export interface OptionsLecteur {
  accountId: string; budget: number; pauseMs: number;
  f?: typeof fetch; dormir?: (ms: number) => Promise<void>;
  dsn?: string; headers?: () => Record<string, string>;
}

export class LecteurUnipile {
  lectures = 0;
  /** Taille de page acceptée, par type de lecture. */
  private tailles = new Map<string, string>();
  private f: typeof fetch;
  private dormir: (ms: number) => Promise<void>;
  private dsn: string;
  private headers: () => Record<string, string>;
  constructor(private o: OptionsLecteur) {
    this.f = o.f ?? fetch;
    this.dormir = o.dormir ?? ((ms) => new Promise((r) => setTimeout(r, ms)));
    this.dsn = o.dsn ?? unipileDsn;
    this.headers = o.headers ?? (() => unipileHeaders());
  }

  private async get(chemin: string, params: Record<string, string> = {}): Promise<any> {
    if (this.lectures >= this.o.budget) throw new BudgetEpuise();
    if (this.lectures > 0) await this.dormir(this.o.pauseMs);
    this.lectures++;
    const q = new URLSearchParams({ account_id: this.o.accountId, ...params }).toString();
    const r = await this.f(`${this.dsn}${chemin}?${q}`, { headers: this.headers() });
    let corps: unknown = null;
    try { corps = await r.json(); } catch { /* corps vide */ }
    if (!r.ok) throw new ErreurUnipile(r.status, corps);
    return corps;
  }

  private async pages(genre: string, chemin: string, lire: (c: unknown) => Page): Promise<PersonneLi[]> {
    const out: PersonneLi[] = [];
    let curseur: string | null = null;
    for (let i = 0; i < PAGES_MAX; i++) {
      const demander = () => this.get(chemin, { limit: this.tailles.get(genre) ?? "100", ...(curseur ? { cursor: curseur } : {}) });
      let corps: unknown;
      try {
        corps = await demander();
      } catch (e) {
        if (!requeteRefusee(e)) throw e;
        if (curseur) break; // page suivante refusée : on garde ce qui est lu
        if (this.tailles.has(genre)) throw e;
        this.tailles.set(genre, PAGE_VERIFIEE);
        corps = await demander();
      }
      const page = lire(corps);
      out.push(...page.personnes);
      curseur = page.curseur;
      if (!curseur) break;
    }
    return out;
  }

  async moi(): Promise<string> {
    const c = await this.get("/api/v1/users/me");
    const id = chaine(c?.provider_id);
    if (!id) throw new ErreurUnipile(500, "provider_id absent");
    return id;
  }

  async posts(providerId: string, depuis: Date): Promise<PostLi[]> {
    const out: PostLi[] = [];
    let curseur: string | null = null;
    for (let i = 0; i < PAGES_MAX; i++) {
      const c = await this.get(`/api/v1/users/${encodeURIComponent(providerId)}/posts`, { limit: "20", ...(curseur ? { cursor: curseur } : {}) });
      const lus = lirePosts(c);
      const recents = lus.filter((p) => new Date(p.publieLe).getTime() >= depuis.getTime());
      out.push(...recents);
      curseur = curseurDe(c);
      if (!curseur || recents.length < lus.length) break;
    }
    return out;
  }

  async socialIdDe(urn: string): Promise<string | null> {
    const c = await this.get(`/api/v1/posts/${encodeURIComponent(urn)}`);
    return chaine(c?.social_id);
  }

  reactions(socialId: string): Promise<PersonneLi[]> {
    return this.pages("reactions", `/api/v1/posts/${encodeURIComponent(socialId)}/reactions`, lireReactions);
  }

  commentaires(socialId: string): Promise<PersonneLi[]> {
    return this.pages("commentaires", `/api/v1/posts/${encodeURIComponent(socialId)}/comments`, lireCommentaires);
  }

  abonnes(): Promise<PersonneLi[]> {
    return this.pages("abonnes", "/api/v1/users/followers", lireAbonnes);
  }
}
