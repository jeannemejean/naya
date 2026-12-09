// Connecteur Naya (spec 2026-12-09) : le cœur pur de l'OAuth 2.1 (enregistrement dynamique, PKCE
// S256, accord signé). Aucune base, aucun réseau : tout ce qui décide d'un accès est testé ici.
import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export const hacher = (s: string): string => createHash("sha256").update(s).digest("hex");
export const nouveauSecret = (): string => randomBytes(32).toString("base64url");

/** PKCE S256 : base64url(SHA-256(vérificateur)) === défi. */
export function verifierPkce(verificateur: string, defi: string): boolean {
  // RFC 7636 : 43 à 128 caractères.
  if (!defi || typeof verificateur !== "string" || verificateur.length < 43 || verificateur.length > 128) return false;
  const calcule = createHash("sha256").update(verificateur).digest("base64url");
  return egal(calcule, defi);
}

export function egal(a: string, b: string): boolean {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

const LOCAUX = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** https partout ; http seulement vers la machine elle-même (Claude Code, Codex) ; jamais de fragment. */
export function redirectionPermise(uri: string): boolean {
  let u: URL;
  try { u = new URL(uri); } catch { return false; }
  if (u.hash) return false;
  if (u.protocol === "https:") return true;
  return u.protocol === "http:" && LOCAUX.has(u.hostname);
}

/** RFC 8252 §7.3 : vers la machine elle-même (http local), le port peut changer d'une connexion à l'autre. */
export function redirectionEnregistree(enregistrees: string[], demandee: string): boolean {
  if (enregistrees.includes(demandee)) return true;
  let d: URL;
  try { d = new URL(demandee); } catch { return false; }
  if (d.protocol !== "http:" || !LOCAUX.has(d.hostname) || d.hash) return false;
  return enregistrees.some((e) => {
    try {
      const u = new URL(e);
      return u.protocol === "http:" && u.hostname === d.hostname && u.pathname === d.pathname && u.search === d.search;
    } catch { return false; }
  });
}

export const MAX_REDIRECTIONS = 10;
const METHODES_SECRET = new Set(["client_secret_post", "client_secret_basic"]);

export function analyserEnregistrement(corps: unknown):
  { redirectUris: string[]; nom: string | null; avecSecret: boolean } | { erreur: "invalid_redirect_uri" | "invalid_client_metadata" } {
  if (!corps || typeof corps !== "object") return { erreur: "invalid_client_metadata" };
  const c = corps as Record<string, unknown>;
  const uris = Array.isArray(c.redirect_uris) ? c.redirect_uris : [];
  if (uris.length === 0 || uris.length > MAX_REDIRECTIONS || !uris.every((u) => typeof u === "string" && u.length <= 500 && redirectionPermise(u))) {
    return { erreur: "invalid_redirect_uri" };
  }
  const nom = typeof c.client_name === "string" && c.client_name.trim() ? c.client_name.trim().slice(0, 100) : null;
  const methode = typeof c.token_endpoint_auth_method === "string" ? c.token_endpoint_auth_method : "none";
  return { redirectUris: Array.from(new Set(uris as string[])), nom, avecSecret: METHODES_SECRET.has(methode) };
}

export interface DemandeAutorisation { clientId: string; redirectUri: string; codeChallenge: string; state: string | null }

export function analyserAutorisation(q: Record<string, unknown>):
  DemandeAutorisation | { erreur: "invalid_request" | "unsupported_response_type" } {
  const s = (k: string) => (typeof q[k] === "string" && (q[k] as string).length <= 2000 ? (q[k] as string) : null);
  if (!s("client_id") || !s("redirect_uri")) return { erreur: "invalid_request" };
  if (s("response_type") !== "code") return { erreur: "unsupported_response_type" };
  const defi = s("code_challenge");
  if (!defi || s("code_challenge_method") !== "S256" || !/^[A-Za-z0-9_-]{43,128}$/.test(defi)) return { erreur: "invalid_request" };
  return { clientId: s("client_id")!, redirectUri: s("redirect_uri")!, codeChallenge: defi, state: s("state") };
}

const charge = (userId: string, d: DemandeAutorisation, expire: number) =>
  JSON.stringify([userId, d.clientId, d.redirectUri, d.codeChallenge, d.state, expire]);

/** Signature du formulaire d'accord : liée à l'utilisatrice, à la demande exacte et à une échéance. */
export function signerDemande(secret: string, userId: string, d: DemandeAutorisation, expire: number): string {
  return createHmac("sha256", secret).update(charge(userId, d, expire)).digest("base64url");
}

export function verifierDemande(secret: string, userId: string, d: DemandeAutorisation, expire: number, sig: string, maintenant: number): boolean {
  if (!Number.isFinite(expire) || maintenant > expire) return false;
  return egal(signerDemande(secret, userId, d, expire), sig ?? "");
}

export function metadataServeur(base: string) {
  return {
    issuer: base,
    authorization_endpoint: `${base}/oauth/authorize`,
    token_endpoint: `${base}/oauth/token`,
    registration_endpoint: `${base}/oauth/register`,
    revocation_endpoint: `${base}/oauth/revoke`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    scopes_supported: ["naya"],
    authorization_response_iss_parameter_supported: true,
  };
}

export function metadataRessource(base: string) {
  return { resource: `${base}/mcp`, authorization_servers: [base], bearer_methods_supported: ["header"], scopes_supported: ["naya"] };
}

export const DUREE_CODE_MS = 5 * 60_000;
export const DUREE_ACCES_MS = 60 * 60_000;
export const DUREE_RENOUVELLEMENT_MS = 90 * 86_400_000;
export const DUREE_ACCORD_MS = 10 * 60_000;
