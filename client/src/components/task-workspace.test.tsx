import { describe, expect, it, vi } from "vitest";
import { createElement, type ReactNode } from "react";

// La fiche s'ouvre dans un portail, absent du rendu statique : on garde le contenu, sans le portail.
vi.mock("@/components/ui/sheet", () => {
  const boite = ({ children, className }: { children?: ReactNode; className?: string }) => createElement("div", { className }, children);
  return { Sheet: boite, SheetContent: boite, SheetHeader: boite, SheetTitle: boite };
});
const { default: TaskWorkspace } = await import("./task-workspace");
const { rendre } = await import("@/test/rendu");

/** Classes des balises qui contiennent `repere`, de la plus large à la plus proche. */
function ancetres(html: string, repere: string): string[] {
  const avant = html.slice(0, html.indexOf(repere));
  const pile: string[] = [];
  for (const m of avant.matchAll(/<(\/?)([a-z0-9]+)([^>]*?)(\/?)>/g)) {
    if (["path", "input", "img", "br", "circle", "rect", "line", "polyline", "polygon"].includes(m[2])) { if (!m[1] && !m[4] && ["path", "circle", "rect", "line", "polyline", "polygon"].includes(m[2])) pile.push(""); else if (m[1]) pile.pop(); continue; }
    if (m[1]) pile.pop(); else if (!m[4]) pile.push(/class="([^"]*)"/.exec(m[3])?.[1] ?? "");
  }
  return pile;
}

describe("la fiche d'une tâche défile en entier", () => {
  const tache = { id: 4, title: "Rédiger la page de vente", description: "CONSIGNE ".repeat(400), completed: false, source: "manual", type: "content" };
  const html = rendre(createElement(TaskWorkspace as any, { task: tache, project: null, open: true, onClose: () => {}, onBasculer: () => {} }));

  it("une longue consigne défile avec le dépôt, au lieu de le pousser hors de l'écran", () => {
    const consigne = ancetres(html, "CONSIGNE");
    const depot = ancetres(html, 'id="livrables-section"');
    const defile = (l: string[]) => l.findIndex((c) => /\boverflow-y-auto\b/.test(c));
    expect(defile(consigne)).toBeGreaterThan(-1);
    // Le même cadre défilant pour les deux.
    expect(defile(depot)).toBe(defile(consigne));
  });
  it("« Marquer réalisée » reste visible en bas, hors du défilement", () => {
    expect(html).toContain("Tâche réalisée");
    expect(ancetres(html, "Tâche réalisée").some((c) => /\boverflow-y-auto\b/.test(c))).toBe(false);
  });
});
