import { describe, expect, it } from "vitest";
import { basculerVers } from "./bascule";

describe("coche d'une tâche : basculer, ou viser un état", () => {
  it("sans cible, la coche bascule comme avant", () => {
    expect(basculerVers(undefined, false)).toBe(true);
    expect(basculerVers(undefined, true)).toBe(true);
  });

  it("« cocher » une tâche déjà cochée ailleurs : rien ne bouge", () => {
    expect(basculerVers(true, true)).toBe(false);
  });

  it("« décocher » une tâche déjà décochée : rien ne bouge", () => {
    expect(basculerVers(false, false)).toBe(false);
    expect(basculerVers(false, null)).toBe(false);
  });

  it("une cible différente de l'état : la tâche bascule", () => {
    expect(basculerVers(true, false)).toBe(true);
    expect(basculerVers(false, true)).toBe(true);
  });

  it("une cible qui n'est pas un booléen ne compte pas", () => {
    expect(basculerVers("true", true)).toBe(true);
  });
});
