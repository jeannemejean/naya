import { describe, it, expect } from "vitest";
import { JOURS_CASCADE_MAX, plusLonguePlage, repackEnCascade, type TacheCascade } from "./schedule-repack";

// Journée de Jeanne : 10–18 h, pause 12–14 h. Plus longue plage d'un seul tenant : 14–18 h (4 h).
const OPTS = { dayStartMin: 600, dayEndMin: 1080, lunchStartMin: 720, lunchEndMin: 840, lunchEnabled: true, bufferMin: 10 };
const suivant = (j: string) => {
  const d = new Date(`${j}T12:00:00Z`);
  do d.setUTCDate(d.getUTCDate() + 1); while ([0, 6].includes(d.getUTCDay()));
  return d.toISOString().slice(0, 10);
};
const cascade = (parJour: Record<string, TacheCascade[]>, bloquees: Record<string, Array<{ start: number; end: number }>> = {}, floor?: { jour: string; min: number }) =>
  repackEnCascade({
    parJour: new Map(Object.entries(parJour)), jourSuivant: suivant,
    options: (j) => ({ ...OPTS, blockedRanges: bloquees[j] ?? [], ...(floor?.jour === j ? { floorMin: floor.min } : {}) }),
  });

describe("repackEnCascade", () => {
  it("la plus longue plage d'une journée vide tient compte de la pause", () => {
    expect(plusLonguePlage(OPTS)).toBe(240);
    expect(plusLonguePlage({ ...OPTS, lunchEnabled: false })).toBe(480);
  });

  it("une tâche plus longue que toute plage d'une journée ne part pas de jour en jour (14 déc. 2026 : 2082)", () => {
    const r = cascade({ "2026-12-15": [{ id: 1, startMin: 0, durationMin: 300, unplaced: true }, { id: 2, startMin: 600, durationMin: 60 }] });
    // Elle garde son jour, sans heure (« à caser ») : rien à écrire, elle y était déjà.
    expect(r.positions.has(1)).toBe(false);
    expect(r.sansPlace).toEqual([1]);
  });

  it("avec une heure qui tient dans la journée (une journée de tournage), elle la garde et les autres la contournent", () => {
    const r = cascade({ "2026-12-15": [{ id: 1, startMin: 600, durationMin: 420 }, { id: 2, startMin: 630, durationMin: 30 }] });
    expect(r.positions.has(1)).toBe(false);
    expect(r.positions.get(2)).toEqual({ jour: "2026-12-15", debut: 1020, fin: 1050 });
  });

  it("avec une heure qui la ferait finir après la journée, elle garde son jour sans heure", () => {
    const r = cascade({ "2026-12-15": [{ id: 1, startMin: 900, durationMin: 300 }] });
    expect(r.positions.get(1)).toEqual({ jour: "2026-12-15", debut: null, fin: null });
  });

  it("le débordement va au premier jour qui a la place, en une seule position finale", () => {
    const plein = (id: number): TacheCascade[] => [{ id, startMin: 600, durationMin: 120, rang: 0 }, { id: id + 1, startMin: 840, durationMin: 240, rang: 1 }];
    const r = cascade({
      "2026-12-15": [...plein(10), { id: 1, startMin: 0, durationMin: 60, unplaced: true, rang: 9 }],
      "2026-12-16": plein(20), "2026-12-17": plein(30),
    });
    expect(r.positions.get(1)).toEqual({ jour: "2026-12-18", debut: 600, fin: 660 });
    expect(r.positions.size).toBe(1);
  });

  it("sans place pendant JOURS_CASCADE_MAX jours ouvrés : elle revient à son jour, sans heure, au lieu de disparaître au loin", () => {
    const parJour: Record<string, TacheCascade[]> = {};
    const bloquees: Record<string, Array<{ start: number; end: number }>> = {};
    let j = "2026-12-15";
    for (let i = 0; i < JOURS_CASCADE_MAX + 5; i++) { bloquees[j] = [{ start: 900, end: 960 }]; j = suivant(j); } // 15–16 h pris chaque jour
    parJour["2026-12-15"] = [{ id: 1, startMin: 840, durationMin: 200 }];
    const r = cascade(parJour, bloquees);
    expect(r.positions.get(1)).toEqual({ jour: "2026-12-15", debut: null, fin: null });
    expect(r.sansPlace).toEqual([1]);
  });

  it("une occurrence de rituel ne change jamais de jour (une seule par jour en base)", () => {
    const r = cascade({ "2026-12-15": [{ id: 1, startMin: 0, durationMin: 60, unplaced: true, epinglee: true }] }, {}, { jour: "2026-12-15", min: 1070 });
    expect(r.positions.has(1)).toBe(false);
    expect(r.sansPlace).toEqual([1]);
  });
});
