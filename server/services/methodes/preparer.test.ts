import { describe, it, expect, vi } from "vitest";

vi.mock("../usage", () => ({ isAiBlocked: vi.fn() }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { fast: "fast", smart: "smart" } }));
vi.mock("../../db", () => ({ db: {} }));

import { friseDuPlan, preparerPlan, type DepsPreparer } from "./preparer";
import { echeanceProposee } from "./frise";
import { adapterAuPointDeDepart } from "./adapter";
import { BIBLIOTHEQUE } from "./bibliotheque";

const MAINTENANT = new Date("2026-12-07T09:00:00Z");
const objectif = { userId: "u", projectId: 15, objectifId: 7, titre: "Premier client mode", description: null, dueDate: null };

function deps(o: { famille?: string; depart?: string; provisoire?: string[]; rituels?: { titre: string; indispensable: boolean }[] } = {}): DepsPreparer & { demanderJSON: any } {
  const provisoires = [...(o.provisoire ?? [])];
  return {
    iaBloquee: async () => false,
    demanderIA: async () => o.famille ?? "premier_client",
    ritualsActifs: async () => o.rituels ?? [],
    demanderJSON: vi.fn(async ({ consigne }: { consigne: string }) =>
      /MÉTHODE PROVISOIRE/.test(consigne) ? (provisoires.shift() ?? "illisible") : (o.depart ?? '{"pointDeDepart":{"reseau":false},"ajouts":[]}')),
  };
}

const methodeProvisoire = JSON.stringify({
  id: "x", version: 3, famille: "lancer_newsletter", titre: "Lancer une newsletter",
  etapes: [
    { id: "angle", titre: "Angle et nom", phase: 1, dureeSemaines: { min: 1, max: 2 }, dependDe: [], critique: true, sources: ["inventee"] },
    { id: "lancement", titre: "Lancement", phase: 2, dureeSemaines: { min: 1, max: 1 }, dependDe: ["angle"], critique: false, sources: [] },
  ],
  leviers: [{ id: "articles", nom: "Articles", cadence: { min: 1, max: 1, par: "deux_semaines", unite: "article" }, dependDe: ["angle"], declenche: [{ cible: "lancement", delaisJours: [14] }], critique: false, sources: ["inventee"] }],
  debloque: [{ texte: "Écrire d'avance", sources: ["inventee"] }], echoue: [], delais: [],
  sources: [{ id: "inventee", titre: "Inventée", url: "https://exemple.fr" }],
});

