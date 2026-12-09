import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  analyserAutorisation, analyserEnregistrement, hacher, metadataRessource, metadataServeur, nouveauSecret,
  redirectionPermise, signerDemande, verifierDemande, verifierPkce,
} from "./oauth";

const b64url = (b: Buffer) => b.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

describe("connecteur — OAuth pur", () => {
  it("hache en SHA-256 hex, et un secret neuf est long et différent à chaque fois", () => {
    expect(hacher("abc")).toBe(createHash("sha256").update("abc").digest("hex"));
    const a = nouveauSecret(), b = nouveauSecret();
    expect(a).not.toBe(b);
    expect(a.length).toBeGreaterThanOrEqual(40);
  });

  it("PKCE S256 : le vérificateur correspond au défi, et rien d'autre", () => {
    const v = "x".repeat(50);
    const c = b64url(createHash("sha256").update(v).digest());
    expect(verifierPkce(v, c)).toBe(true);
    expect(verifierPkce("y".repeat(50), c)).toBe(false);
    expect(verifierPkce("", c)).toBe(false);
    expect(verifierPkce(v, "")).toBe(false);
  });

  it("adresses de retour : https partout, http seulement en local, jamais de fragment", () => {
    expect(redirectionPermise("https://claude.ai/api/mcp/auth_callback")).toBe(true);
    expect(redirectionPermise("https://chatgpt.com/connector_platform_oauth_redirect")).toBe(true);
    expect(redirectionPermise("http://localhost:33418/callback")).toBe(true);
    expect(redirectionPermise("http://127.0.0.1:1455/auth/callback")).toBe(true);
    expect(redirectionPermise("http://evil.example/cb")).toBe(false);
    expect(redirectionPermise("https://claude.ai/cb#x")).toBe(false);
    expect(redirectionPermise("javascript:alert(1)")).toBe(false);
    expect(redirectionPermise("pas une adresse")).toBe(false);
  });

  it("enregistrement : adresses valides exigées, secret seulement si demandé", () => {
    expect(analyserEnregistrement({ redirect_uris: ["https://claude.ai/cb"], client_name: "Claude" }))
      .toEqual({ redirectUris: ["https://claude.ai/cb"], nom: "Claude", avecSecret: false });
    expect(analyserEnregistrement({ redirect_uris: ["https://chatgpt.com/cb"], token_endpoint_auth_method: "client_secret_post" }))
      .toMatchObject({ avecSecret: true, nom: null });
    expect(analyserEnregistrement({ redirect_uris: [] })).toEqual({ erreur: "invalid_redirect_uri" });
    expect(analyserEnregistrement({ redirect_uris: ["http://evil.example/cb"] })).toEqual({ erreur: "invalid_redirect_uri" });
    expect(analyserEnregistrement({ redirect_uris: Array(11).fill("https://a.b/c") })).toEqual({ erreur: "invalid_redirect_uri" });
    expect(analyserEnregistrement({ redirect_uris: ["https://a.b/c"], client_name: "x".repeat(500) })).toMatchObject({ nom: "x".repeat(100) });
    expect(analyserEnregistrement(null)).toEqual({ erreur: "invalid_client_metadata" });
  });

  it("demande d'autorisation : code + PKCE S256 exigés", () => {
    const base = { response_type: "code", client_id: "c1", redirect_uri: "https://claude.ai/cb", code_challenge: "a".repeat(43), code_challenge_method: "S256", state: "s" };
    expect(analyserAutorisation(base)).toEqual({ clientId: "c1", redirectUri: "https://claude.ai/cb", codeChallenge: "a".repeat(43), state: "s" });
    expect(analyserAutorisation({ ...base, state: undefined })).toMatchObject({ state: null });
    expect(analyserAutorisation({ ...base, response_type: "token" })).toEqual({ erreur: "unsupported_response_type" });
    expect(analyserAutorisation({ ...base, code_challenge_method: "plain" })).toEqual({ erreur: "invalid_request" });
    expect(analyserAutorisation({ ...base, code_challenge: undefined })).toEqual({ erreur: "invalid_request" });
    expect(analyserAutorisation({ ...base, client_id: undefined })).toEqual({ erreur: "invalid_request" });
  });

  it("le formulaire d'accord est signé : liée à l'utilisatrice, à la demande et à l'heure", () => {
    const d = { clientId: "c1", redirectUri: "https://claude.ai/cb", codeChallenge: "a".repeat(43), state: "s" };
    const maintenant = 1_000_000_000_000;
    const sig = signerDemande("secret", "u1", d, maintenant + 600_000);
    expect(verifierDemande("secret", "u1", d, maintenant + 600_000, sig, maintenant)).toBe(true);
    expect(verifierDemande("secret", "u2", d, maintenant + 600_000, sig, maintenant)).toBe(false);
    expect(verifierDemande("secret", "u1", { ...d, redirectUri: "https://claude.ai/autre" }, maintenant + 600_000, sig, maintenant)).toBe(false);
    expect(verifierDemande("autre", "u1", d, maintenant + 600_000, sig, maintenant)).toBe(false);
    expect(verifierDemande("secret", "u1", d, maintenant + 600_000, sig, maintenant + 700_000)).toBe(false);
    expect(verifierDemande("secret", "u1", d, maintenant + 600_000, "zz", maintenant)).toBe(false);
  });

  it("métadonnées : serveur d'autorisation et ressource protégée", () => {
    const s = metadataServeur("https://www.hellonaya.app");
    expect(s).toMatchObject({
      issuer: "https://www.hellonaya.app",
      authorization_endpoint: "https://www.hellonaya.app/oauth/authorize",
      token_endpoint: "https://www.hellonaya.app/oauth/token",
      registration_endpoint: "https://www.hellonaya.app/oauth/register",
      code_challenge_methods_supported: ["S256"],
      grant_types_supported: ["authorization_code", "refresh_token"],
    });
    expect(metadataRessource("https://www.hellonaya.app")).toEqual({
      resource: "https://www.hellonaya.app/mcp",
      authorization_servers: ["https://www.hellonaya.app"],
      bearer_methods_supported: ["header"],
      scopes_supported: ["naya"],
    });
  });
});

describe("connecteur — adresses de retour locales", () => {
  it("en local, le port peut changer (RFC 8252) ; ailleurs, l'adresse doit être exacte", async () => {
    const { redirectionEnregistree } = await import("./oauth");
    expect(redirectionEnregistree(["http://localhost:3000/callback"], "http://localhost:51234/callback")).toBe(true);
    expect(redirectionEnregistree(["http://127.0.0.1/callback"], "http://127.0.0.1:9/callback")).toBe(true);
    expect(redirectionEnregistree(["http://localhost:3000/callback"], "http://localhost:3000/autre")).toBe(false);
    expect(redirectionEnregistree(["http://localhost:3000/callback"], "http://127.0.0.1:3000/callback")).toBe(false);
    expect(redirectionEnregistree(["https://claude.ai/cb"], "https://claude.ai:8443/cb")).toBe(false);
    expect(redirectionEnregistree(["https://claude.ai/cb"], "https://claude.ai/cb")).toBe(true);
    expect(redirectionEnregistree(["https://claude.ai/cb"], "pas une adresse")).toBe(false);
  });
});
