import { describe, it, expect } from "vitest";
import { genrePlan, dependantsAPousser } from "./plan";

describe("genrePlan", () => {
  it("critique, occurrence de levier du plan, ou rien", () => {
    expect(genrePlan({ critique: true, source: "auto" })).toBe("critique");
    expect(genrePlan({ source: "plan_rebours", actionData: { planId: 9, noeud: "presse", cle: "presse|2026-12-07" } }))
      .toEqual({ cadence: { planId: 9, noeud: "presse" } });
    expect(genrePlan({ source: "plan_rebours", actionData: { planId: 9, noeud: "liste-cibles", cle: "liste-cibles|etape" } })).toBeNull();
    expect(genrePlan({ source: "plan_rebours", actionData: { planId: 9, noeud: "relances", cle: "dec|11|relances|5" } })).toBeNull();
    expect(genrePlan({ source: "auto" })).toBeNull();
  });
});

describe("dependantsAPousser", () => {
  const jm = new Map([[1, "2026-12-08"]]);
  const pre = new Map([[1, "t:1"]]);

  it("chaîne A→B→C : B après A, C après B", () => {
    const r = dependantsAPousser(
      [{ taskId: 2, dependsOnTaskId: 1 }, { taskId: 3, dependsOnTaskId: 2 }], pre,
      [{ id: 2, scheduledDate: "2026-12-08" }, { id: 3, scheduledDate: "2026-12-08" }], jm,
    );
    expect(r).toEqual([{ id: 2, apres: "t:1" }, { id: 3, apres: "t:2" }]);
  });

  it("une dépendante prévue après le jour du prérequis, ou faite, ne bouge pas", () => {
    expect(dependantsAPousser([{ taskId: 2, dependsOnTaskId: 1 }], pre, [{ id: 2, scheduledDate: "2026-12-09" }], jm)).toEqual([]);
    expect(dependantsAPousser([{ taskId: 2, dependsOnTaskId: 1 }], pre, [{ id: 2, scheduledDate: "2026-12-08", completed: true }], jm)).toEqual([]);
  });
});