describe("preparerPlan", () => {
  it("méthode de la bibliothèque : non provisoire, échéance proposée quand l'objectif n'en a pas", async () => {
    const p = await preparerPlan(objectif, MAINTENANT, deps());
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p).toMatchObject({ methodeId: "premier-client-agence-creative", provisoire: false, methode: null, echeanceProposee: true, aujourdhui: "2026-12-07", pointDeDepart: { reseau: false } });
    const m = BIBLIOTHEQUE.find((x) => x.id === "premier-client-agence-creative")!;
    expect(p.echeance).toBe(echeanceProposee(adapterAuPointDeDepart(m, { reseau: false }), "2026-12-07"));
  });

  it("échéance de l'objectif reprise en jour de Paris", async () => {
    const p = await preparerPlan({ ...objectif, dueDate: new Date("2027-03-31T10:00:00Z") }, MAINTENANT, deps());
    expect(p).toMatchObject({ echeance: "2027-03-31", echeanceProposee: false });
  });

  it("famille sans méthode : méthode provisoire, toutes valeurs non sourcées, sources inventées effacées", async () => {
    const p = await preparerPlan(objectif, MAINTENANT, deps({ famille: "lancer_newsletter", provisoire: [methodeProvisoire] }));
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p).toMatchObject({ provisoire: true, methodeId: "provisoire-lancer_newsletter" });
    const m = p.methode!;
    expect(m.sources).toEqual([]);
    for (const v of [...m.etapes, ...m.leviers, ...m.debloque]) expect(v).toMatchObject({ sources: [], nonSource: true });
    for (const e of m.etapes) expect(e.dureeNonSourcee).toBe(true);
    expect(m.leviers[0].declenche[0].nonSource).toBe(true);
  });

  it("l'IA saute un numéro de phase : les phases se suivent quand même", async () => {
    const m = JSON.parse(methodeProvisoire); m.etapes[0].phase = 2; m.etapes[1].phase = 5;
    const p = await preparerPlan(objectif, MAINTENANT, deps({ famille: "lancer_newsletter", provisoire: [JSON.stringify(m)] }));
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p.methode!.etapes.map((e) => e.phase)).toEqual([1, 2]);
  });
  it("méthode provisoire illisible deux fois : erreur methode_indisponible", async () => {
    expect(await preparerPlan(objectif, MAINTENANT, deps({ famille: "lancer_newsletter", provisoire: ["???", "{}"] })))
      .toEqual({ erreur: "methode_indisponible" });
  });

  it("budget IA épuisé : erreur ia_indisponible", async () => {
    const d = { ...deps(), iaBloquee: async () => true };
    expect(await preparerPlan(objectif, MAINTENANT, d)).toEqual({ erreur: "ia_indisponible" });
  });

  it("point de départ illisible : plan rendu sans adaptation", async () => {
    const p = await preparerPlan(objectif, MAINTENANT, deps({ depart: "pas du json" }));
    expect(p).toMatchObject({ pointDeDepart: {}, ajouts: [] });
  });

  it("ajouts marqués sourcés par l'IA : forcés non sourcés", async () => {
    const depart = JSON.stringify({ pointDeDepart: {}, ajouts: [{ id: "reels", nom: "Réels", cadence: null, dependDe: [], declenche: [], critique: true, sources: ["s1"] }] });
    const p = await preparerPlan(objectif, MAINTENANT, deps({ depart }));
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p.ajouts[0]).toMatchObject({ id: "reels", sources: [], nonSource: true });
  });

  it("ajouts au format approximatif de l'IA (3 déc. 2026) : rythme dans le mauvais champ, déclenchements en simples ids", async () => {
    const depart = JSON.stringify({ pointDeDepart: {}, ajouts: [
      { id: "reels", nom: "Reels Jeanne", cadence: { min: 1, max: 1, par: 1, unite: "semaine" }, dependDe: [], declenche: ["engagement-marques"], critique: false, module: "rituels" },
      { id: "carrousel", nom: "Carrousel JMD", cadence: { min: 2, max: 3, par: "mois", unite: "carrousel" }, dependDe: [], declenche: [{ cible: "propositions-ciblees", delaisJours: [3] }], critique: false },
      { id: "bizarre", nom: "Rythme illisible", cadence: { min: 1, max: 1, par: 7, unite: "x" }, dependDe: [], declenche: [], critique: false },
    ] });
    const p = await preparerPlan(objectif, MAINTENANT, deps({ depart }));
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p.ajouts.map((a) => a.id)).toEqual(["reels", "carrousel", "bizarre"]);
    expect(p.ajouts[0]).toMatchObject({ cadence: { min: 1, max: 1, par: "semaine" }, declenche: [{ cible: "engagement-marques" }], module: "rituels" });
    expect(p.ajouts[1].cadence).toEqual({ min: 2, max: 3, par: "mois", unite: "carrousel" });
    expect(p.ajouts[2].cadence).toBeNull();
  });

  it("un module inconnu est ignoré, le levier est gardé (3 déc. 2026 : contacts chauds écartés)", async () => {
    const depart = JSON.stringify({ pointDeDepart: {}, ajouts: [
      { id: "suivi-adidas", nom: "Suivi Adidas", cadence: { min: 1, max: 1, par: "deux_semaines", unite: "relance" }, dependDe: [], declenche: [], critique: true, module: "suivi-contacts" },
      { id: "tournage", nom: "Tournage", cadence: null, dependDe: [], declenche: [], critique: false, module: "rituels" },
    ] });
    const p = await preparerPlan(objectif, MAINTENANT, deps({ depart }));
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p.ajouts.map((a) => a.id)).toEqual(["suivi-adidas", "tournage"]);
    expect(p.ajouts[0].module).toBeUndefined();
    expect(p.ajouts[1].module).toBe("rituels");
  });

  it("la consigne nomme les modules possibles", async () => {
    const d = deps();
    await preparerPlan(objectif, MAINTENANT, d);
    const consigne = (d.demanderJSON as any).mock.calls.at(-1)[0].consigne as string;
    expect(consigne).toMatch(/"module"\?: prospection \| envois \| campagnes \| rituels \| ao/);
  });

  it("la consigne du point de départ précise les valeurs de « par » et la forme de « declenche »", async () => {
    const d = deps();
    await preparerPlan(objectif, MAINTENANT, d);
    const consigne = d.demanderJSON.mock.calls.at(-1)[0].consigne;
    expect(consigne).toMatch(/"par": jour \| semaine \| deux_semaines \| mois/);
    expect(consigne).toMatch(/"declenche": \[\{ "cible"/);
  });

  it("ajouts incohérents : écartés dans la frise, frise construite quand même", async () => {
    const depart = JSON.stringify({ pointDeDepart: {}, ajouts: [
      { id: "x", nom: "X", cadence: null, dependDe: ["fantome"], declenche: [], critique: false, sources: [] },
      { id: "presse", nom: "Presse", cadence: null, dependDe: ["y"], declenche: [], critique: false, sources: [] },
      { id: "y", nom: "Y", cadence: null, dependDe: ["presse"], declenche: [], critique: false, sources: [] },
    ] });
    const p = await preparerPlan(objectif, MAINTENANT, deps({ depart }));
    if ("erreur" in p) throw new Error(p.erreur);
    const f = friseDuPlan(p);
    expect(f.ecartes.map((e) => e.id)).toEqual(expect.arrayContaining(["x", "y"]));
    expect(f.phases.length).toBeGreaterThan(0);
  });

  it("la consigne du point de départ cite les créneaux réguliers actifs et les leviers", async () => {
    const d = deps({ rituels: [{ titre: "Tournage des réels", indispensable: true }] });
    await preparerPlan(objectif, MAINTENANT, d);
    const consigne = d.demanderJSON.mock.calls.at(-1)[0].consigne;
    expect(consigne).toMatch(/Tournage des réels/);
    expect(consigne).toMatch(/prospection-froid/);
  });
});

