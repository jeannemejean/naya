import { describe, it, expect, vi } from "vitest";
import { chargerJalonsVisibles, type LecturesJalons } from "./jalons-planning";

const lectures = (surcharge: Partial<LecturesJalons> = {}): LecturesJalons => ({
  getMilestonesDeProjets: vi.fn(async () => [
    { id: 1, projectId: 10, status: "active" },
    { id: 2, projectId: 20, status: "locked" },
    { id: 3, projectId: 20, status: "completed" },
    { id: 4, projectId: 20, status: "skipped" },
  ] as any[]),
  getConditionsDeJalons: vi.fn(async () => new Map([[3, [{ milestoneId: 3 }]]]) as any),
  getMilestoneTaskStats: vi.fn(async () => ({ 1: { dates: [], done: 1, total: 2 } })),
  ...surcharge,
});

describe("chargerJalonsVisibles", () => {
  it("lit tout en trois requêtes, quel que soit le nombre de projets et de jalons", async () => {
    const l = lectures();
    const r = await chargerJalonsVisibles([{ id: 10 }, { id: 20 }], "u", l);
    expect(l.getMilestonesDeProjets).toHaveBeenCalledTimes(1);
    expect(l.getMilestonesDeProjets).toHaveBeenCalledWith([10, 20], "u");
    expect(l.getConditionsDeJalons).toHaveBeenCalledTimes(1);
    expect(l.getConditionsDeJalons).toHaveBeenCalledWith([1, 3]);
    expect(l.getMilestoneTaskStats).toHaveBeenCalledWith("u", [1, 3]);
    expect(r.visibles.map((v) => [v.project.id, v.m.id])).toEqual([[10, 1], [20, 3]]);
  });

  it("garde l'ordre des projets, puis celui des jalons", async () => {
    const r = await chargerJalonsVisibles([{ id: 20 }, { id: 10 }], "u", lectures());
    expect(r.visibles.map((v) => v.m.id)).toEqual([3, 1]);
  });

  it("sans jalon visible, ne lit ni conditions ni avancement", async () => {
    const l = lectures({ getMilestonesDeProjets: vi.fn(async () => [{ id: 2, projectId: 10, status: "locked" }] as any[]) });
    const r = await chargerJalonsVisibles([{ id: 10 }], "u", l);
    expect(r.visibles).toEqual([]);
    expect(l.getConditionsDeJalons).not.toHaveBeenCalled();
  });

  it("conditions ou avancement illisibles : les jalons restent affichés", async () => {
    const l = lectures({
      getConditionsDeJalons: vi.fn(async () => { throw new Error("base lente"); }),
      getMilestoneTaskStats: vi.fn(async () => { throw new Error("base lente"); }),
    });
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const r = await chargerJalonsVisibles([{ id: 10 }, { id: 20 }], "u", l);
    expect(r.visibles).toHaveLength(2);
    expect(r.conditions.size).toBe(0);
    expect(r.stats).toEqual({});
    expect(err).toHaveBeenCalledTimes(2);
    err.mockRestore();
  });

  it("jalons illisibles : aucun jalon, mais le planning s'affiche", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const l = lectures({ getMilestonesDeProjets: vi.fn(async () => { throw new Error("base lente"); }) });
    expect((await chargerJalonsVisibles([{ id: 10 }], "u", l)).visibles).toEqual([]);
    err.mockRestore();
  });
});
