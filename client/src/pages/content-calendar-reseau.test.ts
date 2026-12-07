import { describe, it, expect } from "vitest";
import { reseauDuCalendrier } from "./content-calendar-reseau";

describe("reseauDuCalendrier — une couleur Dusk et un nom lisible par réseau", () => {
  it("Instagram et LinkedIn ont chacun leur couleur, nommés proprement", () => {
    expect(reseauDuCalendrier("instagram")).toEqual({ libelle: "Instagram", couleur: "#3957A3" });
    expect(reseauDuCalendrier("LinkedIn")).toEqual({ libelle: "LinkedIn", couleur: "#5A6480" });
  });
  it("les messages directs (quelle que soit l'écriture du plan) sont regroupés", () => {
    for (const p of ["instagram-dm", "email / message direct", "DM Instagram"]) {
      expect(reseauDuCalendrier(p).libelle).toBe("Message direct");
    }
  });
  it("jamais le rouge réservé à l'urgent, et un réseau inconnu reste lisible", () => {
    const r = reseauDuCalendrier("mastodon");
    expect(r.libelle).toBe("mastodon");
    expect(r.couleur).not.toBe("#833945");
    expect(reseauDuCalendrier("").libelle).toBe("Post");
  });
});