describe("preparerPlan avec une façon choisie (stratégies)", () => {
  const methode = { titre: "Écrire à des marques", complement: "", source: "methode" as const, noeuds: BIBLIOTHEQUE.find((m) => m.facons?.length)!.facons![0].noeuds };
  it("façon de la méthode : seuls ses gestes restent allumés, aucun ajout, aucun appel à l'IA", async () => {
    const d = { ...deps(), iaBloquee: async () => true }, demanderIA = vi.fn(d.demanderIA);
    const p = await preparerPlan(objectif, MAINTENANT, { ...d, demanderIA }, { facon: methode, famille: "premier_client", sansAjouts: true });
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p).toMatchObject({ methodeId: "premier-client-agence-creative", provisoire: false, ajouts: [], pointDeDepart: {} });
    expect(demanderIA).not.toHaveBeenCalled(); expect(d.demanderJSON).not.toHaveBeenCalled();
    const allumes = [...new Set(friseDuPlan(p).phases.flatMap((x) => x.leviers.map((l) => l.id)))].sort();
    expect(allumes).toEqual(methode.noeuds.filter((n) => ["prospection-froid", "engagement-marques", "propositions-ciblees", "relances", "suivi-contacts-chauds"].includes(n)).sort());
    expect(friseDuPlan(p).phases.flatMap((x) => x.etapes)).toHaveLength(8);
  });
  it("façon à soi : jamais la bibliothèque ; la façon et les heures sont dans la consigne", async () => {
    const d = deps({ provisoire: [methodeProvisoire] });
    const p = await preparerPlan(objectif, MAINTENANT, d, { facon: { titre: "Tourner deux Reels par semaine", complement: "sur ce que je vois en rue", source: "toi", noeuds: null }, famille: "premier_client", heures: 5, sansAjouts: true });
    if ("erreur" in p) throw new Error(p.erreur);
    expect(p).toMatchObject({ provisoire: true, ajouts: [], pointDeDepart: {} });
    expect(d.demanderJSON).toHaveBeenCalledTimes(1);
    const consigne = d.demanderJSON.mock.calls[0][0].consigne;
    expect(consigne).toContain("Tourner deux Reels par semaine"); expect(consigne).toContain("5 heures par semaine");
  });
});
