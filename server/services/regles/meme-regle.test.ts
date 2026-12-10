import { describe, it, expect, vi, beforeEach } from "vitest";

const c = vi.hoisted(() => ({ callClaude: vi.fn() }));
vi.mock("../claude", () => c);
vi.mock("../ai/router", () => ({ route: () => ({ model: "petit" }) }));
const { regleEquivalente } = await import("./meme-regle");

beforeEach(() => vi.clearAllMocks());

describe("regleEquivalente", () => {
  it("sans règle à comparer : null, sans appel", async () => {
    expect(await regleEquivalente("u", 16, "x", [])).toBeNull();
    expect(c.callClaude).not.toHaveBeenCalled();
  });
  it("rend l'indice de la règle identique", async () => {
    c.callClaude.mockResolvedValue("2");
    expect(await regleEquivalente("u", 16, "x", ["a", "b"])).toBe(1);
    expect(c.callClaude.mock.calls[0][0]).toMatchObject({ model: "petit", taskKind: "classification", userId: "u", projectId: 16, temperature: 0 });
  });
  it("panne du modèle : laisse passer (null)", async () => {
    c.callClaude.mockRejectedValue(new Error("529"));
    expect(await regleEquivalente("u", 16, "x", ["a"])).toBeNull();
  });
});
