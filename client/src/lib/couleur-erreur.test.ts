// Une erreur ou une suppression a sa propre couleur : « mauve » sert aussi à décorer, et sous le style aquarelle il se confond avec les boutons.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { variablesDe } from "./lire-css";

const fichiers = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) =>
  e.isDirectory() ? fichiers(join(d, e.name)) : /\.tsx$/.test(e.name) && !/\.test\./.test(e.name) ? [join(d, e.name)] : []);
const MAUVE = /naya-mauve|--mauve-texte/;
const ERREUR = /Trash2|isError|hasError|erreur|echec:|destructive:|window\.confirm|Supprimer|<AlertTriangle|deleteArticle|atLimit|removePillar/;

it("aucune erreur ni suppression n'emploie la couleur décorative", () => {
  const trouves = fichiers("client/src").flatMap((f) => readFileSync(f, "utf8").split("\n").flatMap((l, i) => (MAUVE.test(l) && ERREUR.test(l) ? [`${f}:${i + 1}`] : [])));
  expect(trouves).toEqual([]);
});
it("bon et mauvais chiffre : deux couleurs faites pour ça", () => {
  expect(readFileSync("client/src/components/mesure/IndicateursCarte.tsx", "utf8")).toMatch(/bon \? "text-naya-bon" : "text-naya-alerte"/);
});
it("sans le style, ces couleurs sont exactement celles d'avant", () => {
  const b = variablesDe(readFileSync("client/src/index.css", "utf8"), ":root");
  expect([b["--naya-alerte-rgb"], b["--erreur-texte"], b["--bon-rgb"]]).toEqual([b["--naya-mauve-rgb"], b["--mauve-texte"], b["--naya-salvia-rgb"]]);
});
