import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { variablesDe } from "@/lib/lire-css";
import { reseauDuCalendrier } from "./content-calendar-reseau";

describe("reseauDuCalendrier — une couleur Dusk et un nom lisible par réseau", () => {
  it("Instagram et LinkedIn ont chacun leur couleur, nommés proprement", () => {
    expect(reseauDuCalendrier("instagram")).toEqual({ libelle: "Instagram", couleur: "var(--reseau-instagram)" });
    expect(reseauDuCalendrier("LinkedIn")).toEqual({ libelle: "LinkedIn", couleur: "var(--reseau-linkedin)" });
  });
  it("les messages directs (quelle que soit l'écriture du plan) sont regroupés", () => {
    for (const p of ["instagram-dm", "email / message direct", "DM Instagram"]) {
      expect(reseauDuCalendrier(p).libelle).toBe("Message direct");
    }
  });
  it("jamais le rouge réservé à l'urgent, et un réseau inconnu reste lisible", () => {
    const r = reseauDuCalendrier("mastodon");
    expect(r.libelle).toBe("mastodon");
    const v = variablesDe(readFileSync("client/src/index.css", "utf8"), ":root");
    expect(v["--reseau-instagram"]).toBe("#3957A3");
    for (const n of Object.keys(v).filter((n) => n.startsWith("--reseau-"))) expect(v[n].toUpperCase()).not.toBe("#833945");
    expect(reseauDuCalendrier("").libelle).toBe("Post");
  });
});
