import { describe, expect, it } from "vitest";
import { friseDuPlan, type PlanPrepare } from "../methodes/preparer";
import { joursDePlacement, photoDuPlan, refairePhoto } from "./photo";
import { jourPlus, ecart } from "@shared/strategie/jours";
import { tachesDeLaFenetre } from "../fil/plan-placement";
import { estRepetition } from "@shared/strategie/mise-en-place";
import type { ItemPhoto } from "@shared/strategie/types";

const AUJ = "2026-12-07"; // lundi
const PLAN: PlanPrepare = {
  methodeId: "premier-client-agence-creative", methodeVersion: 1, provisoire: false, methode: null,
  pointDeDepart: { reseau: false }, ajouts: [], reglages: [],
  echeance: jourPlus(AUJ, 26 * 7), echeanceProposee: false, aujourdhui: AUJ,
};
const frise = friseDuPlan(PLAN);
const photo = photoDuPlan(frise);
const semaine = (iso: string) => { const j = new Date(`${iso}T00:00:00Z`).getUTCDay(); return j !== 0 && j !== 6; };

describe("photoDuPlan", () => {
  it("répartit les tâches d'une étape sur toute sa durée, un jour chacune", () => {
    const p1 = frise.phases[0];
    const t = photo.filter((i) => i.etape === 1 && i.cle.endsWith("|etape"));
    expect(t).toHaveLength(3);
    expect(new Set(t.map((i) => i.jour)).size).toBe(3);
    expect(t[0].jour).toBe(p1.debut);
    expect(t.every((i) => i.jour >= p1.debut && i.jour <= p1.fin)).toBe(true);
  });
  it("aucune tâche pour ce qu'un outil de Naya fait déjà", () => {
    expect(photo.some((i) => ["prospection-froid", "contenu-agence", "ao-plateformes", "relances"].includes(i.noeud))).toBe(false);
  });
  it("mêmes clés et mêmes titres que le placement, sur la première quinzaine", () => {
    const fenetre = tachesDeLaFenetre(frise, [{ phase: 1, milestoneId: 1 }], 1, AUJ, jourPlus(AUJ, 13));
    for (const t of fenetre) expect(photo.find((i) => i.cle === t.cle)).toMatchObject({ noeud: t.noeud, titre: t.titre, etape: 1 });
  });
  it("chaque tâche une seule fois, dans la durée du plan", () => {
    expect(new Set(photo.map((i) => i.cle)).size).toBe(photo.length);
    expect(photo.every((i) => i.jour >= AUJ && i.jour <= frise.phases.at(-1)!.fin)).toBe(true);
  });
  it("un jour non travaillé passe au suivant ; un geste quotidien ce jour-là n'existe pas", () => {
    const p = photoDuPlan(frise, semaine);
    expect(p.every((i) => semaine(i.jour))).toBe(true);
    const quotidien = friseDuPlan({ ...PLAN, ajouts: [{ id: "tous-les-jours", nom: "Écrire", cadence: { min: 1, max: 1, par: "jour", unite: "fois" }, dependDe: [], declenche: [], critique: false, sources: [], nonSource: true }] as any });
    const q = photoDuPlan(quotidien, semaine).filter((i) => i.noeud === "tous-les-jours");
    expect(q.length).toBeGreaterThan(20);
    expect(q.every((i) => i.cle === `tous-les-jours|${i.jour}`)).toBe(true);
  });
  it("une tâche retirée du plan garde les dates des étapes", () => {
    const sans = friseDuPlan({ ...PLAN, retirees: ["offre-entree"] });
    expect(sans.phases.map((p) => [p.debut, p.fin])).toEqual(frise.phases.map((p) => [p.debut, p.fin]));
    expect(photoDuPlan(sans).some((i) => i.noeud === "offre-entree")).toBe(false);
  });
});

