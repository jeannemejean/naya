import { describe, expect, it } from "vitest";
import { verdictPropose } from "./verdict";

const v = (valeur: number | null, faites: number, prevues: number, depart = 0, cible: number | null = 3) => verdictPropose({ depart, cible, valeur, faites, prevues });

describe("verdictPropose", () => {
  it("cible atteinte : réussie, même avec peu de tâches faites", () => {
    expect(v(3, 18, 18)).toBe("reussie");
    expect(v(4, 1, 18)).toBe("reussie");
  });
  it("tout fait, aucun client : échouée", () => expect(v(0, 18, 18)).toBe("echouee"));
  it("moins de la moitié du prévu à ce jour : arrêtée avant la fin", () => {
    expect(v(1, 8, 18)).toBe("arretee");
    expect(v(1, 9, 18)).toBe("partie");
  });
  it("au moins un tiers du chemin depuis le départ : en partie", () => {
    expect(v(1, 18, 18)).toBe("partie");
    expect(v(1493, 18, 18, 1240, 2000)).toBe("echouee");
    expect(v(1494, 18, 18, 1240, 2000)).toBe("partie");
  });
  it("chiffre ou cible inconnus : aucun verdict proposé", () => {
    expect(v(null, 18, 18)).toBeNull();
    expect(v(1, 18, 18, 0, null)).toBeNull();
  });
  it("rien n'était encore prévu : arrêtée avant la fin", () => expect(v(0, 0, 0)).toBe("arretee"));
});
