// Communauté (chantier 4) : source Metricool. L'Inbox de l'API publique Metricool (Swagger
// https://app.metricool.com/api/swagger.json : /v2/inbox/post-comments et /v2/inbox/conversations)
// rend les commentaires et messages privés que l'accès Standard de Meta ne rend pas. Le lecteur a la
// même forme que la lecture Instagram directe (le relevé ne change pas) ; l'écrivain répond par
// Metricool. Masquer un commentaire n'existe pas dans l'API : capacité absente.
import type { MessageCommunaute } from "@shared/schema";
import { IgErreur, type CommentaireIg, type KindErreurIg, type MediaIg, type MessagePriveIg } from "./instagram";

const URL_MC = "https://app.metricool.com/api";
const PAGES_MAX = 5;
export type ProviderMc = "INSTAGRAM" | "LINKEDIN";

export interface CxMc { jeton: string; mcUserId: string }
export interface MarqueMcInbox { blogId: string; nom: string; projectId?: number | null }

const iso = (d: string | undefined | null) => (d ? new Date(d).toISOString() : new Date(0).toISOString());

function kindHttp(statut: number): KindErreurIg {
  if (statut === 429) return "limite";
  if (statut === 401 || statut === 403) return "permission";
  return "autre";
}

async function appeler(f: typeof fetch, url: string, cx: CxMc, init: RequestInit = {}): Promise<any> {
  let res: Response;
  try {
    res = await f(url, { ...init, headers: { "X-Mc-Auth": cx.jeton, Accept: "application/json", ...(init.body ? { "Content-Type": "application/json" } : {}) } });
  } catch (e) {
    throw new IgErreur("autre", `réseau : ${(e as Error).message}`);
  }
  const corps: any = await res.json().catch(() => ({}));
  if (!res.ok) throw new IgErreur(kindHttp(res.status), `Metricool HTTP ${res.status} ${corps?.title ?? corps?.detail ?? ""}`.trim());
  return corps;
}

const requete = (cx: CxMc, m: MarqueMcInbox, provider: ProviderMc) =>
  new URLSearchParams({ userId: cx.mcUserId, blogId: m.blogId, provider }).toString();

async function lireTout(f: typeof fetch, cx: CxMc, m: MarqueMcInbox, chemin: string, provider: ProviderMc): Promise<any[]> {
  const sortie: any[] = [];
  let url: string | null = `${URL_MC}/v2/inbox/${chemin}?${requete(cx, m, provider)}`;
  for (let n = 0; n < PAGES_MAX && url; n++) {
    const corps = await appeler(f, url, cx);
    sortie.push(...(corps.data ?? []));
    const suivant = corps.page?.next;
    url = typeof suivant === "string" && suivant.startsWith("http") ? suivant : null;
  }
  return sortie;
}

