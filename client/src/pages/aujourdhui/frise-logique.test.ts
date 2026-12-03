import { describe, it, expect } from "vitest";
import { dateCourte, libelleCadence, phaseDuJour, reglagesDepuis, type FriseVue } from "./frise-logique";

const t = (k: string, o?: any) => `${k}${o ? JSON.stringify(o) : ""}`;

describe("libelleCadence", () => {
  it("fourchette ou valeur unique, avec la période", () => {
    expect(libelleCadence({ min: 1, max: 2, par: "semaine", unite: "propositions" }, t)).toBe('plan.cadence.fourchette{"min":1,"max":2,"unite":"propositions","par":"plan.periode.semaine"}');
    expect(libelleCadence({ min: 1, max: 1, par: "mois", unite: "pitch" }, t)).toBe('plan.cadence.unique{"n":1,"unite":"pitch","par":"plan.periode.mois"}');
    expect(libelleCadence(null, t)).toBe("plan.cadence.libre");
  });
});

describe("reglagesDepuis", () => {
  const leviers = [{ id: "a", cadence: { min: 1, max: 2 } }, { id: "b", cadence: null }] as any;
  it("vide sans changement", () => expect(reglagesDepuis(leviers, {})).toEqual([]));
  it("seulement ce qui change : éteint, ou cadence différente", () => {
    expect(reglagesDepuis(leviers, { a: { actif: true, cadenceMin: 1 }, b: { actif: false } }))
      .toEqual([{ id: "b", actif: false }]);
    expect(reglagesDepuis(leviers, { a: { actif: true, cadenceMin: 3 } })).toEqual([{ id: "a", actif: true, cadenceMin: 3 }]);
  });
});

describe("phaseDuJour", () => {
  const f = { echeance: "2027-01-31", phases: [{ numero: 1, debut: "2026-12-07", fin: "2026-12-20" }, { numero: 2, debut: "2026-12-21", fin: "2027-01-31" }] } as FriseVue;
  it("la phase qui contient le jour ; null avant ou après", () => {
    expect(phaseDuJour(f, "2026-12-07")).toBe(1);
    expect(phaseDuJour(f, "2026-12-21")).toBe(2);
    expect(phaseDuJour(f, "2027-02-01")).toBeNull();
    expect(phaseDuJour(f, "2026-12-01")).toBeNull();
  });
});

describe("dateCourte", () => {
  it("jour lisible dans la langue, sans décalage de fuseau", () => {
    expect(dateCourte("2026-12-07", "fr")).toBe("7 déc. 2026");
    expect(dateCourte("pas une date", "fr")).toBe("pas une date");
  });
});

import { phaseAConfirmer } from "./frise-logique";
import fr from "@/locales/fr";
import en from "@/locales/en";

describe("phaseAConfirmer (3 déc. 2026)", () => {
  it("la première phase active ou débloquée, par numéro", () => {
    expect(phaseAConfirmer([
      { phase: 2, milestoneId: 23, status: "locked" }, { phase: 1, milestoneId: 22, status: "active" },
    ])).toEqual({ phase: 1, milestoneId: 22 });
    expect(phaseAConfirmer([{ phase: 1, milestoneId: 22, status: "completed" }, { phase: 2, milestoneId: 23, status: "unlocked" }]))
      .toEqual({ phase: 2, milestoneId: 23 });
  });
  it("tout fait, ou rien de lisible : null", () => {
    expect(phaseAConfirmer([{ phase: 1, milestoneId: 22, status: "completed" }])).toBeNull();
    expect(phaseAConfirmer(undefined)).toBeNull();
  });
  it("fr et en ont les clés du bouton", () => {
    for (const l of [fr, en] as any[]) expect(Object.keys(l.plan.confirmerPhase).sort()).toEqual(["bouton", "erreur", "fait"]);
  });
});
