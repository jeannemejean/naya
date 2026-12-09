// Connecteur Naya (spec 2026-12-09) : clients, codes et jetons. Seuls les hachés sont gardés ;
// un code ou un jeton de renouvellement rejoué coupe tout ce que ce client a reçu de l'utilisatrice.
import { randomUUID } from "node:crypto";
import {
  analyserEnregistrement, DUREE_ACCES_MS, egal, DUREE_CODE_MS, DUREE_RENOUVELLEMENT_MS, hacher, nouveauSecret, verifierPkce,
  type DemandeAutorisation,
} from "./oauth";

export type TypeJeton = "code" | "acces" | "renouvellement";
export interface ClientConnecteur { clientId: string; nom: string | null; redirectUris: string[]; secretHache: string | null }
export interface LigneJeton {
  id: number; hache: string; type: TypeJeton; userId: string; clientId: string;
  codeChallenge: string | null; redirectUri: string | null; expireA: Date; revoqueLe: Date | null; utiliseLe: Date | null;
}

export interface DepsJetons {
  lireClient(clientId: string): Promise<ClientConnecteur | null>;
  creerClient(c: ClientConnecteur): Promise<void>;
  creerJeton(j: Omit<LigneJeton, "id" | "revoqueLe" | "utiliseLe">): Promise<void>;
  lireJeton(hache: string): Promise<LigneJeton | null>;
  /** Marque le jeton utilisé ; faux s'il l'était déjà (atomique en base). */
  consommer(id: number, quand: Date): Promise<boolean>;
  revoquerJeton(id: number, quand: Date): Promise<void>;
  revoquerPaire(userId: string, clientId: string, quand: Date): Promise<void>;
}

/** Deux appels qui renouvellent en même temps (ou une réponse perdue puis rejouée) : pas une fuite. */
export const GRACE_RENOUVELLEMENT_MS = 60_000;
const tous = () => true;

type Erreur = { erreur: "invalid_grant" | "invalid_client" | "invalid_request" };

export async function enregistrerClient(deps: DepsJetons, corps: unknown, maintenant: Date) {
  const a = analyserEnregistrement(corps);
  if ("erreur" in a) return a;
  const clientId = randomUUID();
  const secret = a.avecSecret ? nouveauSecret() : null;
  await deps.creerClient({ clientId, nom: a.nom, redirectUris: a.redirectUris, secretHache: secret ? hacher(secret) : null });
  const methode = a.avecSecret ? ((corps as any).token_endpoint_auth_method as string) : "none";
  return {
    client_id: clientId,
    ...(secret ? { client_secret: secret, client_secret_expires_at: 0 } : {}),
    client_id_issued_at: Math.floor(maintenant.getTime() / 1000),
    client_name: a.nom ?? undefined,
    redirect_uris: a.redirectUris,
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: methode,
  };
}

export async function delivrerCode(deps: DepsJetons, userId: string, d: DemandeAutorisation, maintenant: Date): Promise<string> {
  const code = nouveauSecret();
  await deps.creerJeton({
    hache: hacher(code), type: "code", userId, clientId: d.clientId, codeChallenge: d.codeChallenge,
    redirectUri: d.redirectUri, expireA: new Date(maintenant.getTime() + DUREE_CODE_MS),
  });
  return code;
}

async function clientAuthentifie(deps: DepsJetons, clientId: unknown, secret: unknown): Promise<ClientConnecteur | null> {
  if (typeof clientId !== "string" || !clientId) return null;
  const c = await deps.lireClient(clientId);
  if (!c) return null;
  if (c.secretHache && (typeof secret !== "string" || !egal(hacher(secret), c.secretHache))) return null;
  return c;
}

async function paireDeJetons(deps: DepsJetons, userId: string, clientId: string, maintenant: Date) {
  const acces = nouveauSecret(), renouv = nouveauSecret();
  const t = maintenant.getTime();
  await deps.creerJeton({ hache: hacher(acces), type: "acces", userId, clientId, codeChallenge: null, redirectUri: null, expireA: new Date(t + DUREE_ACCES_MS) });
  await deps.creerJeton({ hache: hacher(renouv), type: "renouvellement", userId, clientId, codeChallenge: null, redirectUri: null, expireA: new Date(t + DUREE_RENOUVELLEMENT_MS) });
  return { access_token: acces, token_type: "Bearer" as const, expires_in: DUREE_ACCES_MS / 1000, refresh_token: renouv, scope: "naya" };
}

