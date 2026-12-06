// Communauté (chantier 4) : lecture et écriture des commentaires et messages privés Instagram par
// l'API officielle « Instagram Login » (graph.instagram.com). Tous les appels prennent le jeton du
// compte ; `f` (fetch) est injectable pour les tests. Sous COMMUNAUTE_ENVOI_ESSAI=1, aucune écriture
// ne part (voir `ecritureIg`).
const IG_GRAPH = "https://graph.instagram.com/v23.0";
const PAGES_MAX = 10;

export type KindErreurIg = "limite" | "permission" | "fenetre" | "autre";
export type ErreurIg = { kind: KindErreurIg; message: string };

export class IgErreur extends Error {
  constructor(public kind: KindErreurIg, message: string) {
    super(message);
    this.name = "IgErreur";
  }
}

function classer(e: { code?: number; error_subcode?: number; message?: string }): KindErreurIg {
  const code = e.code ?? 0;
  const message = (e.message ?? "").toLowerCase();
  if (e.error_subcode === 2018278 || message.includes("outside of allowed window")) return "fenetre";
  if ([4, 17, 32, 613].includes(code)) return "limite";
  if ([10, 200, 190].includes(code)) return "permission";
  return "autre";
}

/** Le plus haut pourcentage d'usage lu dans les en-têtes Meta (0 si absents ou illisibles). */
export function usageDe(headers: Headers): number {
  const valeurs: number[] = [];
  const collecter = (v: unknown): void => {
    if (Array.isArray(v)) v.forEach(collecter);
    else if (v && typeof v === "object") {
      for (const [k, x] of Object.entries(v)) {
        if (typeof x === "number" && ["call_count", "total_time", "total_cputime"].includes(k)) valeurs.push(x);
        else if (typeof x === "object") collecter(x);
      }
    }
  };
  for (const nom of ["X-Business-Use-Case-Usage", "X-App-Usage"]) {
    const brut = headers.get(nom);
    if (!brut) continue;
    try { collecter(JSON.parse(brut)); } catch { /* en-tête illisible : ignoré */ }
  }
  return valeurs.length ? Math.max(...valeurs) : 0;
}

// Usage le plus haut observé depuis la dernière remise à zéro (le relevé s'arrête à 80 %).
let usageObserve = 0;
export const usageRecent = (): number => usageObserve;
export const remettreUsage = (): void => { usageObserve = 0; };

async function appeler(url: string, init: RequestInit | undefined, f: typeof fetch): Promise<any> {
  let res: Response;
  try {
    res = await f(url, init);
  } catch (e) {
    throw new IgErreur("autre", `réseau : ${(e as Error).message}`);
  }
  usageObserve = Math.max(usageObserve, usageDe(res.headers));
  const corps: any = await res.json().catch(() => ({}));
  if (!res.ok || corps?.error) {
    const err = corps?.error ?? {};
    throw new IgErreur(classer(err), err.message ?? `HTTP ${res.status}`);
  }
  return corps;
}

const lire = (chemin: string, params: Record<string, string>, token: string, f: typeof fetch) =>
  appeler(`${IG_GRAPH}/${chemin}?${new URLSearchParams({ ...params, access_token: token })}`, undefined, f);

