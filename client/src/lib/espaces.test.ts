import { describe, it, expect } from "vitest";
import { ESPACES, espaceDuChemin, estPageProjet, hrefEspace, ongletsVisibles } from "./espaces";
import fr from "@/locales/fr";
import en from "@/locales/en";

describe("espaces", () => {
  it.each([
    ["/", "aujourdhui", "aujourdhui"], ["/planning", "aujourdhui", "semaine"], ["/semaine", "aujourdhui", "semaine"],
    ["/projects/12", "projets", "projets"], ["/outreach/campaigns/3", "creer", "prospection"],
    ["/fondations?projet=2", "projets", "fondations"], ["/atelier", "creer", "atelier"],
    ["/campaigns", "creer", "campagnes"], ["/admin/profils-veille", "veille", "profils"],
    ["/mesure", "chiffres", "mesure"],
  ])("%s → %s / %s", (c, e, o) => expect(espaceDuChemin(c)).toEqual({ espace: e, onglet: o }));

  it.each(["/settings", "/onboarding", "/inconnu", "/rapport/abc", "/projectsfoo"])("%s → aucun espace", (c) =>
    expect(espaceDuChemin(c)).toBeNull());

  it("ignore la requête et l'ancre", () => {
    expect(espaceDuChemin("/?x=1")).toEqual({ espace: "aujourdhui", onglet: "aujourdhui" });
    expect(espaceDuChemin("/savoir#haut")).toEqual({ espace: "veille", onglet: "savoir" });
  });

  // La page projet porte trois onglets qui appartiennent à d'autres espaces (?onglet=…).
  it.each([
    ["/projects/4?onglet=fondations", "projets", "fondations"],
    ["/projects/4?onglet=veille", "veille", "tendances"],
    ["/projects/4?onglet=mesure", "chiffres", "mesure"],
    ["/projects/4?onglet=client", "projets", "projets"],
    ["/projects/4?onglet=ensemble", "projets", "projets"],
    ["/projects/4", "projets", "projets"],
    ["/projects/4?x=1&onglet=veille#haut", "veille", "tendances"],
    ["/projects/4?onglet=toString", "projets", "projets"],
  ])("page projet %s → %s / %s", (c, espace, onglet) => expect(espaceDuChemin(c)).toEqual({ espace, onglet }));

  it("?onglet= ne compte que sur une page projet", () => {
    expect(espaceDuChemin("/projects?onglet=veille")).toEqual({ espace: "projets", onglet: "projets" });
    expect(espaceDuChemin("/strategy?onglet=mesure")).toEqual({ espace: "projets", onglet: "strategie" });
  });

  it("estPageProjet", () => {
    expect(estPageProjet("/projects/4")).toBe(true);
    expect(estPageProjet("/projects/4?onglet=veille")).toBe(true);
    expect(estPageProjet("/projects")).toBe(false);
    expect(estPageProjet("/strategy")).toBe(false);
  });

  describe("hrefEspace", () => {
    const e = (id: string) => ESPACES.find((x) => x.id === id)!;
    it("Veille : ouvre toujours Tendances (/veille est une page à part, plus une redirection)", () => {
      expect(hrefEspace(e("veille"), 4)).toBe("/veille");
      expect(hrefEspace(e("veille"), null)).toBe("/veille");
      expect(hrefEspace(e("veille"), null, true)).toBe("/veille");
    });
    it("les autres espaces gardent leur adresse, projet actif ou non", () => {
      for (const id of ["aujourdhui", "projets", "creer", "chiffres"]) {
        expect(hrefEspace(e(id), null)).toBe(e(id).href);
        expect(hrefEspace(e(id), 4)).toBe(e(id).href);
      }
    });
    it("un espace dont tous les onglets sont des redirections garde son adresse", () => {
      const factice = { id: "veille" as const, cle: "x", href: "/veille", onglets: [{ id: "t", cle: "x", href: "/veille", prefixes: ["/veille"] }] };
      expect(hrefEspace(factice, null)).toBe("/veille");
    });
  });

  it("L'édito : absent sans l'option, juste après l'Atelier avec ; un jour précis l'allume", () => {
    const creer = ESPACES.find((x) => x.id === "creer")!;
    expect(ongletsVisibles(creer, true).map((o) => o.id)).not.toContain("edito");
    expect(ongletsVisibles(creer, false, new Set(["edito"])).map((o) => o.id).slice(0, 3)).toEqual(["atelier", "edito", "calendrier"]);
    expect(espaceDuChemin("/edito/2026-12-24")).toEqual({ espace: "creer", onglet: "edito" });
    expect(fr.espaces.creer.onglets.edito).toBe("L'édito");
  });

  it("chaque route authentifiée de App.tsx (hors /settings et /onboarding) a un espace", () => {
    for (const r of ["/", "/content-calendar", "/reading-hub", "/outreach", "/analytics", "/strategy", "/projects", "/veille", "/fondations", "/mesure", "/savoir", "/admin/profils-veille", "/planning", "/semaine", "/campaigns", "/atelier"])
      expect(espaceDuChemin(r)).not.toBeNull();
  });

  it("les onglets propriétaire sont masqués aux autres", () => {
    const veille = ESPACES.find((e) => e.id === "veille")!;
    expect(ongletsVisibles(veille, false).map((o) => o.id)).toEqual(["tendances", "lecture"]);
    expect(ongletsVisibles(veille, true).map((o) => o.id)).toEqual(["tendances", "lecture", "savoir", "profils"]);
  });

  it("l'onglet Vie perso n'apparaît qu'avec l'option", () => {
    const auj = ESPACES.find((e) => e.id === "aujourdhui")!;
    expect(ongletsVisibles(auj, true).map((o) => o.id)).toEqual(["aujourdhui", "semaine"]);
    expect(ongletsVisibles(auj, false, new Set(["viePerso"])).map((o) => o.id)).toEqual(["aujourdhui", "semaine", "viePerso"]);
    expect(espaceDuChemin("/vie-perso")).toEqual({ espace: "aujourdhui", onglet: "viePerso" });
  });
});

