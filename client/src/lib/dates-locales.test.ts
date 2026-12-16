import { afterEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { formatLocalDate, jourLocalDans } from "./dateUtils";
import { cacheNeuf, rendre } from "@/test/rendu";
import { createElement } from "react";
import PlanningStartBanner from "@/components/PlanningStartBanner";

process.env.TZ = "Europe/Paris";
afterEach(() => vi.useRealTimers());

describe("le jour de Jeanne est celui de Paris, pas celui de Londres", () => {
  it("00 h 30 le 16 : la date d'un toISOString est encore le 15", () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T23:30:00Z") });
    expect(formatLocalDate(new Date())).toBe("2026-12-16");
    expect(new Date().toISOString().slice(0, 10)).toBe("2026-12-15");
  });

  it("le planning qui démarre aujourd'hui n'est plus « en pause » après minuit", () => {
    vi.useFakeTimers({ now: new Date("2026-12-15T23:30:00Z") });
    const cache = cacheNeuf();
    cache.setQueryData(["/api/preferences"], { planningStartDate: "2026-12-16" });
    expect(rendre(createElement(PlanningStartBanner), cache)).toBe("");
  });

  it("aucun écran ne lit plus le jour avec toISOString (faux de minuit à 1 h ou 2 h)", () => {
    const fichiers = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) =>
      f.isDirectory() ? fichiers(join(d, f.name)) : /\.tsx?$/.test(f.name) && !/\.test\./.test(f.name) ? [join(d, f.name)] : []);
    // Dates construites à midi UTC, puis avancées jour par jour : là, toISOString est juste.
    const permis = ["client/src/pages/aujourdhui/fil-logique.ts", "client/src/components/schedule-preview.tsx" /* plus affiché nulle part */];
    const fautifs = fichiers("client/src").filter((f) => !permis.includes(f)
      && /toISOString\(\)\s*\.(slice\(0, ?10\)|split\(['"]T['"]\))/.test(readFileSync(f, "utf8")));
    expect(fautifs).toEqual([]);
  });
});

describe("jourLocalDans", () => {
  it("le lendemain d'un changement d'heure est bien le lendemain (jour de 25 h)", () => {
    expect(jourLocalDans(1, new Date("2026-10-24T22:15:00Z"))).toBe("2026-10-26"); // dimanche 25, 0 h 15
    expect(jourLocalDans(7, new Date("2026-03-28T23:30:00Z"))).toBe("2026-04-05"); // dimanche 29, 0 h 30
  });
});
