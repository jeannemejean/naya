import { describe, expect, it } from "vitest";
import { budgetDeLaSemaine, tachesVideoParPost } from "./chiffres";

const lundi = "2026-12-14";
const source = (projectId: number, jour = "2026-12-15") => ({ projectId, scheduledFor: `${jour}T09:00:00.000Z`, sourceId: null, platform: "instagram" });

describe("budgetDeLaSemaine", () => {
  it("projet 15 {1,2} sans essai, 1 source → 1 / 1", () => {
    expect(budgetDeLaSemaine([{ id: 15, budget: { habituel: 1, max: 2 }, essaiEnCours: false }], [source(15)], lundi, 15)).toEqual({ sources: 1, plafond: 1 });
  });
  it("essai en cours → plafond max", () => {
    expect(budgetDeLaSemaine([{ id: 15, budget: { habituel: 1, max: 2 }, essaiEnCours: true }], [source(15)], lundi, 15)).toEqual({ sources: 1, plafond: 2 });
  });
  it("semaine de lancement d'une campagne → plafond max", () => {
    expect(budgetDeLaSemaine([{ id: 15, budget: { habituel: 1, max: 2 }, essaiEnCours: false, enLancement: true }], [], lundi, 15)).toEqual({ sources: 0, plafond: 2 });
  });
  it("« tout » additionne les projets avec budget", () => {
    const projets = [{ id: 16, budget: { habituel: 2, max: 2 }, essaiEnCours: false }, { id: 15, budget: { habituel: 1, max: 2 }, essaiEnCours: false }];
    expect(budgetDeLaSemaine(projets, [source(16), source(15), source(16, "2026-12-22")], lundi, "tout")).toEqual({ sources: 2, plafond: 3 });
  });
  it("aucun budget valide parmi les projets filtrés → null", () => {
    expect(budgetDeLaSemaine([{ id: 15, budget: null, essaiEnCours: false }], [], lundi, "tout")).toBeNull();
    expect(budgetDeLaSemaine([{ id: 15, budget: { habituel: 1, max: 2 }, essaiEnCours: false }], [], lundi, 16)).toBeNull();
  });
});

describe("tachesVideoParPost", () => {
  it("rattache Tourner/Monter à leur post, la plus récente ouverte d'abord", () => {
    const m = tachesVideoParPost([
      { id: 1, contentId: 7, title: "Tourner — Reel Noël", completed: true },
      { id: 2, contentId: 7, title: "Monter — Reel Noël", completed: false },
      { id: 3, contentId: 8, title: "Écrire le script — X", completed: false },
      { id: 4, contentId: null, title: "Tourner — sans post", completed: false },
    ]);
    expect(m.get(7)).toEqual({ tourner: { id: 1, completed: true }, monter: { id: 2, completed: false } });
    expect(m.has(8)).toBe(false);
  });
  it("deux tâches Tourner : l'ouverte l'emporte", () => {
    const m = tachesVideoParPost([
      { id: 1, contentId: 7, title: "Tourner — A", completed: true },
      { id: 5, contentId: 7, title: "Tourner — A", completed: false },
    ]);
    expect(m.get(7)?.tourner).toEqual({ id: 5, completed: false });
  });
});