const ecrire = (chemin: string, corps: Record<string, unknown>, token: string, f: typeof fetch) =>
  appeler(`${IG_GRAPH}/${chemin}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...corps, access_token: token }),
  }, f);

export interface MediaIg { id: string; timestamp: string; caption: string | null; permalink: string; thumbnail: string | null }

/** Médias du compte publiés depuis `depuis` (du plus récent au plus ancien, arrêt au premier trop vieux). */
export async function mediasRecents(compteIgId: string, depuis: Date, token: string, f: typeof fetch = fetch): Promise<MediaIg[]> {
  const sortie: MediaIg[] = [];
  let page: any = await lire(`${compteIgId}/media`, { fields: "id,timestamp,caption,permalink,thumbnail_url,media_url", limit: "50" }, token, f);
  for (let n = 0; n < PAGES_MAX; n++) {
    for (const m of page.data ?? []) {
      if (new Date(m.timestamp) < depuis) return sortie;
      sortie.push({ id: m.id, timestamp: m.timestamp, caption: m.caption ?? null, permalink: m.permalink ?? "", thumbnail: m.thumbnail_url ?? m.media_url ?? null });
    }
    if (!page.paging?.next) break;
    page = await appeler(page.paging.next, undefined, f);
  }
  return sortie;
}

export interface CommentaireIg { id: string; texte: string; recuLe: string; auteurId: string; auteurHandle: string; parentId: string | null }

const versCommentaire = (c: any, parentId: string | null): CommentaireIg => ({
  id: c.id, texte: c.text ?? "", recuLe: c.timestamp, auteurId: c.from?.id ?? "", auteurHandle: c.from?.username ?? c.username ?? "", parentId,
});

/** Commentaires d'un média, réponses comprises (aplaties, avec l'id du commentaire parent). */
export async function commentairesDe(mediaId: string, token: string, f: typeof fetch = fetch): Promise<CommentaireIg[]> {
  const sortie: CommentaireIg[] = [];
  let page: any = await lire(`${mediaId}/comments`, {
    fields: "id,text,timestamp,from,username,replies{id,text,timestamp,from,username}", limit: "50",
  }, token, f);
  for (let n = 0; n < PAGES_MAX; n++) {
    for (const c of page.data ?? []) {
      sortie.push(versCommentaire(c, null));
      for (const r of c.replies?.data ?? []) sortie.push(versCommentaire(r, c.id));
    }
    if (!page.paging?.next) break;
    page = await appeler(page.paging.next, undefined, f);
  }
  return sortie;
}

/** Conversations privées mises à jour depuis `depuis`. */
export async function conversationsDepuis(depuis: Date, token: string, f: typeof fetch = fetch): Promise<{ id: string; misAJour: string }[]> {
  const sortie: { id: string; misAJour: string }[] = [];
  let page: any = await lire("me/conversations", { platform: "instagram", fields: "id,updated_time" }, token, f);
  for (let n = 0; n < PAGES_MAX; n++) {
    for (const c of page.data ?? []) {
      if (new Date(c.updated_time) < depuis) return sortie;
      sortie.push({ id: c.id, misAJour: c.updated_time });
    }
    if (!page.paging?.next) break;
    page = await appeler(page.paging.next, undefined, f);
  }
  return sortie;
}

export interface MessagePriveIg { id: string; texte: string; recuLe: string; auteurId: string; auteurHandle: string; auteurNom: string | null }

export async function messagesDe(conversationId: string, token: string, f: typeof fetch = fetch): Promise<MessagePriveIg[]> {
  const corps = await lire(conversationId, { fields: "messages{id,message,created_time,from}" }, token, f);
  return (corps.messages?.data ?? []).map((m: any) => ({
    id: m.id, texte: m.message ?? "", recuLe: m.created_time, auteurId: m.from?.id ?? "", auteurHandle: m.from?.username ?? "", auteurNom: m.from?.name ?? null,
  }));
}

export async function repondreCommentaire(commentId: string, texte: string, token: string, f: typeof fetch = fetch): Promise<{ id: string }> {
  const corps = await ecrire(`${commentId}/replies`, { message: texte }, token, f);
  return { id: String(corps.id) };
}

export async function envoyerMessagePrive(compteIgId: string, destinataireId: string, texte: string, token: string, f: typeof fetch = fetch): Promise<{ id: string }> {
  const corps = await ecrire(`${compteIgId}/messages`, { recipient: { id: destinataireId }, message: { text: texte } }, token, f);
  return { id: String(corps.message_id ?? corps.id) };
}

export async function masquerCommentaire(commentId: string, masquer: boolean, token: string, f: typeof fetch = fetch): Promise<void> {
  await ecrire(commentId, { hide: masquer }, token, f);
}

export async function supprimerCommentaire(commentId: string, token: string, f: typeof fetch = fetch): Promise<void> {
  await appeler(`${IG_GRAPH}/${commentId}?${new URLSearchParams({ access_token: token })}`, { method: "DELETE" }, f);
}

/** Sous COMMUNAUTE_ENVOI_ESSAI=1 : journalise et rend `idEssai` sans appeler Instagram. */
export async function ecritureIg<T>(f: () => Promise<T>, idEssai: T): Promise<T> {
  if (process.env.COMMUNAUTE_ENVOI_ESSAI === "1") {
    console.log("[communaute] essai : écriture Instagram non envoyée");
    return idEssai;
  }
  return f();
}
