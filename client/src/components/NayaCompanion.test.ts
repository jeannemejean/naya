import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const source = readFileSync(join(__dirname, "NayaCompanion.tsx"), "utf8");

describe("assistant : dates et place à l'écran", () => {
  it("jamais de date en UTC (la veille entre minuit et 2 h du matin à Paris)", () => {
    expect(source).not.toMatch(/toISOString\(\)\.(slice|split)/);
  });
  it("aucun panneau plus large ou plus haut que l'écran (téléphone, petit portable)", () => {
    const largeurs = source.match(/width: 380,/g) ?? [];
    expect((source.match(/maxWidth: 'calc\(100vw/g) ?? []).length).toBe(largeurs.length);
    expect((source.match(/maxHeight: 'min\(\d+px, calc\(100dvh/g) ?? []).length).toBe(largeurs.length);
  });
});
