import { describe, it, expect, vi } from "vitest";
vi.mock("../../db", () => ({ db: {}, pool: { query: vi.fn(), on: vi.fn() } }));
vi.mock("../claude", () => ({ callClaudeWithContext: vi.fn(), CLAUDE_MODELS: { smart: "x" } }));
const { promptCouche, preparerCouche, ouvreDe } = await import("./preparer-couche");

const contexte = {
  objectif: "Signer 3 nouveaux clients", echeance: "2027-03-04", aujourdhui: "2026-12-08",
  phases: [{ numero: 1, debut: "2026-12-08", fin: "2027-01-15", etapes: ["Liste de cibles"] }],
  levierProspection: { nom: "Prospection à froid", cadence: { min: 15, max: 20 } },
  campagnes: [{ id: 6, nom: "Saisons, regards, désirs", cible: "Mode FR", offre: null, angle: null, marche: null, langue: null }],
  dossiers: ["Campagne anglaise"], pistesExplorees: [], coucheActuelle: null,
};

describe("promptCouche", () => {
  it("nomme l'échéance, les phases, les campagnes existantes avec leur id, les dossiers", () => {
    const p = promptCouche(contexte);
    expect(p).toContain("2027-03-04");
    expect(p).toContain("Liste de cibles");
    expect(p).toContain("id 6");
    expect(p).toContain("Campagne anglaise");
  });
  it("limite les pistes à 2 et interdit French voice", () => {
    const p = promptCouche(contexte);
    expect(p).toContain("at most 2");
    expect(p).toContain("French voice");
  });
});

describe("ouvreDe", () => {
  it("lundi-vendredi par défaut", () => {
    const o = ouvreDe(null);
    expect(o("2026-12-12")).toBe(false); // samedi
    expect(o("2026-12-14")).toBe(true);
  });
  it("suit les jours de l'utilisatrice", () => expect(ouvreDe("mon,tue")("2026-12-16")).toBe(false));
});

describe("preparerCouche", () => {
  const plan = { id: 1, goalId: 7, methodeId: "premier-client-agence-creative", methodeVersion: 2, provisoire: false, methode: null, pointDeDepart: {}, ajouts: [], reglages: [], echeance: "2027-03-04", aujourdhui: "2026-12-03", couche: null };
  const deps = (o: any = {}) => ({
    objectif: vi.fn(async () => ({ title: "Signer 3 nouveaux clients", projectId: 15 })),
    planValide: vi.fn(async () => plan as any),
    campagnes: vi.fn(async () => contexte.campagnes),
    dossiers: vi.fn(async () => ["Campagne anglaise"]),
    pistesExplorees: vi.fn(async () => []),
    workDays: vi.fn(async () => null),
    ia: vi.fn(async () => JSON.stringify({ campagnes: [
      { origine: "existante", prospectionCampaignId: 999, nom: "Fantôme", raison: "x", vagues: [] },
      { origine: "existante", prospectionCampaignId: 6, nom: "Saisons", raison: "Rattachée.", vagues: [{ date: "2027-01-11", nombre: 18 }] },
    ] })),
    ...o,
  });
  it("sans plan validé : sans_plan", async () => {
    expect(await preparerCouche("u1", 7, new Date("2026-12-08T09:00:00Z"), deps({ planValide: vi.fn(async () => undefined) }))).toEqual({ erreur: "sans_plan" });
  });
  it("normalise la réponse (id inventé retiré)", async () => {
    const r: any = await preparerCouche("u1", 7, new Date("2026-12-08T09:00:00Z"), deps());
    expect(r.campagnes.map((c: any) => c.prospectionCampaignId)).toEqual([6]);
    expect(r.campagnes[0].vagues).toEqual([{ date: "2027-01-11", nombre: 18 }]);
  });
  it("une réponse IA illisible : erreur ia", async () => {
    expect(await preparerCouche("u1", 7, new Date("2026-12-08T09:00:00Z"), deps({ ia: vi.fn(async () => "pas du json") }))).toEqual({ erreur: "ia" });
  });
});
