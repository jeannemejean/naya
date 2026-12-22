import { describe, expect, it } from "vitest";
import { contenuMessage } from "./anthropic";

describe("contenuMessage", () => {
  it("sans image : le texte tel quel, comme avant", () => {
    expect(contenuMessage({ role: "user", content: "bonjour" })).toBe("bonjour");
    expect(contenuMessage({ role: "user", content: "bonjour", images: [] })).toBe("bonjour");
  });
  it("avec images : chacune après sa légende, le texte en dernier", () => {
    expect(contenuMessage({ role: "user", content: "compare", images: [{ mediaType: "image/jpeg", base64: "QUJD", legende: "Story publiée n° 1" }] })).toEqual([
      { type: "text", text: "Story publiée n° 1" },
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: "QUJD" } },
      { type: "text", text: "compare" },
    ]);
  });
});
