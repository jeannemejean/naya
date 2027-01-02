// Une couleur écrite dans un composant échappe au style aquarelle : elle passe par une variable d'index.css.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { variablesDe } from "./lire-css";

const SRC = "client/src";
// Chaque exception dit pourquoi elle garde ses couleurs.
const EXCEPTIONS: [RegExp, string][] = [
  [/\.test\.tsx?$|lib\/lire-css\.ts$/, "tests"],
  [/pages\/content-calendar-(reseau|platforms)\.ts$/, "couleurs des réseaux"],
  [/(projets\/formulaire|lib\/couleurs-projet)\.ts$/, "couleurs que l'on donne à ses projets"],
  [/cocon\/DecorSaison\.tsx$/, "dessins de saison"],
  [/pages\/(onboarding|landing|welcome|paywall|privacy|terms|mentions-legales|data-deletion)\.tsx$/, "avant la connexion, ou pages légales"],
  [/pages\/(rapport-public|validation-portail)\.tsx$/, "pages lues par les clients"],
  [/atelier\/carte\/image-couverture\.ts$/, "fond blanc d'une image fabriquée, pas de l'écran"],
  [/lib\/appliquer-saison\.ts$/, "un exemple dans un commentaire"],
  [/components\/ui\/chart\.tsx$/, "sélecteurs des couleurs d'origine de la bibliothèque"],
];
// Dégradés qui imitent la marque d'un réseau, et ombre noire sur une image.
const RESEAU = /from-blue-600 to-blue-[78]00|from-neutral-800 to-black|from-purple-500 to-pink-500|from-blue-600 via-indigo-600|drop-shadow\(0_1px_2px_rgb\(0_0_0/;
const EN_DUR = /#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![\w-])|rgba?\(\s*\d|(?<![\w-])(?:bg|text|border(?:-[lrtbxy])?|ring|outline|divide|decoration|accent|from|via|to|fill|stroke)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d+|Questrial|IBM Plex Mono|Cormorant|Petit Formal/;

const fichiers = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? fichiers(join(d, e.name)) : /\.tsx?$/.test(e.name) ? [join(d, e.name)] : []);

describe("aucune couleur ni police écrite en dur", () => {
  it("hors exceptions", () => {
    const trouves = fichiers(SRC).filter((f) => !EXCEPTIONS.some(([r]) => r.test(f))).flatMap((f) =>
      readFileSync(f, "utf8").split("\n").flatMap((l, i) => {
        const nue = l.replace(/^\s*(\/\/|\*|\{?\/\*).*$/, "").replace(/var\(--[\w-]+,[^()]*\)/g, ""); // le repli d'une variable ne sert que sans elle
        return EN_DUR.test(nue) && !RESEAU.test(nue) ? [`${f}:${i + 1}`] : [];
      }));
    expect(trouves).toEqual([]);
  });
  it("chaque variable employée existe", () => {
    const css = readFileSync(`${SRC}/index.css`, "utf8");
    const connues = new Set([...Object.keys(variablesDe(css, ":root")), ...[...css.matchAll(/(--[\w-]+)\s*:/g)].map((m) => m[1])]);
    const manquantes = new Set<string>();
    for (const f of fichiers(SRC).filter((x) => !/\.test\.|\/ui\//.test(x))) {
      const t = readFileSync(f, "utf8");
      for (const [, v] of t.matchAll(/var\((--[\w-]+)\)/g)) if (!connues.has(v) && !new RegExp(`["'\\[]${v}["':]`).test(t) && !/^--(radix|tw|recharts)/.test(v)) manquantes.add(`${v} (${f})`);
    }
    expect([...manquantes]).toEqual([]);
  });
});
