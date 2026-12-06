import { describe, expect, it, vi } from "vitest";
import { doitRelever, tourCommunaute, type DepsTour } from "./planificateur";

const min = 60_000;

describe("doitRelever", () => {
  it("le jour (14 h Paris) : 15 min", () => {
    const t = new Date("2026-12-07T13:00:00Z");
    expect(doitRelever(t, null)).toBe(true);
    expect(doitRelever(t, new Date(t.getTime() - 10 * min))).toBe(false);
    expect(doitRelever(t, new Date(t.getTime() - 16 * min))).toBe(true);
  });
  it("la nuit (2 h Paris) : 60 min", () => {
    const t = new Date("2026-12-07T01:00:00Z");
    expect(doitRelever(t, new Date(t.getTime() - 40 * min))).toBe(false);
    expect(doitRelever(t, new Date(t.getTime() - 61 * min))).toBe(true);
  });
  it("7 h Paris compte comme le jour", () => {
    const t = new Date("2026-12-07T06:10:00Z");
    expect(doitRelever(t, new Date(t.getTime() - 16 * min))).toBe(true);
  });
});

function deps(o: Partial<DepsTour> = {}): DepsTour {
  return {
    utilisateurs: () => ["u1", "u2"],
    actif: (u) => u === "u1",
    comptes: vi.fn(async () => [{ id: 6 } as any, { id: 7 } as any]),
    relever: vi.fn(async () => ({ nouveaux: 0, reportes: false })),
    passerEnvois: vi.fn(async () => ({ envoyes: 0, abandons: 0 })),
    passerFenetres: vi.fn(async () => 0),
    synchroniser: vi.fn(async () => {}),
    derniers: new Map(),
    ...o,
  };
}

describe("tourCommunaute", () => {
  const t = new Date("2026-12-07T13:00:00Z");
  it("utilisatrice hors liste → aucun relevé", async () => {
    const d = deps();
    await tourCommunaute(d, t);
    expect(d.comptes).toHaveBeenCalledTimes(1);
    expect(d.comptes).toHaveBeenCalledWith("u1");
    expect(d.relever).toHaveBeenCalledTimes(2);
    expect(d.passerEnvois).toHaveBeenCalledWith("u1");
    expect(d.synchroniser).toHaveBeenCalledWith("u1");
  });
  it("relevé récent → pas relu ; une erreur de compte ne bloque pas les autres", async () => {
    const d = deps({ derniers: new Map([[6, new Date(t.getTime() - 5 * min)]]) });
    await tourCommunaute(d, t);
    expect(d.relever).toHaveBeenCalledTimes(1);
    const d2 = deps({ relever: vi.fn(async (c: any) => { if (c.id === 6) throw new Error("boom"); return { nouveaux: 0, reportes: false }; }) });
    await tourCommunaute(d2, t);
    expect(d2.relever).toHaveBeenCalledTimes(2);
    expect(d2.synchroniser).toHaveBeenCalled();
  });
  it("relevé reporté → l'heure du dernier relevé n'avance pas", async () => {
    const d = deps({ relever: vi.fn(async () => ({ nouveaux: 0, reportes: true })) });
    await tourCommunaute(d, t);
    expect(d.derniers.size).toBe(0);
  });
});
