import { describe, expect, it } from "vitest";
import { courbe } from "./courbe";

const s = (lundi: string, faites: number, prevues: number) => ({ lundi, faites, prevues });
const points = (d: string) => d.match(/-?\d+(\.\d+)? -?\d+(\.\d+)?/g)!.map((p) => p.split(" ").map(Number));

describe("courbe fait / prévu", () => {
  it("rien de prévu, ou rien de commencé : rien à dessiner", () => {
    expect(courbe({ semaines: [], aVenir: [], total: 0 })).toBeNull();
    expect(courbe({ semaines: [], aVenir: [], total: 5 })).toBeNull();
    expect(courbe({ semaines: [s("2027-01-04", 0, 0)], aVenir: [], total: 0 })).toBeNull();
  });
  it("une seule semaine : deux points, du départ à maintenant", () => {
    const c = courbe({ semaines: [s("2027-01-04", 2, 3)], aVenir: [], total: 3 })!;
    expect(points(c.fait)).toHaveLength(2);
    expect(points(c.fait)[0][0]).toBeLessThan(points(c.fait)[1][0]);
    expect(points(c.prevu)).toHaveLength(2);
    expect(c.ici.yFait).toBeGreaterThan(c.ici.yPrevu); // moins fait que prévu : plus bas
  });
  it("le fait s'arrête à maintenant, le prévu va jusqu'au bout", () => {
    const c = courbe({ semaines: [s("2027-01-04", 2, 3), s("2027-01-11", 4, 6)], aVenir: [{ lundi: "2027-01-18", prevues: 8 }, { lundi: "2027-01-25", prevues: 10 }], total: 10 })!;
    expect(points(c.fait)).toHaveLength(3);
    expect(points(c.prevu)).toHaveLength(5);
    expect(c.ici.part).toBeCloseTo(0.5);
    expect(points(c.prevu).at(-1)![1]).toBeLessThan(points(c.prevu)[0][1]); // en haut
  });
  it("jamais hors du cadre, même avec plus de fait que prévu", () => {
    const c = courbe({ semaines: [s("2027-01-04", 9, 1)], aVenir: [], total: 9 })!;
    for (const [x, y] of [...points(c.fait), ...points(c.prevu)]) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(470); expect(y).toBeGreaterThanOrEqual(0); expect(y).toBeLessThanOrEqual(120); }
  });
});
