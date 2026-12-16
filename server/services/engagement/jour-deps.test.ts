import { describe, it, expect, vi, beforeEach } from "vitest";

// Faux `db` : retient ce que chaque écriture pose, sans aucune requête.
const h = vi.hoisted(() => ({ lead: null as any, poses: [] as any[] }));
vi.mock("../../db", () => {
  const suite: any = { where: () => suite, returning: async () => [], then: (r: any) => r(undefined) };
  const db = {
    update: () => ({ set: (v: any) => { h.poses.push(v); return suite; } }),
    insert: () => ({ values: () => ({ onConflictDoUpdate: async ({ set }: any) => { h.poses.push(set); } }) }),
  };
  return { db, pool: { query: vi.fn(), on: vi.fn() } };
});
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

describe("engagement : la date du signal (updatedAt)", () => {
  const note = { cle: "li:A", statut: "prospect", reaction: "like" as const, postCle: "li:p1", leadId: 9 };
  beforeEach(() => { h.poses = []; });

  it("bouge pour une réaction nouvelle, pas pour la même réaction relue", async () => {
    await depsEngagement.noter("u1", 3, note);
    await depsEngagement.noter("u1", 3, { ...note, memeReaction: true });
    expect(h.poses[0].updatedAt).toBeInstanceOf(Date);
    expect(h.poses[1]).not.toHaveProperty("updatedAt");
    expect(h.poses[1]).not.toHaveProperty("memeReaction");
  });
  it("ne bouge ni en rattachant la fiche, ni en changeant de statut, ni au ménage des noms", async () => {
    await depsEngagement.lier!("u1", "li:A", { leadId: 9, statut: "prospect" });
    await depsEngagement.marquer("u1", "li:A", "retenu");
    await depsEngagement.purgerNoms!("u1", new Date());
    expect(h.poses).toHaveLength(3);
    for (const p of h.poses) expect(p).not.toHaveProperty("updatedAt");
  });
});
