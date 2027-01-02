import { describe, it, expect, vi, beforeEach } from "vitest";

const st = vi.hoisted(() => ({ getUser: vi.fn(), getSubscription: vi.fn() }));
vi.mock("../storage", () => ({ storage: st }));
vi.mock("../auth", () => ({ verifyJWT: () => null }));
import { gateNayaAccess, oublierAcces, DUREE_ACCES_MS } from "./require-subscription";

const passer = async (userId = "u1") => {
  const res: any = { statusCode: 200, status(c: number) { this.statusCode = c; return this; }, json() { return this; } };
  const next = vi.fn();
  await gateNayaAccess({ path: "/api/tasks", session: { userId }, headers: {} }, res, next);
  return { code: res.statusCode, suite: next.mock.calls.length };
};

beforeEach(() => {
  vi.stubEnv("COMPTES_OUVERTS", "true"); // l'abonnement ne compte que si les comptes sont ouverts
  vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-16T10:00:00Z"));
  oublierAcces(); st.getUser.mockReset(); st.getSubscription.mockReset();
  st.getUser.mockResolvedValue({ id: "u1", role: null });
  st.getSubscription.mockResolvedValue({ status: "active", currentPeriodEnd: null });
});

describe("gateNayaAccess", () => {
  it("un accès ouvert n'est relu en base qu'une fois par minute", async () => {
    for (let i = 0; i < 20; i++) expect(await passer()).toEqual({ code: 200, suite: 1 });
    expect(st.getUser).toHaveBeenCalledTimes(1);
    expect(st.getSubscription).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(DUREE_ACCES_MS);
    await passer();
    expect(st.getSubscription).toHaveBeenCalledTimes(2);
  });

  it("dit à isAuthenticated ce qui est déjà vérifié : le compte n'est pas relu une seconde fois", async () => {
    const suivre = async () => {
      const req: any = { path: "/api/tasks", session: { userId: "u1" }, headers: {} };
      await gateNayaAccess(req, {}, vi.fn());
      return req;
    };
    expect((await suivre()).compteLu).toMatchObject({ id: "u1" }); // première fois : la fiche lue est transmise
    expect((await suivre()).compteVerifie).toBe("u1");             // ensuite : vu il y a moins d'une minute
    expect(st.getUser).toHaveBeenCalledTimes(1);
  });

  it("un abonnement résilié ferme l'accès à la relecture suivante", async () => {
    await passer();
    st.getSubscription.mockResolvedValue({ status: "canceled", currentPeriodEnd: null });
    vi.advanceTimersByTime(DUREE_ACCES_MS);
    expect((await passer()).code).toBe(402);
  });

  it("un refus n'est jamais gardé : payer ouvre Naya tout de suite", async () => {
    st.getSubscription.mockResolvedValue(undefined);
    expect((await passer()).code).toBe(402);
    st.getSubscription.mockResolvedValue({ status: "active", currentPeriodEnd: null });
    expect(await passer()).toEqual({ code: 200, suite: 1 });
  });

  it("l'accès de l'une ne vaut pas pour l'autre", async () => {
    await passer("u1");
    st.getSubscription.mockResolvedValue(undefined);
    expect((await passer("u2")).code).toBe(402);
  });

  it("comptes fermés : un abonné qui n'est pas la propriétaire n'est jamais donné pour vérifié", async () => {
    vi.stubEnv("COMPTES_OUVERTS", "");
    for (let i = 0; i < 2; i++) {
      const req: any = { path: "/api/tasks", session: { userId: "u1" }, headers: {} };
      const next = vi.fn();
      await gateNayaAccess(req, {}, next);
      expect(next).toHaveBeenCalled();        // c'est isAuthenticated qui refuse…
      expect(req.compteLu).toMatchObject({ id: "u1" });
      expect(req.compteVerifie).toBeUndefined(); // … et rien ne le lui fait sauter
    }
    vi.unstubAllEnvs();
  });
});
