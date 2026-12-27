import { describe, expect, it, vi } from "vitest";
import { jourPlus } from "@shared/strategie/jours";
import { adopterPlans, type DepsAdopter } from "./adopter";

const AUJ = "2026-12-07";
const maintenant = new Date("2026-12-27T09:00:00Z");
const plan = (id: number, goalId: number, o: Record<string, unknown> = {}) => ({
  id, userId: "u", goalId, methodeId: "premier-client-agence-creative", methodeVersion: 1, provisoire: false, methode: null, pointDeDepart: { reseau: false },
  ajouts: [], reglages: [], echeance: jourPlus(AUJ, 182), aujourdhui: AUJ, jalons: [], statut: "valide", couche: null, retirees: [], ...o,
});
const deps = (lignes: { plan: any; projectId: number; but: string }[], o: Partial<DepsAdopter> = {}) => {
  const posees = new Set<number>();
  return {
    plansOrphelins: vi.fn(async () => lignes.filter((l) => !posees.has(l.projectId))),
    ouvre: vi.fn(async () => () => true),
    inserer: vi.fn(async (s: any) => (posees.has(s.projectId) ? false : (posees.add(s.projectId), true))),
    retirerPropositions: vi.fn(async () => {}),
    ...o,
  } satisfies DepsAdopter;
};

describe("adopterPlans", () => {
  it("un plan validé devient la stratégie en cours, tel quel", async () => {
    const d = deps([{ plan: plan(4, 40), projectId: 15, but: "Signer 3 clients" }]);
    expect(await adopterPlans("u", maintenant, d)).toBe(1);
    const s = d.inserer.mock.calls[0][0];
    expect(s).toMatchObject({
      userId: "u", projectId: 15, goalId: 40, planId: 4, statut: "en_cours", but: "Signer 3 clients", poseeLe: AUJ, echeance: jourPlus(AUJ, 182), echeanceInitiale: jourPlus(AUJ, 182),
    });
    expect(s.reference.length).toBeGreaterThan(20);
    expect(s.reference[0].jour).toBe(AUJ);
    // Rien de supposé : la mesure, la cible et le point d'arrêt restent à donner.
    for (const cle of ["mesure", "depart", "cible", "arretDate", "arretSeuil", "heuresSemaine"]) expect(s[cle] ?? null).toBeNull();
  });
  it("les anciennes propositions de plan sont retirées, même sans rien à reprendre", async () => {
    const d = deps([]);
    expect(await adopterPlans("u", maintenant, d)).toBe(0);
    expect(d.retirerPropositions).toHaveBeenCalledWith("u", maintenant);
  });
  it("leur retrait échoue : le plan est repris quand même", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps([{ plan: plan(4, 40), projectId: 15, but: "B" }], { retirerPropositions: vi.fn(async () => { throw new Error("base"); }) });
    expect(await adopterPlans("u", maintenant, d)).toBe(1);
  });
  it("deuxième passage : rien", async () => {
    const d = deps([{ plan: plan(4, 40), projectId: 15, but: "B" }]);
    await adopterPlans("u", maintenant, d);
    expect(await adopterPlans("u", maintenant, d)).toBe(0);
  });
  it("deux plans sur un projet : le plus récent, une seule stratégie", async () => {
    const d = deps([{ plan: plan(4, 40), projectId: 15, but: "Ancien" }, { plan: plan(9, 41), projectId: 15, but: "Récent" }]);
    expect(await adopterPlans("u", maintenant, d)).toBe(1);
    expect(d.inserer).toHaveBeenCalledTimes(1);
    expect(d.inserer.mock.calls[0][0]).toMatchObject({ planId: 9, but: "Récent" });
  });
  it("deux appels en même temps : la base refuse le second, sans erreur", async () => {
    const d = deps([{ plan: plan(4, 40), projectId: 15, but: "B" }]);
    expect((await Promise.all([adopterPlans("u", maintenant, d), adopterPlans("u", maintenant, d)])).sort()).toEqual([0, 1]);
  });
  it("la campagne déjà validée sur ce plan est dans la photo, sans l'action que Naya fait seule", async () => {
    const couche = { proposeeLe: AUJ, campagnes: [{ cle: "c7", origine: "existante", prospectionCampaignId: 7, nom: "Hôtels", raison: "r", vagues: [{ date: jourPlus(AUJ, 14), nombre: 15 }] }] };
    const d = deps([{ plan: plan(4, 40, { couche }), projectId: 15, but: "B" }]);
    await adopterPlans("u", maintenant, d);
    const l = d.inserer.mock.calls[0][0].reference!.filter((i: any) => i.cle.startsWith("couche|"));
    expect(l.map((i: any) => i.cle.split("|")[3])).toEqual(["valider", "lancer"]);
    expect(l.every((i: any) => i.etape >= 1 && i.noeud === "couche:c7")).toBe(true);
  });
  it("un plan illisible est sauté, les autres sont repris", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps([{ plan: plan(4, 40, { methodeId: "inconnue" }), projectId: 15, but: "A" }, { plan: plan(5, 41), projectId: 16, but: "B" }]);
    expect(await adopterPlans("u", maintenant, d)).toBe(1);
  });
});
