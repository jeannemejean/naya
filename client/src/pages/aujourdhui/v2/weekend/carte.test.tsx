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
  actif: true, carte: "decide", weekend: w(), joursLibres: ["2027-01-09"], derniersBouger: [], rappel: null, flemmeDabord: false, aPublier: [], courses: null, projetCuisine: 12, peutChanger: true, aujourdhui: "2027-01-08", ...x,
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
    expect(monde).toContain("Coucou Léa, tu fais quoi samedi vers 15 h ?");
    expect(carte(vue({ carte: "jour", weekend: w({ detail: { preparation: "sans_ia" } }) }))).toContain("Sortir les ingrédients");
  });
  it("le texte libre reste du texte, même s'il ressemble à du code ou à un modèle", () => {
    const html = carte(vue({ weekend: w({ choix: "autre", detail: { quoi: "<img src=x> {{jour}} $t(common.save)" } }) }));
    expect(html).toContain("&lt;img src=x&gt; {{jour}} $t(common.save), samedi à 11 h");
    expect(html).not.toContain("<img");
  });
  it("créneau déplacé : le message dit la nouvelle heure, sur les deux écrans qui le montrent", () => {
    const detail = { qui: "Léa", message: "Coucou Léa, samedi vers 15 h ?", messagePour: "2027-01-09 15:00", preparation: "prete" as const };
    expect(carte(vue({ weekend: w({ choix: "monde", heure: "15:00", detail }) }))).toContain("Coucou Léa, samedi vers 15 h ?");
    for (const [ecran, aujourdhui, dit] of [["decide", "2027-01-08", "samedi vers 17 h"], ["jour", "2027-01-09", "aujourd&#x27;hui vers 17 h"]] as const) {
      const html = carte(vue({ carte: ecran, aujourdhui, weekend: w({ choix: "monde", heure: "17:00", detail }) }));
      expect(html).toContain(dit);
      expect(html).not.toContain("15 h");
    }
  });
  it("les courses n'annoncent la liste que si elle existe", () => {
    const courses = { jour: "2027-01-08", heure: "18:30" }, recette = { ingredients: [], etapes: [], plans: [] };
    for (const detail of [{ preparation: "sans_ia" }, { preparation: "en_cours" }] as const) {
      const html = carte(vue({ courses, weekend: w({ detail: { idee: { titre: "Gyoza", dureeMin: 75, pourquoi: "" }, ...detail } }) }));
      expect(html).toContain("Courses : vendredi à 18 h 30, pour ce qu&#x27;il te manque.");
      expect(html).not.toContain("La liste est dans la recette");
    }
    expect(carte(vue({ courses, weekend: w({ detail: { preparation: "prete", recette } }) }))).toContain("La liste est dans la recette");
  });
  it("« Changer d'avis » seulement si le serveur l'accepterait", () => {
    for (const x of [{ carte: "decide", weekend: w() }, { carte: "rien", weekend: w({ choix: "rien" }) }] as const) {
      expect(carte(vue(x))).toContain("Changer d&#x27;avis");
      expect(carte(vue({ ...x, peutChanger: false }))).not.toContain("Changer d&#x27;avis");
    }
  });
});