// Les clés sont fabriquées (`espaces.<espace>...`) : keys-exist.test ne les voit pas.
describe("libellés des espaces", () => {
  const resoudre = (d: unknown, cle: string) => cle.split(".").reduce<any>((o, p) => o?.[p], d);
  it.each([["fr", fr], ["en", en]] as const)("toutes les clés existent en %s", (_l, dico) => {
    const cles = ESPACES.flatMap((e) => [e.cle, ...e.onglets.map((o) => o.cle)]);
    expect(cles.filter((c) => typeof resoudre(dico, c) !== "string")).toEqual([]);
  });
});

describe("Projets avec les stratégies", () => {
  const projets = ESPACES.find((e) => e.id === "projets")!;
  it("plus aucun onglet : la liste, puis la page du projet", () => {
    expect(ongletsVisibles(projets, true, new Set(["strategies"]))).toEqual([]);
    expect(ongletsVisibles(projets, true).map((o) => o.id)).toEqual(["projets", "strategie", "fondations", "appelsOffres"]);
  });
  it("les autres espaces gardent les leurs", () => {
    const veille = ESPACES.find((e) => e.id === "veille")!;
    expect(ongletsVisibles(veille, false, new Set(["strategies"])).map((o) => o.id)).toEqual(["tendances", "lecture"]);
  });
});

describe("onglet Communauté", () => {
  it("visible seulement avec l'option communaute", () => {
    const creer = ESPACES.find((e) => e.id === "creer")!;
    expect(ongletsVisibles(creer, false).map((o) => o.id)).not.toContain("communaute");
    expect(ongletsVisibles(creer, false, new Set(["communaute"])).map((o) => o.id)).toContain("communaute");
    expect(espaceDuChemin("/communaute")).toEqual({ espace: "creer", onglet: "communaute" });
  });
});

describe("retours du 7 déc.", () => {
  it("Prospection est dans Créer, juste après Campagnes", () => {
    const creer = ESPACES.find((x) => x.id === "creer")!;
    const ids = creer.onglets.map((o) => o.id);
    expect(ids.indexOf("prospection")).toBe(ids.indexOf("campagnes") + 1);
    expect(ESPACES.find((x) => x.id === "projets")!.onglets.map((o) => o.id)).not.toContain("prospection");
    expect(espaceDuChemin("/outreach")).toEqual({ espace: "creer", onglet: "prospection" });
  });
  it("Tendances : /veille reste dans Veille › Tendances", () => {
    expect(espaceDuChemin("/veille?projet=15")).toEqual({ espace: "veille", onglet: "tendances" });
  });
});
