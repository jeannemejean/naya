import { describe, expect, it, vi } from "vitest";
import { proposerEssai, type DepsEssai } from "./formuler";

const deps = (o: Partial<DepsEssai> = {}): DepsEssai => ({
  budgetActif: () => true,
  projet: vi.fn(async () => ({ id: 15, nom: "Agence JMD", budget: { habituel: 1, max: 2 } })),
  piliers: vi.fn(async () => ["Décryptage", "Coulisses"]),
  reseaux: vi.fn(async () => ["instagram", "linkedin"]),
  generer: vi.fn(async () => ({ titre: "Carrousels de décryptage", format: "carrousel", pilier: "Inventé", consigne: "Décrypter une campagne réelle.", reseau: "linkedin" })),
  creer: vi.fn(async (e: any) => ({ id: 9, ...e })),
  ...o,
});

describe("proposerEssai", () => {
  it("pilier hors liste → null ; réseau mesurable choisi ; statut proposé", async () => {
    const d = deps();
    const r: any = await proposerEssai("u", 15, "J'essaierais bien des carrousels de décryptage", d);
    expect(r.mesurable).toBe(true);
    expect(d.creer).toHaveBeenCalledWith(expect.objectContaining({
      userId: "u", projectId: 15, envie: "J'essaierais bien des carrousels de décryptage", pilier: null, reseau: "instagram", statut: "propose", format: "carrousel",
    }));
  });
  it("budget inactif → erreur, sans appel à l'IA", async () => {
    const d = deps({ budgetActif: () => false });
    expect(await proposerEssai("u", 15, "x", d)).toEqual({ erreur: "budget_inactif" });
    expect(d.generer).not.toHaveBeenCalled();
  });
  it("projet d'un autre compte ou sans budget → erreur projet", async () => {
    expect(await proposerEssai("u", 15, "x", deps({ projet: vi.fn(async () => null) }))).toEqual({ erreur: "projet" });
    expect(await proposerEssai("u", 15, "x", deps({ projet: vi.fn(async () => ({ id: 15, nom: "A", budget: null })) }))).toEqual({ erreur: "projet" });
  });
  it("IA muette → erreur ia, rien créé", async () => {
    const d = deps({ generer: vi.fn(async () => null) });
    expect(await proposerEssai("u", 15, "x", d)).toEqual({ erreur: "ia" });
    expect(d.creer).not.toHaveBeenCalled();
  });
  it("projet LinkedIn seul → non mesurable", async () => {
    const r: any = await proposerEssai("u", 15, "x", deps({ reseaux: vi.fn(async () => ["linkedin"]) }));
    expect(r.mesurable).toBe(false);
  });
});
