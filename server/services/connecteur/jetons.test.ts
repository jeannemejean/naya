import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { delivrerCode, echangerCode, enregistrerClient, renouveler, revoquer, verifierAcces, type DepsJetons, type LigneJeton } from "./jetons";
import { hacher } from "./oauth";

function faux() {
  const clients = new Map<string, any>();
  const jetons: LigneJeton[] = [];
  let id = 0;
  const deps: DepsJetons = {
    async lireClient(c) { return clients.get(c) ?? null; },
    async creerClient(l) { clients.set(l.clientId, l); },
    async creerJeton(l) { jetons.push({ ...l, id: ++id, revoqueLe: null, utiliseLe: null }); },
    async lireJeton(h) { return jetons.find((j) => j.hache === h) ?? null; },
    async consommer(i, quand) {
      const j = jetons.find((x) => x.id === i);
      if (!j || j.utiliseLe) return false;
      j.utiliseLe = quand; return true;
    },
    async revoquerJeton(i, quand) { const j = jetons.find((x) => x.id === i); if (j && !j.revoqueLe) j.revoqueLe = quand; },
    async revoquerPaire(u, c, quand) { for (const j of jetons) if (j.userId === u && j.clientId === c && !j.revoqueLe) j.revoqueLe = quand; },
  };
  return { deps, clients, jetons };
}

const V = "v".repeat(60);
const DEFI = createHash("sha256").update(V).digest("base64url");
const T0 = new Date("2026-12-09T12:00:00Z");
const plus = (ms: number) => new Date(T0.getTime() + ms);

async function avecCode(f = faux(), secret = false) {
  const c = await enregistrerClient(f.deps, { redirect_uris: ["https://claude.ai/cb"], client_name: "Claude", ...(secret ? { token_endpoint_auth_method: "client_secret_post" } : {}) }, T0);
  if ("erreur" in c) throw new Error("enregistrement");
  const code = await delivrerCode(f.deps, "u1", { clientId: c.client_id, redirectUri: "https://claude.ai/cb", codeChallenge: DEFI, state: null }, T0);
  return { f, c, code };
}

