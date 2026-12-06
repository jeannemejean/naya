import { describe, expect, it } from "vitest";
import { tacheVideoACocher } from "./video";

const posts = [{ id: 7, tourner: { id: 31, completed: false }, monter: { id: 32, completed: true } }];
describe("tacheVideoACocher", () => {
  it("tâche encore ouverte dans l'état frais → son id", () => {
    expect(tacheVideoACocher(posts, 7, "tourner")).toBe(31);
  });
  it("déjà cochée ailleurs (état frais) → rien : « Monté » ne la décoche jamais", () => {
    expect(tacheVideoACocher(posts, 7, "monter")).toBeNull();
  });
  it("post ou tâche absents → rien", () => {
    expect(tacheVideoACocher(posts, 8, "tourner")).toBeNull();
    expect(tacheVideoACocher([{ id: 7, tourner: null, monter: null }], 7, "tourner")).toBeNull();
  });
});
