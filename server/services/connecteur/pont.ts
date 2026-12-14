// Connecteur : le pont vers les routes de Naya (14 déc. 2026).
//
// Claude « appuie sur les mêmes boutons » que l'écran : chaque outil de gestion de la
// prospection appelle, dans ce même serveur, la route HTTP que l'écran appelle, au nom de
// l'utilisatrice du jeton (chemin mobile d'isAuthenticated : JWT). Aucune logique copiée.
// Seules les routes de la liste blanche sont joignables.

export type Methode = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
export type Appeler = (userId: string, methode: Methode, chemin: string, corps?: unknown) => Promise<{ statut: number; corps: any }>;

const N = "\\d+";
const AUTORISES: Array<[Methode, RegExp]> = [
  ["GET", new RegExp(`^/api/leads$`)],
  ["PATCH", new RegExp(`^/api/leads/${N}$`)],
  ["PATCH", new RegExp(`^/api/leads/${N}/brief$`)],
  ["POST", new RegExp(`^/api/leads/(bulk-move|bulk-archive|bulk-delete)$`)],
  ["GET", new RegExp(`^/api/leads/${N}/(step-messages|sequence-state|suivi)$`)],
  ["PUT", new RegExp(`^/api/leads/${N}/step-messages/${N}$`)],
  ["POST", new RegExp(`^/api/leads/${N}/step-messages/${N}/ecarter$`)],
  ["POST", new RegExp(`^/api/leads/${N}/(validate|unvalidate|enroll|unenroll|invitation-acceptee)$`)],
  ["GET", new RegExp(`^/api/reponses(/${N})?$`)],
  ["POST", new RegExp(`^/api/reponses/${N}/(proposition|envoyer|traitee|pas-une-reponse)$`)],
  ["POST", new RegExp(`^/api/reponses/${N}/relances/${N}/(valider|refuser|texte|date|proposition)$`)],
  ["GET", new RegExp(`^/api/prospection/campaigns$`)],
  ["GET", new RegExp(`^/api/prospection/a-faire$`)],
  ["DELETE", new RegExp(`^/api/prospection/campaigns/${N}$`)],
  ["POST", new RegExp(`^/api/prospection/campaigns/${N}/(enroll|salves|routine/run)$`)],
  ["GET", new RegExp(`^/api/prospection/campaigns/${N}/salves$`)],
  ["PATCH", new RegExp(`^/api/prospection/campaigns/${N}/routine$`)],
  ["POST", new RegExp(`^/api/prospection/salves/${N}/arreter$`)],
];

export function cheminAutorise(methode: Methode, chemin: string): boolean {
  if (chemin.includes("..") || chemin.includes("//")) return false;
  const sansRequete = chemin.split("?")[0];
  return AUTORISES.some(([m, re]) => m === methode && re.test(sansRequete));
}

export function creerPont(o: { fetch?: typeof fetch; base?: string; jeton?: (userId: string) => string | Promise<string> } = {}): Appeler {
  const f = o.fetch ?? fetch;
  const base = o.base ?? `http://127.0.0.1:${process.env.PORT || "3000"}`;
  // Import tardif : auth tire la base de données.
  const jeton = o.jeton ?? (async (u: string) => (await import("../../auth")).generateJWT(u));
  // Un cookie de session par utilisatrice : sans lui, chaque appel créerait une session en base.
  const cookies = new Map<string, string>();

  const unAppel = async (userId: string, methode: Methode, chemin: string, corps: unknown, avecCookie: boolean) => {
    // x-forwarded-proto : le cookie de session est « secure » (trust proxy 1) ; sans lui, le serveur
    // n'en pose pas en http interne et chaque appel créerait une session en base.
    const headers: Record<string, string> = { Authorization: `Bearer ${await jeton(userId)}`, accept: "application/json", "x-forwarded-proto": "https" };
    if (corps !== undefined) headers["content-type"] = "application/json";
    const cookie = avecCookie ? cookies.get(userId) : undefined;
    if (cookie) headers.cookie = cookie;
    const r = await f(`${base}${chemin}`, { method: methode, headers, ...(corps !== undefined ? { body: JSON.stringify(corps) } : {}) });
    const sc = r.headers.get("set-cookie");
    const sid = sc?.match(/connect\.sid=[^;]+/)?.[0];
    if (sid) cookies.set(userId, sid);
    const brut = await r.text();
    let lu: any = brut;
    try { lu = brut ? JSON.parse(brut) : null; } catch { /* texte brut */ }
    return { statut: r.status, corps: lu, avaitCookie: !!cookie };
  };

  return async (userId, methode, chemin, corps) => {
    if (!cheminAutorise(methode, chemin)) return { statut: 403, corps: { message: "chemin_refuse" } };
    const r = await unAppel(userId, methode, chemin, corps, true);
    if (r.statut === 401 && r.avaitCookie) {
      cookies.delete(userId);
      const r2 = await unAppel(userId, methode, chemin, corps, false);
      return { statut: r2.statut, corps: r2.corps };
    }
    return { statut: r.statut, corps: r.corps };
  };
}

let defaut: Appeler | null = null;
/** Pont par défaut (serveur courant). */
export const pont: Appeler = (...a) => (defaut ??= creerPont())(...a);
