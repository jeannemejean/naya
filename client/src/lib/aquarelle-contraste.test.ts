import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { rapportContraste } from "@shared/saisons";
import { resoudre, variablesDe } from "./lire-css";

const fichier = readFileSync("client/src/aquarelle.css", "utf8");
const base = variablesDe(readFileSync("client/src/index.css", "utf8"), ":root");
const v = { ...base, ...variablesDe(fichier, "html.aquarelle:root") };
const neige = variablesDe(fichier, 'html.aquarelle:root[data-paysage="hiver"], html.aquarelle:root[data-paysage="noel"]');
const c = (nom: string) => resoudre(`var(${nom})`, v);
const r = (a: string, b: string) => rapportContraste(c(a), c(b));

describe("style aquarelle : tout se lit", () => {
  const fonds = ["--background", "--card", "--muted", "--accent", "--v2-rose", "--v2-sauge", "--v2-sable"];
  it.each(fonds.flatMap((f) => [["--foreground", f], ["--muted-foreground", f], ["--primary", f]]))("%s sur %s : 4,5 au moins", (t, f) => {
    expect(r(t, f)).toBeGreaterThanOrEqual(4.5);
  });
  it.each([["--primary-foreground", "--primary"], ["--primary-foreground", "--primaire-survol"], ["--destructive-foreground", "--destructive"], ["--destructive", "--card"],
    ["--destructive", "--background"], ["--menu-actif-texte", "--menu-actif"], ["--menu-texte", "--sidebar-background"], ["--succes-texte", "--succes"],
    ["--task-sulphur-text", "--task-sulphur"], ["--task-salvia-text", "--task-salvia"], ["--task-mauve-text", "--task-mauve"], ["--task-olive-text", "--task-olive"],
    ["--sulphur-texte", "--accent"], ["--salvia-texte", "--card"], ["--mauve-texte", "--card"], ["--cle-texte", "--v2-sauge"], ["--urgent-texte", "--urgent-fond"]])(
    "%s sur %s : 4,5 au moins", (t, f) => expect(r(t, f)).toBeGreaterThanOrEqual(4.5));
  it.each([["--contour", "--card"], ["--contour", "--background"], ["--case-contour", "--card"], ["--jauge", "--creux"], ["--jauge-repere", "--creux"]])(
    "%s sur %s : 3 au moins", (t, f) => expect(r(t, f)).toBeGreaterThanOrEqual(3));
  it("l'hiver, le fond de neige reste lisible", () => {
    for (const t of ["--foreground", "--muted-foreground", "--primary"]) expect(rapportContraste(c(t), neige["--background"])).toBeGreaterThanOrEqual(4.5);
    expect(rapportContraste(c("--contour"), neige["--background"])).toBeGreaterThanOrEqual(3);
  });
  it("supprimer ne se confond pas avec agir", () => expect(c("--destructive")).not.toBe(c("--primary")));
  it("aucun bleu d'avant ne survit, aucune écriture manuscrite", () => {
    const attendues = Object.entries(base).filter(([n, x]) => /#(3957A3|2D4683|1F2B4D|22273A|5A6480|A4BCC8|DCE7ED|2E4652|2B3247|687390|808AA3)|34 39 58|57 87 163|164,? 188,? 200|57, 87, 163/i.test(x) && resoudre(v[n], v) === x).map(([n]) => n);
    expect(attendues.filter((n) => !["--touche-1", "--touche-2", "--motif"].includes(n))).toEqual([]);
    expect(c("--police-titre") + c("--police-texte") + c("--police-accent")).not.toMatch(/Formal|Snell|cursive|Cormorant|Questrial/);
  });
});
