import { describe, expect, it } from "vitest";
import { createElement } from "react";
import type { Weekend } from "@shared/weekend";
import { CLE_WEEKEND, type VueWeekend } from "@/lib/weekend";
import { cacheNeuf, premiereLectureRatee, rendre } from "@/test/rendu";
import { CarteWeekend } from "./CarteWeekend";

const w = (x: Partial<Weekend> = {}): Weekend => ({
  samedi: "2027-01-09", statut: "decide", choix: "cuisiner", jour: "2027-01-09", heure: "11:00", dureeMin: 105, detail: {}, reponse: null, raison: null, ...x,
});
const vue = (x: Partial<VueWeekend>): VueWeekend => ({
  actif: true, carte: "decide", weekend: w(), joursLibres: ["2027-01-09"], derniersBouger: [], rappel: null, flemmeDabord: false, aPublier: [], courses: null, projetCuisine: 12, ...x,
});
const carte = (data?: unknown) => {
  const cache = cacheNeuf();
  if (data !== undefined) cache.setQueryData(CLE_WEEKEND, data);
  // L'espace insécable compte comme une espace.
  return rendre(createElement(CarteWeekend, { projets: [{ id: 12, name: "Encore Merci" }] }), cache).replace(/\u00a0/g, " ");
};

describe("CarteWeekend", () => {
  it("option éteinte, lecture en cours ou ratée, pas de carte : rien du tout", () => {
    const rate = cacheNeuf();
    premiereLectureRatee(rate, CLE_WEEKEND);
    expect(rendre(createElement(CarteWeekend, { projets: [] }), rate)).toBe("");
    expect([carte(), carte({ actif: false }), carte(vue({ carte: null }))]).toEqual(["", "", ""]);
  });
  it("rappel : une version flemme ne nomme pas le plat", () => {
    const html = carte(vue({ carte: "question", weekend: null, rappel: { titre: "Gyoza maison", reponse: "flemme" } }));
    expect(html).toContain("version flemme");
    expect(html).not.toContain("Gyoza");
    expect(carte(vue({ carte: "question", weekend: null, rappel: { titre: "Gyoza maison", reponse: "fait" } }))).toContain("La dernière fois : Gyoza maison, c&#x27;est fait.");
  });
  it("sans IA et sans texte : un message et un premier geste quand même", () => {
    const monde = carte(vue({ weekend: w({ choix: "monde", heure: "15:00", detail: { qui: "Léa", preparation: "sans_ia" } }) }));
    expect(monde).toContain("Voir Léa, samedi à 15 h");
    expect(monde).toContain("Coucou, tu fais quoi samedi vers 15 h ?");
    expect(carte(vue({ carte: "jour", weekend: w({ detail: { preparation: "sans_ia" } }) }))).toContain("Sortir les ingrédients");
  });
  it("le texte libre reste du texte, même s'il ressemble à du code ou à un modèle", () => {
    const html = carte(vue({ weekend: w({ choix: "autre", detail: { quoi: "<img src=x> {{jour}} $t(common.save)" } }) }));
    expect(html).toContain("&lt;img src=x&gt; {{jour}} $t(common.save), samedi à 11 h");
    expect(html).not.toContain("<img");
  });
});
