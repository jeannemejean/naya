import { beforeEach, describe, expect, it } from "vitest";
import { contexteDeCampagne, propositionDeTri, validerTri, type DepsTri } from "./trier";

describe("propositionDeTri", () => {
  const avis = (verdict: string | null, confiance: string | null, o: Partial<{ marque: string | null; salon: boolean }> = {}) =>
    propositionDeTri({ verdict, confiance, marque: "Kemi Telford", salon: false, ...o });
  it("suit le verdict de Naya", () => {
    expect(avis("retenu", "basse")).toBe("garder");
    expect(avis("ecarte", "moyenne")).toBe("ecarter");
  });
  it("dans le doute : garde, sauf si Naya en sait trop peu", () => {
    expect(avis("attention_particuliere", "moyenne")).toBe("garder");
    expect(avis("attention_particuliere", "basse")).toBe("ecarter");
  });
  it("campagne de salon : sans marque connue, il n'y a pas de stand à aller voir", () => {
    expect(avis("attention_particuliere", "moyenne", { salon: true, marque: null })).toBe("ecarter");
    expect(avis("attention_particuliere", "moyenne", { salon: false, marque: null })).toBe("garder");
  });
  it("jamais jugé : garde, c'est à elle de dire non", () => expect(avis(null, null)).toBe("garder"));
});

describe("contexteDeCampagne", () => {
  it("le brief de la campagne et le salon, avec sa date, jamais son nom interne", () => {
    const t = contexteDeCampagne({ name: "January trade shows (UK)", campaignBrief: "I'm coming to your stand." }, [{ nom: "Who's Next", jours: ["2027-01-16"], debut: "2027-01-16", fin: "2027-01-18" }], "en");
    expect(t).toBe("I'm coming to your stand. Who's Next: Saturday 16 January.");
  });
  it("sans brief, l'offre ; sans rien, une phrase vraie", () => {
    expect(contexteDeCampagne({ offer: "Une saison d'images" }, [], "fr")).toBe("Une saison d'images.");
    expect(contexteDeCampagne({}, [], "fr")).toMatch(/\S/);
  });
});

describe("validerTri", () => {
  let leads: Map<number, any>, ecrits: Record<number, any>, journal: string[], deps: DepsTri;
  const campagne = { id: 15, campaignBrief: "I'm coming to your stand." };
  beforeEach(() => {
    leads = new Map([1, 2, 3].map((id) => [id, { id, prospectionCampaignId: 15, stage: "identified", enriched: true, qualificationRaison: "Collection à raconter" }]));
    ecrits = {}; journal = [];
    deps = {
      maintenant: () => new Date("2027-01-02T12:00:00Z"),
      lead: async (_u, id) => leads.get(id), contexte: async () => "I'm coming to your stand.",
      enregistrer: async (_u, id, patch) => { ecrits[id] = patch; },
      ecarter: async (_u, id) => { journal.push(`écarte ${id}`); },
      relancer: (ids) => { journal.push(`relance ${ids.join(",")}`); },
    };
  });
  it("garde en donnant la campagne comme raison d'écrire, écarte, puis lance l'écriture une fois", async () => {
    expect(await validerTri("u1", campagne, { garder: [1, 2], ecarter: [3] }, deps)).toEqual({ gardes: [1, 2], ecartes: [3] });
    expect(ecrits[1].prospectBrief.declencheur).toEqual({ source: "campagne", fait: "I'm coming to your stand." });
    expect(ecrits[1]).toMatchObject({ linkedinMessage: null, emailMessage: null });
    expect(journal).toEqual(["écarte 3", "relance 1,2"]);
  });
  it("ne touche ni à une autre campagne, ni à quelqu'un déjà parti, ni deux fois à la même personne", async () => {
    leads.get(1).prospectionCampaignId = 9;
    leads.get(2).stage = "connection_sent";
    expect(await validerTri("u1", campagne, { garder: [1, 2, 99, 3], ecarter: [3, 1] }, deps)).toEqual({ gardes: [3], ecartes: [] });
    expect(Object.keys(ecrits)).toEqual(["3"]);
  });
});