describe("refairePhoto", () => {
  const plusLongue = friseDuPlan({ ...PLAN, echeance: jourPlus(AUJ, 34 * 7) });
  const jour = jourPlus(AUJ, 30);
  const passees = photo.filter((i) => i.jour < jour).map((i) => i.cle);
  const refaite = refairePhoto({ ancienne: photo, frise: plusLongue, figees: new Set([passees[0]]), creees: new Set(passees), aujourdhui: jour });

  it("le passé ne bouge pas : le retard ne s'efface pas", () => {
    for (const cle of passees) expect(refaite.photo.find((i) => i.cle === cle)?.jour).toBe(photo.find((i) => i.cle === cle)!.jour);
  });
  it("une plus longue durée ajoute des répétitions, décale les tâches à venir, n'en retire aucune", () => {
    expect(refaite.ajoutees).toBeGreaterThan(0);
    expect(refaite.decalees).toBeGreaterThan(0);
    expect(refaite.retirees).toBe(0);
    expect(refaite.photo.length).toBe(photo.length + refaite.ajoutees);
  });
  it("une plus courte durée en retire", () => {
    const courte = friseDuPlan({ ...PLAN, echeance: jourPlus(AUJ, 20 * 7) });
    const r = refairePhoto({ ancienne: photo, frise: courte, figees: new Set(), creees: new Set(passees), aujourdhui: jour });
    expect(r.retirees).toBeGreaterThan(0);
    expect(r.photo.length).toBe(photo.length - r.retirees);
  });
  it("une tâche passée, ni faite ni créée, reçoit un jour à partir d'aujourd'hui", () => {
    const r = refairePhoto({ ancienne: photo, frise: plusLongue, figees: new Set(), creees: new Set(), aujourdhui: jour });
    expect(r.photo.every((i) => i.jour >= jour)).toBe(true);
    expect(r.photo.filter((i) => i.cle.endsWith("|etape"))).toHaveLength(photo.filter((i) => i.cle.endsWith("|etape")).length);
  });
  it("sans rien changer, rien n'est décalé", () => {
    expect(refairePhoto({ ancienne: photo, frise, figees: new Set(), creees: new Set(passees), aujourdhui: jour })).toMatchObject({ decalees: 0, ajoutees: 0, retirees: 0, photo });
  });
  it("un geste régulier : ses fois déjà créées restent, la suite reprend après elles, au nouveau rythme", () => {
    const geste = photo.filter((i) => estRepetition(i.cle)).map((i) => i.noeud)[0], fois = photo.filter((i) => i.noeud === geste), creees = fois.slice(0, fois.filter((i) => i.jour < jour).length + 2);
    // Les clés créées peuvent porter d'autres dates (une étape ouverte plus tôt) : elles comptent par rang.
    const r = refairePhoto({ ancienne: photo, frise: plusLongue, figees: new Set(), creees: new Set(creees.map((i) => `${geste}|${jourPlus(i.jour, -1)}`)), aujourdhui: jour });
    const apres = r.photo.filter((i) => i.noeud === geste);
    expect(apres.slice(0, creees.length)).toEqual(creees);
    expect(apres[creees.length].jour > creees.at(-1)!.jour).toBe(true);
    expect(new Set(apres.map((i) => i.cle)).size).toBe(apres.length);
  });
  it("une tâche dont le jour est tenu (choisi à la main, étape close) ne bouge pas, même à venir", () => {
    const t = photo.find((i) => !estRepetition(i.cle) && i.jour > jour)!;
    expect(refairePhoto({ ancienne: photo, frise: plusLongue, figees: new Set([t.cle]), creees: new Set(passees), aujourdhui: jour }).photo.find((i) => i.cle === t.cle)).toEqual(t);
  });
  it("ce qui était retiré le reste, ce qui était ajouté reste", () => {
    const ajoutee: ItemPhoto = { noeud: "couche:a", cle: "couche|a|2027-02-01|lancer", titre: "Lancer la vague", etape: 2, jour: "2027-02-01", ajoutee: true };
    const ancienne = [...photo.map((i) => (i.noeud === "premier-devis" ? { ...i, retiree: true as const } : i)), ajoutee];
    const r = refairePhoto({ ancienne, frise: plusLongue, figees: new Set(), creees: new Set(passees), aujourdhui: jour });
    expect(r.photo.find((i) => i.noeud === "premier-devis")?.retiree).toBe(true);
    expect(r.photo.find((i) => i.cle === ajoutee.cle)).toEqual(ajoutee);
  });
});

describe("joursDePlacement", () => {
  const p: ItemPhoto[] = [
    { noeud: "a", cle: "a|etape", titre: "A", etape: 2, jour: "2027-02-08" },
    { noeud: "b", cle: "b|etape", titre: "B", etape: 2, jour: "2027-02-15" },
    { noeud: "c", cle: "c|etape", titre: "C", etape: 3, jour: "2027-03-01" },
    { noeud: "d", cle: "d|2027-02-08", titre: "D", etape: 2, jour: "2027-02-08" },
  ];
  it("étape ouverte à l'heure : les jours de la photo, tâches de cette étape seulement", () => {
    expect(joursDePlacement(p, 2, "2027-02-08", "2027-02-08")).toEqual(new Map([["a|etape", "2027-02-08"], ["b|etape", "2027-02-15"]]));
  });
  it("ouverte 14 jours plus tôt : tout avance de 14 jours", () => {
    expect(joursDePlacement(p, 2, "2027-02-08", "2027-01-25")).toEqual(new Map([["a|etape", "2027-01-25"], ["b|etape", "2027-02-01"]]));
  });
  it("ouverte en retard : jamais avant l'ouverture", () => {
    const m = joursDePlacement(p, 2, "2027-02-08", "2027-02-12");
    expect(m).toEqual(new Map([["a|etape", "2027-02-12"], ["b|etape", "2027-02-15"]]));
    expect(ecart("2027-02-12", m.get("b|etape")!)).toBe(3);
  });
});
