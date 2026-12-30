import { describe, expect, it } from "vitest";
import type { Weekend } from "@shared/weekend";
import en from "@/locales/en";
import fr from "@/locales/fr";
import { dureeDite, intervalleWeekend, jourDit, lienDepot, prochainEcran, type VueWeekend } from "./weekend";

const w = (x: Partial<Weekend> = {}): Weekend => ({
  samedi: "2027-01-09", statut: "decide", choix: "cuisiner", jour: "2027-01-09", heure: "11:00", dureeMin: 105, detail: {}, reponse: null, raison: null, ...x,
});
const vue = (x: Partial<VueWeekend> = {}): VueWeekend => ({
  actif: true, carte: "question", weekend: null, joursLibres: ["2027-01-09", "2027-01-10"], derniersBouger: [], rappel: null,
  flemmeDabord: false, aPublier: [], courses: null, projetCuisine: 12, ...x,
});

describe("prochainEcran", () => {
  it("rien sans l'option, sans réponse du serveur, ou quand il n'y a pas de carte", () => {
    expect(prochainEcran(undefined, {})).toBeNull();
    expect(prochainEcran({ actif: false }, { choix: "monde" })).toBeNull();
    expect(prochainEcran(vue({ carte: null }), {})).toBeNull();
  });
  it("chaque carte du serveur donne son écran", () => {
    expect(prochainEcran(vue(), {})).toEqual({ nom: "question" });
    expect(prochainEcran(vue({ carte: "rien", weekend: w({ choix: "rien" }) }), {})).toEqual({ nom: "rien" });
    expect(prochainEcran(vue({ carte: "decide", weekend: w() }), {})).toEqual({ nom: "decide" });
    expect(prochainEcran(vue({ carte: "jour", weekend: w() }), {})).toEqual({ nom: "jour", principale: "recette" });
    expect(prochainEcran(vue({ carte: "bilan", weekend: w() }), {})).toEqual({ nom: "bilan" });
  });
  it("un choix ouvert montre son écran, et s'efface dès que la question n'est plus posée", () => {
    for (const choix of ["cuisiner", "monde", "bouger", "autre"] as const) expect(prochainEcran(vue(), { choix })).toEqual({ nom: choix });
    expect(prochainEcran(vue({ carte: "decide", weekend: w({ choix: "monde" }) }), { choix: "monde" })).toEqual({ nom: "decide" });
  });
  it("flemmeDabord met la version flemme en action principale, pour la cuisine seulement", () => {
    expect(prochainEcran(vue({ carte: "jour", weekend: w(), flemmeDabord: true }), {})).toEqual({ nom: "jour", principale: "flemme" });
    expect(prochainEcran(vue({ carte: "jour", weekend: w({ choix: "bouger" }) }), {})).toEqual({ nom: "jour", principale: "fait" });
  });
  it("la proposition de projet passe avant « décidé » et l'attente, jamais devant le jour venu", () => {
    const enCours = w({ detail: { preparation: "en_cours" } });
    expect(prochainEcran(vue({ carte: "decide", weekend: w() }), { proposer: true })).toEqual({ nom: "projet" });
    expect(prochainEcran(vue({ carte: "decide", weekend: enCours }), { proposer: true })).toEqual({ nom: "projet" });
    expect(prochainEcran(vue({ carte: "decide", weekend: w() }), { proposer: false })).toEqual({ nom: "decide" });
    expect(prochainEcran(vue({ carte: "decide", weekend: w({ choix: "monde" }) }), { proposer: true })).toEqual({ nom: "decide" });
    expect(prochainEcran(vue({ carte: "jour", weekend: w() }), { proposer: true })?.nom).toBe("jour");
    // Décidé le matin même : elle vient de choisir, la question se pose une fois.
    expect(prochainEcran(vue({ carte: "jour", weekend: w() }), { proposer: true, vientDeDecider: true })).toEqual({ nom: "projet" });
    expect(prochainEcran(vue(), { proposer: true })).toEqual({ nom: "question" });
  });
  it("la recette qui s'écrit a son écran ; un message ou un premier geste attendent dans « décidé »", () => {
    const detail = { preparation: "en_cours" as const };
    expect(prochainEcran(vue({ carte: "decide", weekend: w({ detail }) }), {})).toEqual({ nom: "attente" });
    expect(prochainEcran(vue({ carte: "decide", weekend: w({ choix: "monde", detail }) }), {})).toEqual({ nom: "decide" });
  });
  it("recette ouverte, puis version flemme", () => {
    expect(prochainEcran(vue({ carte: "decide", weekend: w() }), { recette: true })).toEqual({ nom: "recette" });
    expect(prochainEcran(vue({ carte: "jour", weekend: w({ detail: { flemme: true } }) }), { recette: true })).toEqual({ nom: "flemme" });
  });
  it("après une réponse ou un retrait, une ligne reste ; après un rechargement, plus rien", () => {
    const fait = vue({ carte: null, weekend: w({ reponse: "fait" }) });
    expect(prochainEcran(fait, { apres: "bravo" })).toEqual({ nom: "bravo" });
    expect(prochainEcran(fait, {})).toBeNull();
    const retire = vue({ carte: null, weekend: w({ statut: "pas_cette_fois" }) });
    expect(prochainEcran(retire, { retire: "pas_cette_fois" })).toEqual({ nom: "retire" });
    expect(prochainEcran(retire, { retire: "pas_maintenant" })).toBeNull();
  });
  it("un refus se lit même quand il n'y a plus de carte", () => {
    expect(prochainEcran(vue({ carte: null }), { avis: "trop_tard" })).toEqual({ nom: "avis" });
  });
});

describe("relecture", () => {
  it("toutes les 3 s tant que Naya écrit, sinon jamais", () => {
    expect(intervalleWeekend(vue({ weekend: w({ detail: { preparation: "en_cours" } }) }))).toBe(3000);
    for (const preparation of ["prete", "sans_ia", undefined] as const) expect(intervalleWeekend(vue({ weekend: w({ detail: { preparation } }) }))).toBe(false);
    expect(intervalleWeekend({ actif: false })).toBe(false);
    expect(intervalleWeekend(undefined)).toBe(false);
  });
});

describe("textes", () => {
  it("jour, durée, lien de dépôt", () => {
    expect(jourDit("fr", "2027-01-09")).toBe("samedi");
    expect(jourDit("en", "2027-01-10")).toBe("Sunday");
    expect([25, 60, 75].map(dureeDite)).toEqual(["25 min", "1 h", "1 h 15"]);
    expect(lienDepot(12)).toBe("/deposer?projet=12");
    expect(lienDepot(null)).toBe("/deposer");
  });
  it("français et anglais ont les mêmes clés", () => {
    const cles = (o: object, p = ""): string[] => Object.entries(o).flatMap(([k, v]) => (typeof v === "object" ? cles(v, `${p}${k}.`) : [`${p}${k}`])).sort();
    expect(cles(fr.weekend).length).toBeGreaterThan(50);
    expect(cles(en.weekend)).toEqual(cles(fr.weekend));
  });
});
