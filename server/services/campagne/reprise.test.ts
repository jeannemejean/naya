import { describe, expect, it, vi } from "vitest";
import { deplacerAuLieuDeCreer, partagerPourRedeployer, resteAPlacer } from "./reprise";

describe("resteAPlacer", () => {
  it("compte par titre, sans casse ni espaces ; un plan illisible ne place rien", () => {
    const plan = [{ title: "Bilan" }, { title: "Tourner" }, { title: "Bilan" }];
    expect(resteAPlacer(plan, [{ title: " bilan" }])).toEqual([{ title: "Tourner" }, { title: "Bilan" }]);
    expect(resteAPlacer(plan, [])).toEqual(plan);
    expect(resteAPlacer(null, [{ title: "Bilan" }])).toEqual([]);
  });
});

describe("redéployer sans rien effacer", () => {
  const plan = [{ title: "Bilan", description: "faire le point" }, { title: "Appeler", description: "la galerie" }, { title: "Écrire", description: "aux clientes" }];
  const t = (id: number, title: string, o = {}) => ({ id, title, description: "", source: "campaign", completed: false, ...o });

  it("faite ou épinglée : elle ne bouge pas ; non faite : déplacée ; absente : créée", () => {
    const r = partagerPourRedeployer(plan, [t(1, "Bilan", { completed: true }), t(2, "appeler ")]);
    expect(r.aPlacer).toEqual([plan[1], plan[2]]);
    expect(r.deplacees).toEqual([{ piece: plan[1], id: 2 }]);
    expect(partagerPourRedeployer(plan, [t(2, "Appeler", { schedulingMode: "fixed" })]).aPlacer).toEqual([plan[0], plan[2]]);
  });
  it("titre réécrit : reconnue par la description du plan, jamais recréée en double", () => {
    const r = partagerPourRedeployer(plan, [t(3, "Appeler Suzanne", { description: "la galerie" })]);
    expect(r.deplacees).toEqual([{ piece: plan[1], id: 3 }]);
  });
  it("une tâche ajoutée par elle, ou l'étape d'un post, ne sert jamais de tâche du plan à déplacer", () => {
    expect(partagerPourRedeployer(plan, [t(4, "Bilan", { contentId: 9 })]).deplacees).toEqual([]);
    const r = partagerPourRedeployer(plan, [t(5, "Bilan", { source: "manual" })]);
    expect([r.deplacees, r.aPlacer]).toEqual([[], [plan[1], plan[2]]]);
  });
  it("déplacer ne change que le créneau, et l'ancien est libre pendant la pose", async () => {
    const deps = {
      createTask: vi.fn(async (x: any) => x), updateTask: vi.fn(async () => ({})),
      getTasksInRange: vi.fn(async () => [{ id: 2 }, { id: 8 }]), findFirstFreeSlot: vi.fn(async () => ({ date: "2026-12-18", time: "16:40" })),
    };
    const d = deplacerAuLieuDeCreer(deps, [{ piece: plan[1], id: 2 }]);
    expect(await d.getTasksInRange("u", "a", "b")).toEqual([{ id: 8 }]);
    await d.createTask({ userId: "u", ...plan[1], scheduledDate: "2026-12-17", scheduledTime: null, estimatedDuration: 45 });
    expect(deps.updateTask).toHaveBeenCalledWith(2, { scheduledDate: "2026-12-18", scheduledTime: "16:40", scheduledEndTime: "17:25" });
    await d.createTask({ userId: "u", ...plan[1] });
    expect(deps.createTask).toHaveBeenCalledTimes(1);
  });
});
