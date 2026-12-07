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

describe("titreDeLOnglet", () => {
  it("le réglage de langue garde le titre d'une page qui en pose un, sinon le titre général", async () => {
    const { poserTitre, titreDeLOnglet } = await import("./useTitrePage");
    const doc = { title: "" };
    expect(titreDeLOnglet("Naya — Ton intelligence stratégique")).toBe("Naya — Ton intelligence stratégique");
    const remettre = poserTitre(doc, "Confidentialité — Naya");
    expect(titreDeLOnglet("Naya — Ton intelligence stratégique")).toBe("Confidentialité — Naya");
    remettre();
    expect(titreDeLOnglet("Naya — Ton intelligence stratégique")).toBe("Naya — Ton intelligence stratégique");
  });
});