export function lecteurMetricool(cx: CxMc, marque: MarqueMcInbox, f: typeof fetch = fetch, provider: ProviderMc = "INSTAGRAM") {
  // LinkedIn : l'Inbox Metricool n'a pas de messages privés pour ce réseau (« provider invalid »).
  const messages = provider === "INSTAGRAM";
  let fils: Promise<any[]> | null = null;
  let convs: Promise<any[]> | null = null;
  let self: string | null = null;
  let selfNom: string | null = null;
  const noter = (d: any[]) => {
    self ??= d[0]?.self ?? null;
    if (self && !selfNom) selfNom = d.flatMap((x) => x.participants ?? []).find((p: any) => String(p.id) === self)?.name ?? null;
    return d;
  };
  const lesFils = () => (fils ??= lireTout(f, cx, marque, "post-comments", provider).then(noter));
  const lesConvs = () => (convs ??= (messages ? lireTout(f, cx, marque, "conversations", provider) : Promise.resolve([] as any[])).then(noter));

  return {
    capacites: { commentaires: true, messages, masquer: false },
    /** Identifiant Instagram du compte de la marque (connu après une lecture). */
    selfId: () => self,
    /** Nom affiché du compte de la marque (ses propres réponses portent ce nom sur LinkedIn). */
    selfNom: () => selfNom,
    async mediasRecents(_compteIgId: string, depuis: Date, _token: string): Promise<MediaIg[]> {
      const parMedia = new Map<string, MediaIg>();
      for (const t of await lesFils()) {
        const el = t.root?.element;
        if (!el?.id) continue;
        const quand = iso(t.lastUpdateTime ?? t.creationDate);
        const deja = parMedia.get(el.id);
        if (!deja || deja.timestamp < quand) {
          parMedia.set(el.id, { id: el.id, timestamp: quand, caption: el.text ?? null, permalink: el.link ?? "", thumbnail: el.mediaUrls?.[0] ?? null });
        }
      }
      return Array.from(parMedia.values()).filter((x) => new Date(x.timestamp) >= depuis).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    },
    async commentairesDe(mediaId: string, _token: string): Promise<CommentaireIg[]> {
      const sortie: CommentaireIg[] = [];
      for (const t of await lesFils()) {
        const r = t.root;
        if (r?.element?.id !== mediaId) continue;
        sortie.push({ id: r.id, texte: r.text ?? "", recuLe: iso(r.creationDate), auteurId: r.owner ?? "", auteurHandle: r.owner ?? "", parentId: null });
        for (const c of r.comments ?? []) {
          sortie.push({ id: c.id, texte: c.text ?? "", recuLe: iso(c.creationDate), auteurId: c.owner ?? "", auteurHandle: c.owner ?? "", parentId: c.parentId ?? r.id });
        }
      }
      return sortie;
    },
    async conversationsDepuis(depuis: Date, _token: string): Promise<{ id: string; misAJour: string }[]> {
      return (await lesConvs())
        .map((c) => ({ id: String(c.id), misAJour: iso(c.lastUpdateTime ?? c.creationDate) }))
        .filter((c) => new Date(c.misAJour) >= depuis);
    },
    async messagesDe(conversationId: string, _token: string): Promise<MessagePriveIg[]> {
      const c = (await lesConvs()).find((x) => String(x.id) === conversationId);
      if (!c) return [];
      const noms = new Map<string, string>((c.participants ?? []).map((p: any) => [String(p.id), String(p.name ?? p.id)]));
      return (c.messages ?? [])
        .map((m: any) => ({
          id: String(m.id), texte: m.text ?? "", recuLe: iso(m.publicationDateTime), auteurId: String(m.from ?? ""),
          auteurHandle: noms.get(String(m.from)) ?? String(m.from ?? ""), auteurNom: noms.get(String(m.from)) ?? null,
        }))
        .sort((a: MessagePriveIg, b: MessagePriveIg) => a.recuLe.localeCompare(b.recuLe));
    },
    async masquerCommentaire(): Promise<void> {
      throw new IgErreur("autre", "masquer un commentaire n'existe pas dans l'API Metricool");
    },
    // Pas d'en-têtes d'usage chez Metricool : un 429 lève « limite ».
    usageRecent: () => 0,
    remettreUsage: () => {},
  };
}
export type LecteurMetricool = ReturnType<typeof lecteurMetricool>;

export interface Ecrivain {
  repondre(m: Pick<MessageCommunaute, "type" | "externalId" | "parentExternalId">, texte: string): Promise<{ id: string }>;
  envoyerPrive(m: Pick<MessageCommunaute, "conversationId" | "auteurId">, texte: string): Promise<{ id: string }>;
  supprimer(reponseExternalId: string): Promise<void>;
  /** Absent : la source ne sait pas masquer (le spam est seulement mis de côté). */
  masquer?: (externalId: string, masquer: boolean) => Promise<void>;
}

export function ecrivainMetricool(cx: CxMc, marque: MarqueMcInbox, f: typeof fetch = fetch, provider: ProviderMc = "INSTAGRAM"): Ecrivain {
  const PROVIDER = provider;
  const url = (chemin: string, extra: Record<string, string> = {}) =>
    `${URL_MC}/v2/inbox/${chemin}?${new URLSearchParams({ userId: cx.mcUserId, blogId: marque.blogId, ...extra })}`;
  return {
    async repondre(m, texte) {
      // Instagram n'a qu'un niveau de réponses : on répond au commentaire racine du fil.
      const objectId = m.type === "reponse_commentaire" && m.parentExternalId ? m.parentExternalId : m.externalId;
      const corps = await appeler(f, url("post-comments"), cx, { method: "POST", body: JSON.stringify({ provider: PROVIDER, objectId, text: texte }) });
      return { id: String(corps?.data ?? "") || "inconnu" };
    },
    async envoyerPrive(m, texte) {
      const corps = await appeler(f, url("conversations"), cx, {
        method: "POST", body: JSON.stringify({ provider: PROVIDER, conversationId: m.conversationId, recipient: m.auteurId, text: texte }),
      });
      return { id: String(corps?.data ?? "") || "inconnu" };
    },
    async supprimer(reponseExternalId) {
      await appeler(f, url("post-comments", { provider: PROVIDER, commentId: reponseExternalId }), cx, { method: "DELETE" });
    },
  };
}

/** La marque Metricool d'un compte Instagram : par identifiant Instagram lu, sinon par projet. */
export function choisirMarque<M extends MarqueMcInbox>(
  marques: M[], selfParMarque: Map<string, string>, compte: { accountId: string; projectId: number | null },
): M | null {
  const parId = marques.find((m) => selfParMarque.get(m.blogId) === compte.accountId);
  if (parId) return parId;
  if (compte.projectId == null) return null;
  return marques.find((m) => (m.projectId ?? null) === compte.projectId && !selfParMarque.has(m.blogId)) ?? null;
}
