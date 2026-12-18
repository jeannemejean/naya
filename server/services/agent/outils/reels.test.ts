// Outil « à valider » ajouter_reels de l'agent. Stockage, dépôt et écriture des cartes sont
// mockés : aucun test ne touche une vraie base.
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ getProject: vi.fn() }));
const d = vi.hoisted(() => ({ ajouterProposition: vi.fn() }));
const c = vi.hoisted(() => ({ creerCarteReel: vi.fn() }));
vi.mock("../../../storage", () => ({ storage: s }));
vi.mock("../depot", () => ({ depot: d }));
vi.mock("../../reels/ajout-deps", () => c);

const { OUTIL_AJOUTER_REELS } = await import("./reels");
const ctx = { userId: "u1", maintenant: new Date("2026-12-18T09:00:00Z"), fuseau: "Europe/Paris" };
const args = { projetId: 5, reels: [{ titre: "Le luxe silencieux", jour: "2026-12-22" }, { titre: "La fin du logo", jour: "2026-12-23", script: "Mon script" }] };

beforeEach(() => {
  vi.clearAllMocks();
  d.ajouterProposition.mockImplementation(async (userId: string, o: string, a: any, changements: any, empreinte: any, expireA: Date) => ({
    id: 77, userId, outil: o, arguments: a, changements, empreinte, statut: "en_attente", expireA,
  }));
  s.getProject.mockImplementation(async (id: number, u: string) => (id === 5 && u === "u1" ? { id: 5, name: "Agence JMD", userId: "u1" } : undefined));
  let n = 100;
  c.creerCarteReel.mockImplementation(async () => n++);
});

describe("ajouter_reels", () => {
  it("est à valider, validable ligne par ligne", () => {
    expect(OUTIL_AJOUTER_REELS.classe).toBe("a_valider");
  });

  it("propose une ligne par Reel, sans rien créer", async () => {
    const r = await OUTIL_AJOUTER_REELS.executer(ctx, args);
    expect(c.creerCarteReel).not.toHaveBeenCalled();
    expect(r.proposition).toMatchObject({
      id: 77, resume: "Ajouter 2 Reels à l'atelier de « Agence JMD »", selectionnable: true,
      changements: [
        { libelle: "Reel « Le luxe silencieux »", avant: null, apres: "22 déc." },
        { libelle: "Reel « La fin du logo »", avant: null, apres: "23 déc., script rangé" },
      ],
    });
    expect((r.pourModele as any).consigne).toMatch(/Rien n'est fait/);
  });

  it("refuse un projet qui n'est pas à elle ou un Reel qui ne va pas, sans proposition", async () => {
    for (const a of [
      { ...args, projetId: 9 },
      { projetId: 5, reels: [{ titre: "Hier", jour: "2026-12-17" }] },
      { projetId: 5, reels: [] },
    ]) {
      const r = await OUTIL_AJOUTER_REELS.executer(ctx, a);
      expect((r.pourModele as any).erreur).toBeTruthy();
      expect(r.proposition).toBeUndefined();
    }
    expect(d.ajouterProposition).not.toHaveBeenCalled();
  });

  it("validée, crée les cartes Reel (origine agent) dans le projet", async () => {
    const bilan = await OUTIL_AJOUTER_REELS.aValider.executer(ctx, args);
    expect(c.creerCarteReel.mock.calls).toEqual([
      ["u1", 5, { titre: "Le luxe silencieux", jour: "2026-12-22", script: null }, "agent"],
      ["u1", 5, { titre: "La fin du logo", jour: "2026-12-23", script: "Mon script" }, "agent"],
    ]);
    expect(bilan).toEqual({ reussis: ["Reel « Le luxe silencieux » ajouté au 22 déc.", "Reel « La fin du logo » ajouté au 23 déc."], echecs: [] });
  });

  it("validée en partie, ne crée que les lignes retenues", async () => {
    await OUTIL_AJOUTER_REELS.aValider.executer(ctx, { ...args, lignesRetenues: [1] } as any);
    expect(c.creerCarteReel).toHaveBeenCalledTimes(1);
    expect(c.creerCarteReel.mock.calls[0][2].titre).toBe("La fin du logo");
  });

  it("validée après coup : projet disparu ou jour passé, rien n'est créé et le bilan le dit", async () => {
    s.getProject.mockResolvedValue(undefined);
    expect((await OUTIL_AJOUTER_REELS.aValider.executer(ctx, args)).echecs).toEqual(["Projet introuvable : aucun Reel ajouté"]);
    s.getProject.mockResolvedValue({ id: 5, name: "Agence JMD" });
    const tard = { ...ctx, maintenant: new Date("2026-12-23T09:00:00Z") };
    expect((await OUTIL_AJOUTER_REELS.aValider.executer(tard, args)).echecs).toEqual(["Reel 1 : le 2026-12-22 est passé. Aucun Reel ajouté"]);
    expect(c.creerCarteReel).not.toHaveBeenCalled();
  });
});
