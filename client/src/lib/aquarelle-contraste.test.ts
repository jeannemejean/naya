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
    ["--sulphur-texte", "--accent"], ["--salvia-texte", "--card"], ["--mauve-texte", "--card"], ["--cle-texte", "--v2-sauge"], ["--urgent-texte", "--urgent-fond"],
    ["--foreground", "--point-prevu"], ["--salvia-texte", "--point-prevu"], ["--texte-externe", "--point-prevu"], ["--point-a-toi-texte", "--point-a-toi"], ["--point-passe-texte", "--point-passe"],
    ["--creneau-nouvelle-texte", "--creme-fonce"], ["--creneau-piste-texte", "--creneau-piste"], ["--chiffre-doux", "--creme-fonce"], ["--salvia-texte", "--fond-jour"], ["--muted-foreground", "--fond-jour"],
    ["--attente-texte", "--attente-fond"], ["--attente-texte-fort", "--attente-fond"], ["--attente-texte", "--attente-fond-fort"], ["--accord-texte", "--accord-fond"], ["--refus-texte", "--refus-fond"],
    ["--accord-texte-vif", "--card"], ["--alerte-texte", "--card"], ["--cle-texte", "--fond-valide"], ["--nuit-texte", "--ardoise-bouton"], ["--nuit-texte", "--ardoise-survol"], ["--nuit-texte", "--olive-survol"],
    ["--voile-35", "--card"], ["--voile-35", "--background"], ["--voile-35", "--voile-06"], ["--salvia-texte", "--voile-10"], ["--muted-foreground", "--voile-06"], ["--jalon-actif-texte", "--card"], ["--jalon-ouvert-texte", "--card"]])(
    "%s sur %s : 4,5 au moins", (t, f) => expect(r(t, f)).toBeGreaterThanOrEqual(4.5));
  it.each([["--contour", "--card"], ["--contour", "--background"], ["--case-contour", "--card"], ["--jauge", "--creux"], ["--jauge-repere", "--creux"], ["--trait-prevu", "--card"], ["--accord-coche", "--card"], ["--agenda-trait", "--card"]])(
    "%s sur %s : 3 au moins", (t, f) => expect(r(t, f)).toBeGreaterThanOrEqual(3));
  it("l'hiver, le fond de neige reste lisible", () => {
    for (const t of ["--foreground", "--muted-foreground", "--primary"]) expect(rapportContraste(c(t), neige["--background"])).toBeGreaterThanOrEqual(4.5);
    expect(rapportContraste(c("--contour"), neige["--background"])).toBeGreaterThanOrEqual(3);
  });
  it("les champs et les interrupteurs éteints se voient sur une carte", () => {
    expect(fichier).toMatch(/\.rounded-champ\.border-0 \{ border: 1px solid var\(--contour\)/);
    expect(fichier).toMatch(/\[role="switch"\]\[data-state="unchecked"\] \{ background: var\(--contour\)/);
  });
  it("supprimer et se tromper ne se confondent pas avec agir", () => {
    expect(c("--destructive")).not.toBe(c("--primary"));
    expect(c("--erreur-texte")).toBe("#9B3422");
    expect(v["--naya-alerte-rgb"]).toBe("155 52 34");
    expect(v["--bon-rgb"]).not.toBe(v["--naya-alerte-rgb"]);
  });
  it("une erreur, un jaune ou un bon chiffre se lisent sur une carte", () => {
    const rgb = (nom: string) => "#" + v[nom].split(" ").map((n) => Number(n).toString(16).padStart(2, "0")).join("");
    for (const x of [rgb("--naya-alerte-rgb"), rgb("--bon-rgb"), c("--erreur-texte"), c("--jaune-lisible")])
      for (const f of ["--card", "--background", "--task-mauve"]) expect(rapportContraste(x, c(f))).toBeGreaterThanOrEqual(4.5);
    expect(fichier).toMatch(/\.text-naya-sulphur \{ color: var\(--jaune-lisible\)/);
  });
  it("au clavier, on voit où l'on est dans le menu, même sur la ligne active", () => {
    expect(fichier).toMatch(/\.menu-aquarelle :is\(a, button\):focus-visible \{ outline: 2px solid var\(--ring\); outline-offset: 2px/);
    expect(r("--ring", "--sidebar-background")).toBeGreaterThanOrEqual(3);
  });
  it("le point « quelque chose t'attend » se voit aussi sur le projet ouvert", () => {
    expect(fichier).toMatch(/a\[aria-current="page"\] \{ --menu-point: var\(--accent\)/);
    expect(r("--accent", "--menu-actif")).toBeGreaterThanOrEqual(3);
  });
  it("les réseaux gardent leurs couleurs (promis à Jeanne)", () => {
    expect(Object.keys(variablesDe(fichier, "html.aquarelle:root")).filter((n) => /reseau/.test(n))).toEqual([]);
  });
  it("fenêtre étroite : pas de paysage discret derrière le titre", () => {
    expect(fichier).toMatch(/@media \(max-width: 1023px\) \{ \.paysage-discret \{ display: none/);
  });
  it("aucun bleu d'avant ne survit, aucune écriture manuscrite", () => {
    const attendues = Object.entries(base).filter(([n, x]) => /#(3957A3|2D4683|1F2B4D|22273A|5A6480|A4BCC8|DCE7ED|2E4652|2B3247|687390|808AA3)|34 39 58|57 87 163|164,? 188,? 200|57, 87, 163|4B5269|6a7f9a|7D8FA8|354963|243450|125 143 168|9AA6C4|E3E8F4|2F3E5C|94a3b8|e2e8f0|6366f1|3b82f6|475569|334155|0f172a|c7d2fe/i.test(x) && resoudre(v[n], v) === x).map(([n]) => n);
    expect(attendues.filter((n) => n !== "--motif" /* plus affiché nulle part */ && !/reseau/.test(n) /* promis inchangées */)).toEqual([]);
    expect(c("--police-titre") + c("--police-texte") + c("--police-accent")).not.toMatch(/Formal|Snell|cursive|Cormorant|Questrial/);
  });
});
