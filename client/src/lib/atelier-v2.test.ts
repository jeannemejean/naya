import { describe, expect, it } from "vitest";
import { cleErreurConstat, estDejaRetenu } from "./atelier-v2";

describe("« Ce qui marche » : la réponse à « Oui »", () => {
  it("déjà retenu : rien à confirmer ; sinon, la règle à confirmer", () => {
    expect(estDejaRetenu({ deja: true })).toBe(true);
    expect(estDejaRetenu({ id: 4, resume: "", changements: [], expireA: "" })).toBe(false);
  });
  it("chaque refus a son message, un refus inconnu garde le message général", () => {
    expect(cleErreurConstat("plafond_atteint")).toBe("erreurPlafond");
    expect(cleErreurConstat("constat_introuvable")).toBe("erreurPerime");
    expect(cleErreurConstat("http_500")).toBe("erreurAction");
  });
});
