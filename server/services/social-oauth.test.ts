// Portée Instagram du premier commentaire : demandée seulement quand l'app Meta l'a (variable
// INSTAGRAM_COMMENTS_SCOPE=1) — une portée inconnue casserait la connexion Instagram.
import { describe, it, expect, vi, afterEach } from "vitest";

const storage = vi.hoisted(() => ({
  getSocialAccounts: vi.fn(async () => [] as any[]),
  getSocialAccountByPlatform: vi.fn(async () => undefined as any),
  createSocialAccount: vi.fn(async (a: any) => ({ id: 1, ...a })),
  updateSocialAccount: vi.fn(async () => ({})),
}));
vi.mock("../storage", () => ({ storage }));
const { getInstagramAuthUrl, exchangeLinkedInCode, exchangeInstagramCode, exchangeTikTokCode } = await import("./social-oauth");

const portees = () => decodeURIComponent(new URL(getInstagramAuthUrl("s")).searchParams.get("scope") ?? "");

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.clearAllMocks(); });

describe("getInstagramAuthUrl — portée des commentaires", () => {
  it("par défaut : pas de instagram_business_manage_comments", () => {
    vi.stubEnv("IG_APP_ID", "app");
    vi.stubEnv("INSTAGRAM_COMMENTS_SCOPE", "");
    expect(portees()).toBe("instagram_business_basic,instagram_business_content_publish");
  });
  it("INSTAGRAM_COMMENTS_SCOPE=1 : portée ajoutée", () => {
    vi.stubEnv("IG_APP_ID", "app");
    vi.stubEnv("INSTAGRAM_COMMENTS_SCOPE", "1");
    expect(portees()).toContain("instagram_business_manage_comments");
  });
  it("INSTAGRAM_INSIGHTS_SCOPE=1 : portée des statistiques ajoutée ; absente sinon", () => {
    vi.stubEnv("IG_APP_ID", "app");
    vi.stubEnv("INSTAGRAM_INSIGHTS_SCOPE", "");
    expect(portees()).not.toContain("instagram_business_manage_insights");
    vi.stubEnv("INSTAGRAM_INSIGHTS_SCOPE", "1");
    expect(portees()).toContain("instagram_business_manage_insights");
  });
});

describe("exchangeLinkedInCode — projet perso ou client", () => {
  const reponses = (url: string) => {
    if (url.includes("accessToken")) return { access_token: "tok", expires_in: 3600 };
    if (url.includes("/v2/me")) return { id: "me1", localizedFirstName: "Jeanne", localizedLastName: "M" };
    if (url.includes("/rest/organizationAcls")) return { elements: [{ organization: "urn:li:organization:300", role: "ADMINISTRATOR", state: "APPROVED" }] };
    if (url.includes("/organizations/300")) return { id: 300, localizedName: "Marque" };
    return {};
  };
  const brancher = () => vi.stubGlobal("fetch", vi.fn(async (url: string) => ({ ok: true, status: 200, json: async () => reponses(String(url)) })));

  it("projet perso : la page arrive utilisée dans le projet, aucun profil personnel", async () => {
    brancher();
    await exchangeLinkedInCode("u1", "code", 5, { repli: true });
    expect(storage.createSocialAccount).toHaveBeenCalledTimes(1);
    expect(storage.createSocialAccount).toHaveBeenCalledWith(expect.objectContaining({ platform: "linkedin_page_300", projectId: 5, isActive: true }));
  });

  it("projet perso : une page déjà rangée dans le projet est réactivée", async () => {
    brancher();
    storage.getSocialAccountByPlatform.mockResolvedValueOnce({ id: 9, platform: "linkedin_page_300", projectId: 5, isActive: false });
    await exchangeLinkedInCode("u1", "code", 5, { repli: true });
    expect(storage.updateSocialAccount).toHaveBeenCalledWith(9, "u1", expect.objectContaining({ isActive: true }));
  });

  it("une page reçoit le jeton de renouvellement du compte : sans lui, elle meurt au bout de 60 jours alors que le profil vit", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
      ok: true, status: 200,
      json: async () => (String(url).includes("accessToken") ? { access_token: "tok", refresh_token: "ref", expires_in: 3600 } : reponses(String(url))),
    })));
    await exchangeLinkedInCode("u1", "code", 5, { repli: true });
    expect(storage.createSocialAccount).toHaveBeenCalledWith(expect.objectContaining({ platform: "linkedin_page_300", refreshToken: "ref" }));
    storage.getSocialAccountByPlatform.mockResolvedValueOnce({ id: 9, platform: "linkedin_page_300", projectId: 5, isActive: true });
    await exchangeLinkedInCode("u1", "code", 5, { repli: true });
    expect(storage.updateSocialAccount).toHaveBeenCalledWith(9, "u1", expect.objectContaining({ refreshToken: "ref" }));
  });

  it("client (inchangé) : la page arrive en attente", async () => {
    brancher();
    await exchangeLinkedInCode("u1", "code", 7);
    expect(storage.createSocialAccount).toHaveBeenCalledWith(expect.objectContaining({ platform: "linkedin_page_300", projectId: 7, isActive: false }));
  });
});

