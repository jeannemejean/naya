import { describe, expect, it } from "vitest";
import { estimateClaudeCostEur } from "../usage";
import { coutApresEchec } from "./cout";

const appel = { model: "claude-opus-5-5", system: "s".repeat(3000), prompt: "p".repeat(27_000), maxTokens: 20_000 };

describe("coutApresEchec", () => {
  it("une réponse inutilisable compte son vrai coût, même nul", () => {
    expect(coutApresEchec(Object.assign(new Error("tronqué"), { coutEur: 0.7 }), appel)).toBe(0.7);
    expect(coutApresEchec(Object.assign(new Error("x"), { coutEur: 0 }), appel)).toBe(0);
  });
  it("un refus du fournisseur ne coûte rien", () => expect(coutApresEchec(Object.assign(new Error("529"), { status: 529 }), appel)).toBe(0));
  it("un délai dépassé est compté au plus haut", () => {
    const eur = coutApresEchec(new Error("Request timed out."), appel);
    expect(eur).toBeCloseTo(estimateClaudeCostEur(appel.model, 10_000, 20_000), 6);
    expect(eur).toBeGreaterThan(0.1);
  });
});
