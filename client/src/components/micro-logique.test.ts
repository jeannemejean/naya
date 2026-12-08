import { describe, it, expect } from "vitest";
import { formatEnregistrement, ajouterDictee } from "./micro-logique";

describe("micro-logique", () => {
  it("préfère webm/opus, puis webm, puis mp4", () => {
    expect(formatEnregistrement(() => true)).toBe("audio/webm;codecs=opus");
    expect(formatEnregistrement((t) => t === "audio/webm")).toBe("audio/webm");
    expect(formatEnregistrement((t) => t === "audio/mp4")).toBe("audio/mp4");
    expect(formatEnregistrement(() => false)).toBeNull();
  });
  it("ajouterDictee ajoute à la suite avec une espace", () => {
    expect(ajouterDictee("", "Bonjour")).toBe("Bonjour");
    expect(ajouterDictee("Première idée.", "Deuxième")).toBe("Première idée. Deuxième");
    expect(ajouterDictee("Texte ", " suite ")).toBe("Texte suite");
    expect(ajouterDictee("Texte", "  ")).toBe("Texte");
  });
});
