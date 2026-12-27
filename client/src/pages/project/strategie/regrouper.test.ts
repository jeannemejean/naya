import { describe, expect, it } from "vitest";
import type { TacheVue } from "@shared/strategie/vue";
import { regrouper } from "./regrouper";

const x = (cle: string, titre: string, o: Partial<TacheVue> = {}): TacheVue => ({ id: null, titre, cle, faite: false, quand: { semaine: "2027-01-04" }, ...o });

describe("regrouper", () => {
  it("les fois à venir d'un même geste tiennent sur une ligne, après les tâches datées", () => {
    const l = regrouper([x("suivi|2027-01-04", "Suivi (1/2)", { quand: { semaine: "2027-01-04" } }), x("offre|etape", "Écrire l'offre"), x("suivi|2027-01-07", "Suivi (2/2)"), x("suivi|2027-01-18", "Suivi (1/2)", { quand: { semaine: "2027-01-18" } })]);
    expect(l).toEqual([
      { genre: "tache", tache: expect.objectContaining({ cle: "offre|etape" }) },
      { genre: "geste", titre: "Suivi", fois: 3, jusquau: "2027-01-18", retard: 0, tache: expect.objectContaining({ cle: "suivi|2027-01-04" }) },
    ]);
  });
  it("ce qui est dans le planning ou déjà fait garde sa ligne ; une seule fois à venir aussi", () => {
    const l = regrouper([x("suivi|2027-01-04", "Suivi", { id: 3 }), x("suivi|2027-01-11", "Suivi", { id: 4, faite: true }), x("suivi|2027-01-18", "Suivi")]);
    expect(l.map((y) => y.genre)).toEqual(["tache", "tache", "tache"]);
  });
  it("compte celles en retard", () => {
    expect(regrouper([x("s|2027-01-04", "S", { retard: true }), x("s|2027-01-11", "S")])[0]).toMatchObject({ fois: 2, retard: 1 });
  });
});
