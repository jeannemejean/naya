import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { cn } from "@/lib/utils";

// Les fenêtres passent par un portail : elles ne se rendent pas en HTML statique. On lit donc la classe
// de base dans le fichier, puis on la combine comme le fait le composant.
const base = (fichier: string) => /"(fixed left-\[50%\] top-\[50%\][^"]*)"/.exec(readFileSync(`client/src/components/ui/${fichier}.tsx`, "utf8"))![1];

describe("une fenêtre plus haute que l'écran défile : ses boutons restent atteignables", () => {
  // Vécu : « Nouvelle campagne », « Nouveau projet »… centrées et fixes, sans hauteur maximale, sortaient
  // par le haut ET par le bas d'un petit écran, « Créer » compris.
  it.each(["dialog", "alert-dialog"])("%s : jamais plus haute que l'écran, et défile", (fichier) => {
    const classes = cn(base(fichier), "max-w-md");
    expect(classes).toMatch(/max-h-\[calc\(100dvh-/);
    expect(classes).toContain("overflow-y-auto");
  });
  it("une fenêtre qui fixe sa propre hauteur la garde", () => {
    const classes = cn(base("dialog"), "max-h-[80vh] p-0");
    expect(classes).toContain("max-h-[80vh]");
    expect(classes).not.toContain("100dvh");
  });
  it("le bouton de fermeture se lit en français (lecteur d'écran)", () => {
    for (const f of ["dialog", "sheet"]) expect(readFileSync(`client/src/components/ui/${f}.tsx`, "utf8")).not.toContain(">Close<");
  });
});
