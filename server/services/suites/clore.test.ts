import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  storage: {
    updateLead: vi.fn(async (): Promise<any> => ({ id: 7, prospectionCampaignId: 5 })),
    getLeadSequenceState: vi.fn(async () => ({ status: "active" })), suspendreSequence: vi.fn(async () => {}),
  },
  archiverTachesDuProspect: vi.fn(async () => {}),
  synchroniser: vi.fn(async () => {}),
}));
vi.mock("../../storage", () => ({ storage: h.storage }));
vi.mock("./taches", () => ({ archiverTachesDuProspect: h.archiverTachesDuProspect, archiverSuitesOuvertes: vi.fn() }));
vi.mock("../prospection-verification", () => ({ synchroniserValidationsProspection: h.synchroniser }));

const { cloreProspect } = await import("./clore");
beforeEach(() => { vi.clearAllMocks(); });

describe("cloreProspect", () => {
  it("l'étape change, la séquence s'arrête, et plus rien ne reste au planning pour ce prospect", async () => {
    expect(await cloreProspect("u1", 7)).toBe(true);
    expect(h.storage.updateLead).toHaveBeenCalledWith(7, "u1", { stage: "no_follow" });
    expect(h.storage.suspendreSequence).toHaveBeenCalledOnce();
    expect(h.archiverTachesDuProspect).toHaveBeenCalledExactlyOnceWith(7, "u1");
  });
  it("le prospect d'une autre : rien n'est touché", async () => {
    h.storage.updateLead.mockResolvedValueOnce(undefined);
    expect(await cloreProspect("u1", 99)).toBe(false);
    expect(h.archiverTachesDuProspect).not.toHaveBeenCalled();
  });
});