describe("connecteur — jetons", () => {
  it("enregistre un client public, ou avec secret quand il en demande un (haché seulement)", async () => {
    const f = faux();
    const pub = await enregistrerClient(f.deps, { redirect_uris: ["https://claude.ai/cb"] }, T0);
    expect(pub).toMatchObject({ redirect_uris: ["https://claude.ai/cb"], token_endpoint_auth_method: "none" });
    expect((pub as any).client_secret).toBeUndefined();
    const sec = await enregistrerClient(f.deps, { redirect_uris: ["https://chatgpt.com/cb"], token_endpoint_auth_method: "client_secret_basic" }, T0) as any;
    expect(sec.client_secret).toBeTruthy();
    expect(f.clients.get(sec.client_id).secretHache).toBe(hacher(sec.client_secret));
  });

  it("échange un code une seule fois, avec le bon vérificateur et la même adresse de retour", async () => {
    const { f, c, code } = await avecCode();
    const r = await echangerCode(f.deps, { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" }, plus(1000));
    expect(r).toMatchObject({ token_type: "Bearer", expires_in: 3600 });
    expect(f.jetons.every((j) => j.hache.length === 64)).toBe(true);
    expect(f.jetons.some((j) => j.hache === (r as any).access_token)).toBe(false);
    expect(await verifierAcces(f.deps, (r as any).access_token, plus(2000), () => true)).toBe("u1");
  });

  it("un code rejoué révoque tout ce qu'il a donné", async () => {
    const { f, c, code } = await avecCode();
    const r = await echangerCode(f.deps, { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" }, plus(1000)) as any;
    expect(await echangerCode(f.deps, { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" }, plus(2000))).toEqual({ erreur: "invalid_grant" });
    expect(await verifierAcces(f.deps, r.access_token, plus(3000), () => true)).toBeNull();
  });

  it("refuse un mauvais vérificateur, une autre adresse, un autre client, un code expiré", async () => {
    const { f, c, code } = await avecCode();
    const base = { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" };
    expect(await echangerCode(f.deps, { ...base, code_verifier: "w".repeat(60) }, plus(1000))).toEqual({ erreur: "invalid_grant" });
    const b = await avecCode();
    expect(await echangerCode(b.f.deps, { ...base, code: b.code, client_id: b.c.client_id, redirect_uri: "https://claude.ai/autre" }, plus(1000))).toEqual({ erreur: "invalid_grant" });
    const d = await avecCode();
    expect(await echangerCode(d.f.deps, { ...base, code: d.code, client_id: "inconnu" }, plus(1000))).toEqual({ erreur: "invalid_client" });
    const e = await avecCode();
    expect(await echangerCode(e.f.deps, { ...base, code: e.code, client_id: e.c.client_id }, plus(6 * 60_000))).toEqual({ erreur: "invalid_grant" });
  });

  it("un client à secret doit le donner", async () => {
    const { f, c, code } = await avecCode(faux(), true);
    const base = { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" };
    expect(await echangerCode(f.deps, base, plus(1000))).toEqual({ erreur: "invalid_client" });
    expect(await echangerCode(f.deps, { ...base, client_secret: (c as any).client_secret }, plus(1000))).toMatchObject({ token_type: "Bearer" });
  });

  it("le renouvellement tourne : l'ancien jeton ne sert plus, et le rejouer coupe tout", async () => {
    const { f, c, code } = await avecCode();
    const r1 = await echangerCode(f.deps, { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" }, plus(1000)) as any;
    const r2 = await renouveler(f.deps, { refresh_token: r1.refresh_token, client_id: c.client_id }, plus(2 * 3600_000)) as any;
    expect(r2.access_token).toBeTruthy();
    expect(r2.refresh_token).not.toBe(r1.refresh_token);
    expect(await renouveler(f.deps, { refresh_token: r1.refresh_token, client_id: c.client_id }, plus(3 * 3600_000))).toEqual({ erreur: "invalid_grant" });
    expect(await verifierAcces(f.deps, r2.access_token, plus(2 * 3600_000 + 1000), () => true)).toBeNull();
  });

  it("l'accès expire, se révoque, et s'arrête quand l'interrupteur se coupe", async () => {
    const { f, c, code } = await avecCode();
    const r = await echangerCode(f.deps, { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" }, plus(1000)) as any;
    expect(await verifierAcces(f.deps, r.access_token, plus(3600_000 + 2000), () => true)).toBeNull();
    expect(await verifierAcces(f.deps, r.access_token, plus(2000), () => false)).toBeNull();
    expect(await verifierAcces(f.deps, r.refresh_token, plus(2000), () => true)).toBeNull();
    await revoquer(f.deps, r.access_token, plus(3000));
    expect(await verifierAcces(f.deps, r.access_token, plus(4000), () => true)).toBeNull();
    expect(await verifierAcces(f.deps, "", plus(4000), () => true)).toBeNull();
  });
});

describe("connecteur — relecture", () => {
  it("deux renouvellements simultanés : le second échoue sans tout couper", async () => {
    const { f, c, code } = await avecCode();
    const r1 = await echangerCode(f.deps, { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" }, plus(1000)) as any;
    const r2 = await renouveler(f.deps, { refresh_token: r1.refresh_token, client_id: c.client_id }, plus(3600_000)) as any;
    expect(await renouveler(f.deps, { refresh_token: r1.refresh_token, client_id: c.client_id }, plus(3600_000 + 5000))).toEqual({ erreur: "invalid_grant" });
    expect(await verifierAcces(f.deps, r2.access_token, plus(3600_000 + 6000), () => true)).toBe("u1");
  });

  it("hors interrupteur : ni code échangé, ni renouvellement", async () => {
    const { f, c, code } = await avecCode();
    expect(await echangerCode(f.deps, { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" }, plus(1000), () => false)).toEqual({ erreur: "invalid_grant" });
    const b = await avecCode();
    const r = await echangerCode(b.f.deps, { code: b.code, code_verifier: V, client_id: b.c.client_id, redirect_uri: "https://claude.ai/cb" }, plus(1000)) as any;
    expect(await renouveler(b.f.deps, { refresh_token: r.refresh_token, client_id: b.c.client_id }, plus(2000), () => false)).toEqual({ erreur: "invalid_grant" });
  });

  it("révoquer un jeton de renouvellement coupe aussi l'accès", async () => {
    const { f, c, code } = await avecCode();
    const r = await echangerCode(f.deps, { code, code_verifier: V, client_id: c.client_id, redirect_uri: "https://claude.ai/cb" }, plus(1000)) as any;
    await revoquer(f.deps, r.refresh_token, plus(2000));
    expect(await verifierAcces(f.deps, r.access_token, plus(3000), () => true)).toBeNull();
  });
});