export async function echangerCode(
  deps: DepsJetons,
  p: { code?: unknown; code_verifier?: unknown; client_id?: unknown; redirect_uri?: unknown; client_secret?: unknown },
  maintenant: Date,
  actif: (userId: string) => boolean = tous,
) {
  const client = await clientAuthentifie(deps, p.client_id, p.client_secret);
  if (!client) return { erreur: "invalid_client" } as Erreur;
  if (typeof p.code !== "string" || typeof p.code_verifier !== "string") return { erreur: "invalid_grant" } as Erreur;
  const j = await deps.lireJeton(hacher(p.code));
  if (!j || j.type !== "code" || j.clientId !== client.clientId) return { erreur: "invalid_grant" } as Erreur;
  if (j.utiliseLe || j.revoqueLe) {
    // Rejoué : le code a peut-être fuité ; tout ce qu'il a donné est coupé.
    await deps.revoquerPaire(j.userId, j.clientId, maintenant);
    return { erreur: "invalid_grant" } as Erreur;
  }
  if (j.expireA.getTime() <= maintenant.getTime()) return { erreur: "invalid_grant" } as Erreur;
  if (p.redirect_uri !== j.redirectUri || !verifierPkce(p.code_verifier, j.codeChallenge ?? "")) return { erreur: "invalid_grant" } as Erreur;
  if (!actif(j.userId)) return { erreur: "invalid_grant" } as Erreur;
  if (!(await deps.consommer(j.id, maintenant))) {
    await deps.revoquerPaire(j.userId, j.clientId, maintenant);
    return { erreur: "invalid_grant" } as Erreur;
  }
  return paireDeJetons(deps, j.userId, client.clientId, maintenant);
}

export async function renouveler(
  deps: DepsJetons, p: { refresh_token?: unknown; client_id?: unknown; client_secret?: unknown }, maintenant: Date,
  actif: (userId: string) => boolean = tous,
) {
  const client = await clientAuthentifie(deps, p.client_id, p.client_secret);
  if (!client) return { erreur: "invalid_client" } as Erreur;
  if (typeof p.refresh_token !== "string") return { erreur: "invalid_grant" } as Erreur;
  const j = await deps.lireJeton(hacher(p.refresh_token));
  if (!j || j.type !== "renouvellement" || j.clientId !== client.clientId) return { erreur: "invalid_grant" } as Erreur;
  if (j.utiliseLe && !j.revoqueLe && maintenant.getTime() - j.utiliseLe.getTime() < GRACE_RENOUVELLEMENT_MS) return { erreur: "invalid_grant" } as Erreur;
  if (j.utiliseLe || j.revoqueLe) {
    await deps.revoquerPaire(j.userId, j.clientId, maintenant);
    return { erreur: "invalid_grant" } as Erreur;
  }
  if (j.expireA.getTime() <= maintenant.getTime() || !actif(j.userId)) return { erreur: "invalid_grant" } as Erreur;
  // Perdu à la course : l'autre appel vient de le consommer ; on ne coupe rien.
  if (!(await deps.consommer(j.id, maintenant))) return { erreur: "invalid_grant" } as Erreur;
  return paireDeJetons(deps, j.userId, client.clientId, maintenant);
}

/** L'utilisatrice d'un jeton d'accès valide, ou null. `actif` : l'interrupteur, relu à chaque appel. */
export async function verifierAcces(deps: DepsJetons, jeton: string, maintenant: Date, actif: (userId: string) => boolean): Promise<string | null> {
  if (!jeton) return null;
  const j = await deps.lireJeton(hacher(jeton));
  if (!j || j.type !== "acces" || j.revoqueLe || j.expireA.getTime() <= maintenant.getTime()) return null;
  return actif(j.userId) ? j.userId : null;
}

/** RFC 7009 : révoquer un jeton inconnu n'est pas une erreur. */
export async function revoquer(deps: DepsJetons, jeton: unknown, maintenant: Date): Promise<void> {
  if (typeof jeton !== "string" || !jeton) return;
  const j = await deps.lireJeton(hacher(jeton));
  if (!j || j.type === "code") return;
  // Révoquer le renouvellement coupe aussi l'accès en cours (RFC 7009).
  if (j.type === "renouvellement") await deps.revoquerPaire(j.userId, j.clientId, maintenant);
  else await deps.revoquerJeton(j.id, maintenant);
}
