import { describe, it, expect, vi } from "vitest";
vi.mock("../claude", async (orig) => ({ ...(await orig<any>()), callClaude: vi.fn(async () => { throw new Error("529 overloaded_error"); }) }));
const { classifyCapture } = await import("../openai");

describe("classifyCapture quand l'IA est indisponible", () => {
  it("une action dite en français reste une tâche à créer", async () => {
    expect(await classifyCapture("Appeler Marie demain", "fr")).toMatchObject({ type: "task", isActionable: true, summary: "Appeler Marie demain" });
  });
});
