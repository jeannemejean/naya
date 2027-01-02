import { expect, it, vi } from "vitest";
const st = vi.hoisted(() => ({
  getAccessCodeByCode: vi.fn(async () => ({ id: 1, isActive: true, expiresAt: null, maxRedemptions: null, redemptionCount: 0 })),
  hasRedeemed: vi.fn(async () => false), recordRedemption: vi.fn(), setUserRole: vi.fn(),
  getUser: vi.fn(async (id: string) => ({ id, role: id === "jeanne" ? "owner" : "user" })),
}));
vi.mock("../storage", () => ({ storage: st }));
const { redeemAccessCode } = await import("./billing");

it("un code d'accès ne retire jamais son rôle à la propriétaire : comptes fermés, elle ne pourrait plus entrer", async () => {
  expect(await redeemAccessCode("jeanne", "CODE")).toEqual({ ok: true });
  expect(st.setUserRole).not.toHaveBeenCalled();
  await redeemAccessCode("autre", "CODE");
  expect(st.setUserRole).toHaveBeenCalledWith("autre", "comped");
});
