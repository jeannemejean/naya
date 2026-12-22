import { describe, expect, it } from "vitest";
import { COUVERTURE_IMAGE, tailleCouverture } from "./couverture";

describe("l'image de couverture importée", () => {
  it("garde ses proportions, 1920 px au plus grand côté, jamais agrandie", () => {
    expect(tailleCouverture(3024, 4032)).toEqual({ largeur: 1440, hauteur: 1920 });
    expect(tailleCouverture(3840, 2160)).toEqual({ largeur: 1920, hauteur: 1080 });
    expect(tailleCouverture(1080, 1920)).toEqual({ largeur: 1080, hauteur: 1920 });
    expect(tailleCouverture(400, 300)).toEqual({ largeur: 400, hauteur: 300 });
  });
  it("jpg, jpeg et png seulement", () => {
    expect(["https://m/a.jpg", "https://m/a.JPEG", "https://m/a.png?v=1"].every((u) => COUVERTURE_IMAGE.test(u))).toBe(true);
    expect(["https://m/a.webp", "https://m/a.heic", "https://m/a.mp4", "https://m/jpg"].some((u) => COUVERTURE_IMAGE.test(u))).toBe(false);
  });
});
