import { describe, it, expect } from "vitest";
import { matriceGenerique } from "@shared/meilleures-heures";
import { meilleurCreneau } from "./creneau";

const prefs = { workDays: "mon,tue,wed,thu,fri", workDayStart: "09:00", workDayEnd: "18:00" };
const paris = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris", weekday: "short", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

describe("meilleurCreneau", () => {
  const m = matriceGenerique("linkedin");
  it("vendredi 19 h → le prochain jour ouvré, jamais le week-end, dans les heures de travail", () => {
    const r = meilleurCreneau(new Date("2026-12-11T18:00:00Z"), prefs, m); // vendredi 19 h Paris
    const jour = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(r);
    expect(jour).toBe("2026-12-14");
    const h = Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hourCycle: "h23" }).format(r));
    expect(h).toBeGreaterThanOrEqual(9); expect(h).toBeLessThan(18);
  });
  it("jamais dans le passé, au moins 15 minutes après", () => {
    const maintenant = new Date("2026-12-09T08:00:00Z"); // mercredi 9 h Paris
    expect(meilleurCreneau(maintenant, prefs, m).getTime()).toBeGreaterThanOrEqual(maintenant.getTime() + 15 * 60000);
  });
  it("tombe à l'heure pile, heure de Paris", () => expect(paris(meilleurCreneau(new Date("2026-12-09T08:00:00Z"), prefs, m))).toMatch(/:00$/));
});
