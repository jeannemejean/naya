import { describe, expect, it } from "vitest";
import { demiJourneesDe, dansLaFenetre, horairesDe, journeeDe, minutesTravaillees } from "./journee";

const h = horairesDe({ workDayStart: "10:00", workDayEnd: "18:00", lunchBreakStart: "12:30", lunchBreakEnd: "14:00" });

describe("journeeDe : ce qu'une journée laisse au travail", () => {
  it("journée complète, focus, déplacement, sans réglage : ses horaires, rien de fermé", () => {
    for (const type of [undefined, null, "full", "deep-work", "travel"]) expect(journeeDe(type, h)).toEqual({ debut: 600, fin: 1080, fermee: null });
  });

  it("matin seulement : la journée finit au déjeuner, l'après-midi est fermé", () => {
    expect(journeeDe("half-am", h)).toEqual({ debut: 600, fin: 750, fermee: { start: 750, end: 1080 } });
  });

  it("après-midi seulement : la journée commence après le déjeuner, le matin est fermé", () => {
    expect(journeeDe("half-pm", h)).toEqual({ debut: 840, fin: 1080, fermee: { start: 600, end: 840 } });
  });

  it("des horaires tout entiers d'un côté du déjeuner : jamais une fenêtre à l'envers", () => {
    const soir = horairesDe({ workDayStart: "15:00", workDayEnd: "20:00" });
    expect(journeeDe("half-am", soir)).toEqual({ debut: 900, fin: 900, fermee: { start: 900, end: 1200 } });
    const tot = horairesDe({ workDayStart: "06:00", workDayEnd: "11:00" });
    expect(journeeDe("half-pm", tot)).toEqual({ debut: 660, fin: 660, fermee: { start: 360, end: 660 } });
  });

  it("préférences absentes ou illisibles : 9 h – 18 h, déjeuner de 12 h à 13 h", () => {
    for (const p of [null, undefined, {}, { workDayStart: "9h", workDayEnd: "" }]) expect(horairesDe(p)).toEqual({ debut: 540, fin: 1080, dejeunerDebut: 720, dejeunerFin: 780 });
  });
});

describe("minutesTravaillees", () => {
  it("la pause ne se retire que si elle tombe dans la journée", () => {
    expect(minutesTravaillees("full", h, true)).toBe(480 - 90);
    expect(minutesTravaillees("full", h, false)).toBe(480);
    expect(minutesTravaillees("half-am", h, true)).toBe(150);
    expect(minutesTravaillees("half-pm", h, true)).toBe(240);
  });
});

describe("dansLaFenetre", () => {
  it("la tâche tient tout entière dans ce que la journée laisse", () => {
    const j = journeeDe("half-am", h);
    expect(dansLaFenetre(690, 60, j)).toBe(true);
    expect(dansLaFenetre(700, 60, j)).toBe(false);
    expect(dansLaFenetre(540, 30, j)).toBe(false);
  });
});

describe("demiJourneesDe", () => {
  it("ne garde que les demi-journées", () => {
    expect(demiJourneesDe([
      { date: "2026-12-28", dayType: "half-am" }, { date: "2026-12-29", dayType: "half-pm" },
      { date: "2026-12-30", dayType: "off", notes: "vacances|half-am" }, { date: "2026-12-31", dayType: "full" },
    ])).toEqual(new Map([["2026-12-28", "half-am"], ["2026-12-29", "half-pm"]]));
  });
});
