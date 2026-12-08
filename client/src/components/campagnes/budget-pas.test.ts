import { describe, it, expect } from "vitest";
import { pasBudget, BUDGET_MAX } from "./budget-pas";

describe("pasBudget", () => {
  it("monte l'habituel et pousse le max avec lui", () => {
    expect(pasBudget({ habituel: 2, max: 2 }, "habituel", 1)).toEqual({ habituel: 3, max: 3 });
  });
  it("baisse le max et tire l'habituel avec lui", () => {
    expect(pasBudget({ habituel: 2, max: 2 }, "max", -1)).toEqual({ habituel: 1, max: 1 });
  });
  it("monte le max sans toucher l'habituel", () => {
    expect(pasBudget({ habituel: 1, max: 2 }, "max", 1)).toEqual({ habituel: 1, max: 3 });
  });
  it("reste entre 0 et le plafond", () => {
    expect(pasBudget({ habituel: 0, max: 0 }, "habituel", -1)).toEqual({ habituel: 0, max: 0 });
    expect(pasBudget({ habituel: BUDGET_MAX, max: BUDGET_MAX }, "max", 1)).toEqual({ habituel: BUDGET_MAX, max: BUDGET_MAX });
  });
});

import { resumeBudgets } from "./budget-pas";
describe("resumeBudgets", () => {
  it("résume les projets avec budget, lancement entre parenthèses s'il diffère", () => {
    expect(resumeBudgets([
      { nom: "Agence JMD", budget: { habituel: 2, max: 2 } },
      { nom: "Jeanne", budget: { habituel: 1, max: 3 } },
      { nom: "Naya", budget: null },
    ])).toBe("Agence JMD 2 · Jeanne 1 (3)");
  });
  it("vide quand aucun projet n'a de budget", () => {
    expect(resumeBudgets([{ nom: "Naya", budget: null }])).toBe("");
  });
});
