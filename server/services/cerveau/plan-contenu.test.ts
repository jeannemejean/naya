import { describe, it, expect, vi } from "vitest";
vi.mock("../../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
const { lirePlanContenu } = await import("../openai");

describe("lirePlanContenu", () => {
  const p = { phase: 1, week: "Week 1", platform: "linkedin", format: "carousel", angle: "A", pillar: "P", goal: "trust", copyDirections: "C" };
  it("normalise et écarte les pièces invalides", () => {
    const texte = "```json\n" + JSON.stringify({ contentPlan: [{ ...p, langue: "en", raison: "R", forme: "regard" }, { ...p, angle: "" }] }) + "\n```";
    expect(lirePlanContenu(texte, { langues: new Set(), formes: ["regard"] })).toEqual([{ ...p, raison: "R", forme: "regard" }]);
  });
  it("accepte un tableau nu", () => {
    expect(lirePlanContenu(JSON.stringify([p]), { langues: new Set(), formes: [] })).toEqual([p]);
  });
  it("JSON illisible : erreur explicite", () => {
    expect(() => lirePlanContenu("pas du json", { langues: new Set(), formes: [] })).toThrow(/Failed to parse campaign content JSON/);
  });
});
