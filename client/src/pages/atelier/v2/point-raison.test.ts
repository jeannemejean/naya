import { describe, it, expect, vi } from "vitest";
import { bulle, BULLE_FERMEE, raisonAffichee } from "./point-raison";

describe("PointRaison", () => {
  it("pas de raison : rien n'est rendu", () => {
    expect(raisonAffichee(null)).toBeNull();
    expect(raisonAffichee("  ")).toBeNull();
    expect(raisonAffichee(" Vague UK ")).toBe("Vague UK");
  });
  it("bulle fermée au départ", () => expect(BULLE_FERMEE.visible).toBe(false));
  it("un clic ouvre la bulle sans propager", () => {
    const e = { stopPropagation: vi.fn(), preventDefault: vi.fn() };
    const etat = bulle(BULLE_FERMEE, { type: "clic", e });
    expect(e.stopPropagation).toHaveBeenCalled();
    expect(etat.visible).toBe(true);
  });
  it("un second clic referme", () => {
    const e = { stopPropagation: vi.fn(), preventDefault: vi.fn() };
    expect(bulle(bulle(BULLE_FERMEE, { type: "clic", e }), { type: "clic", e }).visible).toBe(false);
  });
  it("le survol ouvre, la sortie referme si la bulle n'a pas été épinglée par un clic", () => {
    const ouvert = bulle(BULLE_FERMEE, { type: "entre" });
    expect(ouvert.visible).toBe(true);
    expect(bulle(ouvert, { type: "sort" }).visible).toBe(false);
  });
  it("un toucher ailleurs referme une bulle épinglée", () => {
    const e = { stopPropagation: vi.fn(), preventDefault: vi.fn() };
    expect(bulle(bulle(BULLE_FERMEE, { type: "clic", e }), { type: "ailleurs" }).visible).toBe(false);
  });
});

describe("bulle : Échap", () => {
  it("Échap ferme la bulle, épinglée ou survolée", async () => {
    const { bulle } = await import("./point-raison");
    expect(bulle({ survol: true, epingle: true, visible: true }, { type: "echap" } as any)).toEqual({ survol: false, epingle: false, visible: false });
  });
});
