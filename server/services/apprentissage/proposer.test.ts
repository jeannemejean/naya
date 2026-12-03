import { describe, it, expect, vi } from "vitest";
import { proposerCorrectionsProfil, type DepsProposer } from "./proposer";

const MAINTENANT = new Date("2026-12-07T06:00:00Z");
const PREFS = { debut: 540, fin: 1080, dejeunerDebut: 720, dejeunerFin: 780, dejeuner: true, respiration: 10 };
const aprem = (jour: number) => ({ scheduledDate: `2026-11-${String(jour).padStart(2, "0")}`, completedAt: new Date(Date.UTC(2026, 10, jour, 14, 0)), contentId: null, type: "planning", taskEnergyType: "creative", source: "generated" });
const COCHEES = Array.from({ length: 10 }, (_, i) => aprem(10 + i));

function deps(o: Partial<DepsProposer> = {}): DepsProposer & { proposer: any; cochees: any } {
  return {
    profil: async () => ({ creation: "matin" }),
    prefs: async () => PREFS,
    cochees: vi.fn(async () => COCHEES),
    dejaProposees: async () => [],
    proposer: vi.fn(async () => ({ id: 1 })),
    ...o,
  } as any;
}

describe("proposerCorrectionsProfil", () => {
  it("seuil atteint : une proposition", async () => {
    const d = deps();
    expect(await proposerCorrectionsProfil("u", MAINTENANT, d)).toEqual({ proposees: 1 });
    expect(d.proposer).toHaveBeenCalledWith("u", { nature: "creation", moment: "apres_midi", n: 10, total: 10 }, MAINTENANT);
  });
  it("nature proposée il y a 30 jours (refusée ou en attente) : rien ; il y a 61 jours : de nouveau", async () => {
    const vu = (jours: number) => async (_u: string, depuis: Date) =>
      new Date(MAINTENANT.getTime() - jours * 86_400_000) >= depuis ? [{ nature: "creation" }] : [];
    expect((await proposerCorrectionsProfil("u", MAINTENANT, deps({ dejaProposees: vu(30) }))).proposees).toBe(0);
    expect((await proposerCorrectionsProfil("u", MAINTENANT, deps({ dejaProposees: vu(61) }))).proposees).toBe(1);
  });
  it("profil jamais donné : rien, les cochages ne sont pas lus", async () => {
    const d = deps({ profil: async () => null });
    expect((await proposerCorrectionsProfil("u", MAINTENANT, d)).proposees).toBe(0);
    expect(d.cochees).not.toHaveBeenCalled();
  });
  it("un échec de proposition n'empêche pas les autres natures", async () => {
    const prosp = Array.from({ length: 10 }, (_, i) => ({ ...aprem(10 + i), taskEnergyType: "social" }));
    const proposer = vi.fn().mockRejectedValueOnce(new Error("x")).mockResolvedValue({ id: 2 });
    const r = await proposerCorrectionsProfil("u", MAINTENANT, deps({ cochees: async () => [...COCHEES, ...prosp], proposer }));
    expect(proposer).toHaveBeenCalledTimes(2);
    expect(r.proposees).toBe(1);
  });
});
