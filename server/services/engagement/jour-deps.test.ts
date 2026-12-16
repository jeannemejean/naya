import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({ lead: null as any }));
vi.mock("../../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("../../storage", () => ({
  storage: { getProspectionCampaign: vi.fn(async () => ({ id: 3, userId: "u1" })), getLead: vi.fn(async () => h.lead) },
}));
vi.mock("../prospection-pipeline", () => ({ enrichProspects: vi.fn(async () => ({ enriched: 1, failed: 0 })) }));

import { depsEngagement } from "./jour-deps";

const BRIEF = { declencheur: { fait: "Ouverture d'une boutique", source: "actualite", date: new Date().toISOString().slice(0, 10) }, angles: ["a"] };
const lead = (o: any = {}) => ({
  id: 9, userId: "u1", prospectionCampaignId: 3, stage: "identified", enriched: true, enrichedAt: new Date(),
  prospectBrief: BRIEF, linkedinMessage: null, emailMessage: null, ...o,
});
const enrichir = () => depsEngagement.enrichir("u1", 3, 9, null);

describe("engagement : enrichir", () => {
  beforeEach(() => { h.lead = lead(); });

  it("rédaction en panne alors qu'il y a une raison d'écrire : une panne, pas un « hors cible » définitif", async () => {
    await expect(enrichir()).rejects.toThrow("rédaction en panne");
  });
  it("aucune raison d'écrire, ou retirée de la campagne par l'analyse : non", async () => {
    h.lead = lead({ prospectBrief: { declencheur: null, angles: [] } });
    expect(await enrichir()).toBe(false);
    h.lead = lead({ prospectionCampaignId: null });
    expect(await enrichir()).toBe(false);
  });
  it("un message est prêt : oui", async () => {
    h.lead = lead({ stage: "messages_ready", linkedinMessage: "Bonjour" });
    expect(await enrichir()).toBe(true);
  });
});