describe("exchangeInstagramCode — reconnexion", () => {
  const brancher = (permissions?: unknown) => vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = String(url);
    const corps = u.includes("api.instagram.com/oauth/access_token")
      ? { access_token: "court", user_id: "ig6", ...(permissions !== undefined ? { permissions } : {}) }
      : u.includes("ig_exchange_token") ? { access_token: "long", expires_in: 5_000_000 }
      : u.includes("/me?") ? { user_id: "ig6", username: "agencejmd" } : {};
    return { ok: true, status: 200, json: async () => corps };
  }));

  it("compte déjà connecté : les permissions accordées remplacent l'ancienne liste", async () => {
    vi.stubEnv("INSTAGRAM_COMMENTS_SCOPE", "1");
    brancher(["instagram_business_basic", "instagram_business_content_publish", "instagram_business_manage_comments"]);
    storage.getSocialAccountByPlatform.mockResolvedValueOnce({ id: 6, platform: "instagram", projectId: 15, permissions: ["instagram_business_basic"] });
    await exchangeInstagramCode("u1", "code", 15);
    expect(storage.updateSocialAccount).toHaveBeenCalledWith(6, "u1", expect.objectContaining({
      permissions: ["instagram_business_basic", "instagram_business_content_publish", "instagram_business_manage_comments"],
    }));
  });

  it("Instagram ne dit pas les permissions (ou en chaîne) : on garde les portées demandées", async () => {
    vi.stubEnv("INSTAGRAM_COMMENTS_SCOPE", "1");
    brancher();
    storage.getSocialAccountByPlatform.mockResolvedValueOnce({ id: 6, platform: "instagram", projectId: 15 });
    await exchangeInstagramCode("u1", "code", 15);
    expect((storage.updateSocialAccount.mock.calls[0] as any[])[2].permissions).toContain("instagram_business_manage_comments");
    vi.clearAllMocks();
    brancher("instagram_business_basic,instagram_business_manage_comments");
    storage.getSocialAccountByPlatform.mockResolvedValueOnce({ id: 6, platform: "instagram", projectId: 15 });
    await exchangeInstagramCode("u1", "code", 15);
    expect((storage.updateSocialAccount.mock.calls[0] as any[])[2].permissions).toEqual(["instagram_business_basic", "instagram_business_manage_comments"]);
  });
});

describe("exchangeInstagramCode — échéance du jeton", () => {
  const brancher = (echange: () => { ok: boolean; corps: any }) => vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const u = String(url);
    if (u.includes("ig_exchange_token")) { const r = echange(); return { ok: r.ok, status: r.ok ? 200 : 400, json: async () => r.corps }; }
    const corps = u.includes("api.instagram.com/oauth/access_token") ? { access_token: "court", user_id: "ig6" } : { user_id: "ig6", username: "marque" };
    return { ok: true, status: 200, json: async () => corps };
  }));
  const heures = () => {
    const c = storage.createSocialAccount.mock.calls[0][0];
    return { jeton: c.accessToken, h: (c.expiresAt.getTime() - Date.now()) / 3_600_000 };
  };

  it.each([
    ["refus d'Instagram", () => ({ ok: false, corps: { error: { message: "x" } } })],
    ["coupure", () => { throw new Error("fetch failed"); }],
  ])("jeton longue durée non obtenu (%s) : le compte est annoncé pour 1 h, pas pour 60 jours", async (_n, echange) => {
    brancher(echange as any);
    await exchangeInstagramCode("u1", "code", null);
    const r = heures();
    expect(r.jeton).toBe("court");
    expect(r.h).toBeLessThanOrEqual(1);
    expect(r.h).toBeGreaterThan(0.9);
  });

  it("jeton longue durée sans échéance donnée : 60 jours", async () => {
    brancher(() => ({ ok: true, corps: { access_token: "long" } }));
    await exchangeInstagramCode("u1", "code", null);
    const r = heures();
    expect(r.jeton).toBe("long");
    expect(Math.round(r.h / 24)).toBe(60);
  });
});

describe("exchangeTikTokCode — reconnexion", () => {
  const brancher = () => vi.stubGlobal("fetch", vi.fn(async (url: string) => ({
    ok: true, status: 200,
    json: async () => (String(url).includes("/oauth/token/")
      ? { access_token: "neuf", refresh_token: "ref", open_id: "tt1", expires_in: 86400 } : { data: { user: { display_name: "Marque" } } }),
  })));
  it("compte déjà connecté : mis à jour, jamais un second compte à côté du mort", async () => {
    brancher();
    storage.getSocialAccountByPlatform.mockResolvedValueOnce({ id: 12, platform: "tiktok", projectId: null });
    await exchangeTikTokCode("u1", "code");
    expect(storage.createSocialAccount).not.toHaveBeenCalled();
    expect(storage.updateSocialAccount).toHaveBeenCalledWith(12, "u1", expect.objectContaining({ accessToken: "neuf", refreshToken: "ref", accountId: "tt1", isActive: true }));
  });
  it("première connexion : le compte est créé", async () => {
    brancher();
    await exchangeTikTokCode("u1", "code", 7);
    expect(storage.createSocialAccount).toHaveBeenCalledWith(expect.objectContaining({ platform: "tiktok", projectId: 7, accessToken: "neuf" }));
  });
});
