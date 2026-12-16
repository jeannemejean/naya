import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { cacheNeuf, premiereLectureRatee, rendre } from "@/test/rendu";
import { cocherDansLeCache } from "@/lib/cochage-optimiste";
import { ClotureDuJour } from "./SignauxMatin";
import { cleEnRetard, nombreEnRetard } from "./logique";

describe("« n en retard » suit la coche", () => {
  it("baisse dès le clic, et se relit avec les tâches", async () => {
    // Vécu : la lecture avait sa propre adresse, que rafraîchir « les tâches » ne touchait pas.
    const cache = cacheNeuf(); const cle = cleEnRetard("2026-12-16");
    cache.setQueryData(cle, [{ id: 1, completed: false }, { id: 2, completed: false }]);
    await cocherDansLeCache(cache, 1);
    expect(nombreEnRetard(cache.getQueryData(cle))).toBe(1);
    await cache.invalidateQueries({ queryKey: ["/api/tasks"] });
    expect(cache.getQueryState(cle)?.isInvalidated).toBe(true);
  });
  it("lecture absente ou inattendue : zéro, pas de plantage", () => {
    expect([nombreEnRetard(undefined), nombreEnRetard({ message: "oups" })]).toEqual([0, 0]);
  });
});

describe("la liste à trancher", () => {
  it("en panne : on ne dit pas « plus rien à trancher, tu peux cocher cette tâche »", () => {
    const cache = cacheNeuf();
    // L'écran est déjà ouvert quand la lecture échoue : elle ne repart pas toute seule.
    cache.setDefaultOptions({ queries: { ...cache.getDefaultOptions().queries, retryOnMount: false } });
    premiereLectureRatee(cache, ["/api/fil/cloture"]);
    const html = rendre(createElement(ClotureDuJour), cache);
    expect(html).not.toContain("Plus rien à trancher");
    expect(html).toContain("Réessayer");
  });
});
