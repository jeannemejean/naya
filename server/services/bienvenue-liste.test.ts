import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rangs: [] as any[], envoi: vi.fn(), message: vi.fn(async () => {}) }));
vi.mock("../db", () => ({ db: { select: () => ({ from: () => ({ innerJoin: () => ({ where: async () => h.rangs }) }) }) } }));
vi.mock("../storage", () => ({ storage: { createPendingMessage: h.message } }));
vi.mock("./unipile-mail", () => ({ sendEmailUnipile: h.envoi }));
const charger = async () => { vi.resetModules(); return import("./bienvenue-liste"); };
const lea = { id: 7, email: "lea@x.fr", langue: "fr" as const, aDecrit: false };

describe("mail de bienvenue de la liste d'attente", () => {
  beforeEach(() => {
    vi.stubEnv("NODE_ENV", "production");
    h.rangs = [{ userId: "jeanne", compte: "gmail-1" }];
    h.envoi.mockReset().mockResolvedValue({ ok: true }); h.message.mockClear();
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks(); });

  it("part une fois, de la boîte de la propriétaire, sans suivi d'ouverture", async () => {
    await (await charger()).envoyerBienvenue(lea);
    expect(h.envoi).toHaveBeenCalledTimes(1);
    const arg = h.envoi.mock.calls[0][0];
    expect(arg).toMatchObject({ accountId: "gmail-1", to: "lea@x.fr", subject: "Tu es sur la liste de Naya" });
    expect(arg.trackingLabel).toBeUndefined();
    expect(h.message).not.toHaveBeenCalled();
  });
  it("rien ne part hors production", async () => {
    vi.stubEnv("NODE_ENV", "development");
    await (await charger()).envoyerBienvenue(lea);
    expect(h.envoi).not.toHaveBeenCalled();
  });
  it("échec, issue inconnue, boîte absente ou panne : pas de second envoi, Jeanne est prévenue", async () => {
    for (const cas of ["refus", "inconnu", "absente", "panne"]) {
      h.envoi.mockReset(); h.message.mockClear();
      h.rangs = [{ userId: "jeanne", compte: cas === "absente" ? null : "gmail-1" }];
      if (cas === "panne") h.envoi.mockRejectedValue(new Error("x"));
      else h.envoi.mockResolvedValue({ ok: false, error: "e", incertain: cas === "inconnu" });
      await (await charger()).envoyerBienvenue(lea);
      expect(h.envoi.mock.calls.length).toBe(cas === "absente" ? 0 : 1);
      expect(h.message).toHaveBeenCalledTimes(1);
    }
  });
  it("au plus soixante mails par heure", async () => {
    const { envoyerBienvenue } = await charger();
    for (let i = 0; i < 61; i++) await envoyerBienvenue({ ...lea, id: i });
    expect(h.envoi).toHaveBeenCalledTimes(60);
    expect(h.message).toHaveBeenCalledTimes(1);
  });
  it("ne redemande pas le projet à qui l'a déjà décrit, et dit toujours comment ne plus rien recevoir", async () => {
    const { corpsBienvenue } = await charger();
    expect(corpsBienvenue("fr", false)).toContain("tu construis quoi");
    expect(corpsBienvenue("fr", true)).not.toContain("tu construis quoi");
    expect(corpsBienvenue("en", true)).not.toContain("what are you building");
    for (const l of ["fr", "en"] as const) expect(corpsBienvenue(l, true)).toContain("stop");
  });
});
