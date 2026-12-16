import { describe, expect, it, vi } from "vitest";
import { suivreRedimension } from "./time-grid-geometry";

const souris = (type: string, clientY: number) => Object.assign(new Event(type), { clientY });
// 80 px = 1 h dans la grille.
const PX_PAR_MINUTE = 80 / 60;

describe("étirer une tâche dans le planning", () => {
  const etirer = (gestes: number[]) => {
    const page = new EventTarget();
    const apercu = vi.fn(), fin = vi.fn();
    suivreRedimension(page, { departY: 100, duree: 60, pxParMinute: PX_PAR_MINUTE, apercu, fin });
    for (const y of gestes) page.dispatchEvent(souris("mousemove", y));
    page.dispatchEvent(souris("mouseup", gestes[gestes.length - 1] ?? 100));
    page.dispatchEvent(souris("mousemove", 900)); // après le relâchement : plus rien
    return { apercu, fin };
  };

  // Vécu : chaque pixel de souris envoyait une écriture au serveur (et deux relectures du planning).
  it("n'enregistre qu'une fois, au relâchement, et montre la durée pendant le geste", () => {
    const { apercu, fin } = etirer([105, 110, 120, 130, 140]);
    expect(fin.mock.calls).toEqual([[90]]);
    expect(apercu.mock.calls).toEqual([[75], [90]]);
  });
  it("relâcher sans avoir changé la durée n'enregistre rien", () => {
    expect(etirer([]).fin.mock.calls).toEqual([[null]]);
    expect(etirer([140, 100]).fin.mock.calls).toEqual([[null]]);
  });
  it("jamais moins d'un quart d'heure", () => {
    expect(etirer([-500]).fin.mock.calls).toEqual([[15]]);
  });
});
