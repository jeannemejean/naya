import { describe, it, expect } from "vitest";
import { poserTitre } from "./useTitrePage";

describe("poserTitre", () => {
  it("pose le titre de la page puis remet l'ancien en la quittant", () => {
    const doc = { title: "Naya — Ton intelligence stratégique" };
    const remettre = poserTitre(doc, "Confidentialité — Naya");
    expect(doc.title).toBe("Confidentialité — Naya");
    remettre();
    expect(doc.title).toBe("Naya — Ton intelligence stratégique");
  });
});
