// Ce que voient tous les comptes hors style aquarelle : ces valeurs ne doivent pas bouger.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import config from "../../../tailwind.config";
import { resoudre, variablesDe } from "./lire-css";

const racine = variablesDe(readFileSync("client/src/index.css", "utf8"), ":root");
const ext = config.theme.extend as any;
const ligne = (c: string) => resoudre(c, racine).replace(" / <alpha-value>", "").toLowerCase();

const ATTENDU: Record<string, string> = {
  "naya.olive": "rgb(34 39 58)", "naya.sulphur": "rgb(164 188 200)", "naya.salvia": "rgb(57 87 163)", "naya.mauve": "rgb(131 57 69)",
  "naya.olive-90": "rgb(34 39 58 / 0.90)", "naya.olive-70": "rgb(34 39 58 / 0.75)", "naya.olive-55": "rgb(34 39 58 / 0.75)",
  "naya.olive-35": "rgb(34 39 58 / 0.35)", "naya.olive-18": "rgb(34 39 58 / 0.18)", "naya.olive-10": "rgb(34 39 58 / 0.10)", "naya.olive-06": "rgb(34 39 58 / 0.06)",
  "cream.dark": "#eee7e2", "cream.light": "#fbf8f5",
  "olive.DEFAULT": "rgb(34 39 58)", "olive.light": "#2b3247", "olive.muted": "#5a6480", "olive.faint": "rgb(34 39 58 / 0.08)",
  "sulphur.DEFAULT": "rgb(164 188 200)", "sulphur.subtle": "rgb(164 188 200 / 0.24)", "sulphur.text": "#2e4652",
  "salvia.DEFAULT": "rgb(57 87 163)", "salvia.subtle": "rgb(57 87 163 / 0.12)", "salvia.text": "#2d4683",
  "mauve.DEFAULT": "rgb(131 57 69)", "mauve.subtle": "rgb(131 57 69 / 0.12)", "mauve.text": "#6e2f3a",
  "task.sulphur": "rgba(164, 188, 200, 0.24)", "task.salvia": "rgba(57, 87, 163, 0.12)", "task.mauve": "rgba(131, 57, 69, 0.12)", "task.olive": "rgba(34, 39, 58, 0.08)",
};

describe("les couleurs d'aujourd'hui", () => {
  it.each(Object.entries(ATTENDU))("%s", (nom, attendu) => {
    const [famille, ton] = nom.split(".");
    const brut: string = ext.colors[famille][ton];
    expect(brut).toContain("var(--"); // réglable, donc jamais écrite en dur
    expect(ligne(brut)).toBe(attendu);
  });
  it.each([["sans", '"Questrial", system-ui, -apple-system, sans-serif'], ["accueil", '"Petit Formal Script", "Snell Roundhand", cursive'], ["intertitre", '"Cormorant Garamond", Georgia, serif']])(
    "police %s", (nom, attendu) => expect(resoudre([].concat(ext.fontFamily[nom]).join(", "), racine)).toBe(attendu));
  it("index.css n'écrit une police ou une couleur que dans ses réglages", () => {
    const css = readFileSync("client/src/index.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
      .replace(/(^|\n)(:root|html|html\.theme-v2)\s*\{[^}]*\}/g, "");
    expect(css.match(/Questrial|Cormorant|Petit Formal|#[0-9a-fA-F]{3,6}\b/g) ?? []).toEqual([]);
  });
});
