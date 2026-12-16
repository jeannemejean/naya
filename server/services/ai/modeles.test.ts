// Ce que chaque génération de modèles accepte, et quand passer à un autre. PUR.
import { describe, it, expect } from "vitest";
import { accepteTemperature, autreModelePossible, modeleInterdit, sansReflexion } from "./modeles";

describe("modeles", () => {
  it("temperature : refusée par les modèles récents, gardée pour les anciens", () => {
    for (const m of ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5", "claude-opus-4-8"]) expect(accepteTemperature(m), m).toBe(false);
    for (const m of ["claude-sonnet-4-6", "claude-haiku-4-5-20251001"]) expect(accepteTemperature(m), m).toBe(true);
  });
  it("un autre modèle peut répondre si l'erreur tient au modèle, pas si la clé est mauvaise ou le réseau coupé", () => {
    for (const status of [400, 403, 404, 429, 500, 529]) expect(autreModelePossible({ status }), String(status)).toBe(true);
    for (const e of [{ status: 401 }, new Error("réseau"), null]) expect(autreModelePossible(e)).toBe(false);
    expect(modeleInterdit({ status: 404 })).toBe(true);
    expect(modeleInterdit({ status: 429 })).toBe(false);
  });
  it("la réflexion est retirée avant de changer de modèle, le reste est intact", () => {
    const m = [{ role: "user", content: "a" }, { role: "assistant", content: [{ type: "thinking", thinking: "" }, { type: "text", text: "b" }] }];
    expect(sansReflexion(m)).toEqual([m[0], { role: "assistant", content: [{ type: "text", text: "b" }] }]);
  });
});
