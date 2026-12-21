// Envoi à Metricool (spec § 2 et § 4) : les appels d'écriture du planificateur (créer, modifier,
// retirer) et la relecture. `fetch` est injecté : les tests passent un faux, jamais le réseau.
import type { ComptesMarque } from "@shared/envoi-metricool";
import { heureMurale, urlApiMetricool } from "../client";

export interface CxEnvoi { jeton: string; mcUserId: string; blogId: string }
export type EchecMc = { ok: false; raison: "refuse" | "rejete" | "erreur"; message: string | null };
export type PostCree = { ok: true; id: string; uuid: string | null };

const FUSEAU = "Europe/Paris";

async function appel(cx: CxEnvoi, methode: string, chemin: string, f: typeof fetch, extra: Record<string, string> = {}, corps?: unknown):
  Promise<{ ok: true; statut: number; corps: any } | EchecMc | { ok: false; raison: "absent" }> {
  const q = new URLSearchParams({ userId: cx.mcUserId, blogId: cx.blogId, ...extra });
  let res: Response;
  try {
    res = await f(`${urlApiMetricool()}${chemin}?${q}`, {
      method: methode,
      headers: { "X-Mc-Auth": cx.jeton, Accept: "application/json", ...(corps !== undefined ? { "Content-Type": "application/json" } : {}) },
      ...(corps !== undefined ? { body: JSON.stringify(corps) } : {}),
    });
  } catch {
    return { ok: false, raison: "erreur", message: null };
  }
  const lu: any = await res.json().catch(() => null);
  if (res.status === 401 || res.status === 403) return { ok: false, raison: "refuse", message: null };
  if (res.status === 404) return { ok: false, raison: "absent" };
  if (res.status >= 400 && res.status < 500) {
    const m = lu?.message ?? lu?.error ?? lu?.detail ?? lu?.data?.message ?? null;
    return { ok: false, raison: "rejete", message: m == null ? null : String(m).slice(0, 300) };
  }
  if (!res.ok) return { ok: false, raison: "erreur", message: null };
  return { ok: true, statut: res.status, corps: lu };
}

function postRendu(r: Awaited<ReturnType<typeof appel>>): PostCree | EchecMc {
  if (!r.ok) return r.raison === "absent" ? { ok: false, raison: "rejete", message: "post introuvable" } : r;
  const d = r.corps?.data ?? r.corps;
  if (d?.id == null) return { ok: false, raison: "erreur", message: "réponse sans id" };
  return { ok: true, id: String(d.id), uuid: d.uuid ? String(d.uuid) : null };
}

/** POST /v2/scheduler/posts. */
export async function creerPostMc(cx: CxEnvoi, charge: Record<string, unknown>, f: typeof fetch = fetch): Promise<PostCree | EchecMc> {
  return postRendu(await appel(cx, "POST", "/v2/scheduler/posts", f, {}, charge));
}

/** PUT /v2/scheduler/posts/{id} : remplace tout le post ; Metricool rend un nouvel id (même uuid). */
export async function modifierPostMc(cx: CxEnvoi, id: string, charge: Record<string, unknown>, f: typeof fetch = fetch): Promise<PostCree | EchecMc> {
  return postRendu(await appel(cx, "PUT", `/v2/scheduler/posts/${encodeURIComponent(id)}`, f, {}, charge));
}

/** DELETE /v2/scheduler/posts/{id}. Un post déjà absent compte comme retiré (la relecture le confirme). */
export async function supprimerPostMc(cx: CxEnvoi, id: string, f: typeof fetch = fetch): Promise<{ ok: true } | EchecMc> {
  const r = await appel(cx, "DELETE", `/v2/scheduler/posts/${encodeURIComponent(id)}`, f);
  if (r.ok || r.raison === "absent") return { ok: true };
  return r;
}

/** GET /v2/scheduler/posts entre deux instants, en heure de Paris : la liste brute. */
export async function relirePostsMc(cx: CxEnvoi, debut: Date, fin: Date, f: typeof fetch = fetch): Promise<{ ok: true; liste: any[] } | EchecMc> {
  const r = await appel(cx, "GET", "/v2/scheduler/posts", f, { start: heureMurale(debut, FUSEAU), end: heureMurale(fin, FUSEAU), timezone: FUSEAU });
  if (!r.ok) return r.raison === "absent" ? { ok: false, raison: "erreur", message: null } : r;
  const liste = Array.isArray(r.corps?.data) ? r.corps.data : Array.isArray(r.corps) ? r.corps : null;
  return liste ? { ok: true, liste } : { ok: false, raison: "erreur", message: "réponse illisible" };
}

