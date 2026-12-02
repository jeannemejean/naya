import { describe, it, expect } from "vitest";
import { genrePlan, dependantsAPousser, etalerRetard, echeanceRepoussee } from "./plan";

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

describe("etalerRetard", () => {
  // Jours ouvrés (lun-ven) du mardi 8 déc. 2026 sur 3 semaines.
  const jours: string[] = [];
  for (let i = 0; i <= 21; i++) {
    const d = new Date(Date.parse("2026-12-08T00:00:00Z") + i * 86_400_000);
    if (d.getUTCDay() >= 1 && d.getUTCDay() <= 5) jours.push(d.toISOString().slice(0, 10));
  }
  const lundi = (j: string) => { const d = new Date(j + "T00:00:00Z"); return new Date(d.getTime() - ((d.getUTCDay() + 6) % 7) * 86_400_000).toISOString().slice(0, 10); };

  it("7 manquées à 2 par semaine : 6 rattrapées sur 3 semaines, jamais plus de 2 la même semaine, 1 en trop", () => {
    const r = etalerRetard(7, 2, jours, "2026-12-08");
    expect(r.surplus).toBe(1);
    expect(r.fenetres).toHaveLength(6);
    const parSemaine = new Map<string, number>();
    for (const f of r.fenetres) {
      expect(lundi(f.jourMin)).toBe(lundi(f.jourMax));
      expect(f.jourMin >= "2026-12-08" && f.jourMin <= f.jourMax).toBe(true);
      parSemaine.set(lundi(f.jourMin), (parSemaine.get(lundi(f.jourMin)) ?? 0) + 1);
    }
    expect(parSemaine.size).toBe(3);
    expect(Math.max(...parSemaine.values())).toBe(2);
  });

  it("2 manquées à 1 par semaine : sur 2 semaines différentes", () => {
    const r = etalerRetard(2, 1, jours, "2026-12-08");
    expect(r.surplus).toBe(0);
    expect(new Set(r.fenetres.map((f) => lundi(f.jourMin))).size).toBe(2);
  });

  it("deux rattrapages la même semaine n'ont pas de jour commun", () => {
    const r = etalerRetard(6, 2, jours, "2026-12-08");
    for (let i = 0; i < r.fenetres.length; i++) for (let k = i + 1; k < r.fenetres.length; k++) {
      const a = r.fenetres[i], b = r.fenetres[k];
      expect(a.jourMax < b.jourMin || b.jourMax < a.jourMin).toBe(true);
    }
  });
});

describe("echeanceRepoussee", () => {
  it("3 en trop à 2 par semaine : 2 semaines de plus", () => expect(echeanceRepoussee("2027-03-01", 3, 2)).toBe("2027-03-15"));
});