const rempli = (v: unknown) => v != null && String(v).trim() !== "";
/** Les réseaux connectés à une marque (une entrée de /admin/simpleProfiles), noms de Metricool. */
export function reseauxDeMarque(b: Record<string, any>): string[] {
  const r: string[] = [];
  if (rempli(b.instagram)) r.push("instagram");
  if (rempli(b.facebook) || rempli(b.facebookPageId)) r.push("facebook");
  if (rempli(b.linkedinCompany) || rempli(b.inUserId) || rempli(b.linkedInUserProfileURL)) r.push("linkedin");
  if (rempli(b.tiktok)) r.push("tiktok");
  if (rempli(b.youtube)) r.push("youtube");
  if (rempli(b.bluesky) || rempli(b.blueskyHandle)) r.push("bluesky");
  if (rempli(b.threads) || rempli(b.threadsAccountName)) r.push("threads");
  if (rempli(b.twitter)) r.push("twitter");
  if (rempli(b.pinterest)) r.push("pinterest");
  if (rempli(b.gmb)) r.push("gmb");
  return r;
}

/**
 * Le type des comptes d'une marque (spec § 8). `instagramConnectionType` : FACEBOOK_LOGIN (relié à
 * une page Facebook) ou BUSINESS (connexion Instagram seule) ; `tiktokAccountType` : BUSINESS ou
 * PERSONAL ; LinkedIn : l'URN du compte dit `organization` (page) ou `person` (profil). Jamais deviné.
 */
export function comptesDeMarque(b: Record<string, any>): ComptesMarque {
  const c: ComptesMarque = {};
  if (b.instagramConnectionType === "FACEBOOK_LOGIN") c.instagram = "relie";
  else if (b.instagramConnectionType === "BUSINESS") c.instagram = "seul";
  if (b.tiktokAccountType === "BUSINESS") c.tiktok = "pro";
  else if (b.tiktokAccountType === "PERSONAL") c.tiktok = "perso";
  const urn = [b.linkedinCompany, b.inUserId].find((v) => typeof v === "string" && v.startsWith("urn:li:")) as string | undefined;
  if (urn?.startsWith("urn:li:organization:")) c.linkedin = "page";
  else if (urn?.startsWith("urn:li:person:")) c.linkedin = "profil";
  return c;
}

/** Les marques du compte et leurs réseaux (blogId → réseaux). */
export async function reseauxDesMarques(jeton: string, mcUserId: string, f: typeof fetch = fetch): Promise<{ ok: true; parMarque: Map<string, string[]>; comptes: Map<string, ComptesMarque> } | EchecMc> {
  let res: Response;
  try {
    res = await f(`${urlApiMetricool()}/admin/simpleProfiles?${new URLSearchParams({ userId: mcUserId })}`, { headers: { "X-Mc-Auth": jeton, Accept: "application/json" } });
  } catch {
    return { ok: false, raison: "erreur", message: null };
  }
  if (res.status === 401 || res.status === 403) return { ok: false, raison: "refuse", message: null };
  if (!res.ok) return { ok: false, raison: "erreur", message: null };
  const corps: any = await res.json().catch(() => null);
  const liste = Array.isArray(corps) ? corps : Array.isArray(corps?.data) ? corps.data : null;
  if (!liste) return { ok: false, raison: "erreur", message: "réponse illisible" };
  const marques = liste.filter((b: any) => b?.id != null);
  return {
    ok: true,
    parMarque: new Map(marques.map((b: any) => [String(b.id), reseauxDeMarque(b)])),
    comptes: new Map(marques.map((b: any) => [String(b.id), comptesDeMarque(b)])),
  };
}

/** Pourquoi l'appel n'a pas abouti, en clair. */
export function messageEchec(e: EchecMc): string {
  if (e.raison === "refuse") return "Metricool refuse la connexion : reconnecte Metricool dans les réglages.";
  if (e.raison === "rejete") return `Metricool a refusé le post${e.message ? ` : ${e.message}` : "."}`;
  return "Metricool n'a pas répondu.";
}
