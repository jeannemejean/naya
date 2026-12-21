// Outil « à valider » ajouter_contenus de l'agent. Stockage, dépôt et écriture des cartes sont
// mockés : aucun test ne touche une vraie base.
import { beforeEach, describe, expect, it, vi } from "vitest";

const s = vi.hoisted(() => ({ getProject: vi.fn() }));
const d = vi.hoisted(() => ({ ajouterProposition: vi.fn() }));
const c = vi.hoisted(() => ({ creerCarteContenu: vi.fn() }));
vi.mock("../../../storage", () => ({ storage: s }));
vi.mock("../depot", () => ({ depot: d }));
vi.mock("../../contenus/ajout-deps", () => c);

const { OUTIL_AJOUTER_CONTENUS } = await import("./contenus");
// 21 déc. 2026, 10 h à Paris.
const ctx = { userId: "u1", maintenant: new Date("2026-12-21T09:00:00Z"), fuseau: "Europe/Paris" };
const args = {
  projetId: 5,
  contenus: [
    { reseau: "instagram", format: "carousel", jour: "2026-12-22", titre: "5 erreurs", texte: "Légende" },
    { reseau: "linkedin", format: "text", jour: "2026-12-23", heure: "08:30", titre: "Bilan 2026", texte: "Mon bilan" },
    { reseau: "instagram", format: "story", jour: "2026-12-24", titre: "Coulisses" },
    { format: "article", jour: "2026-12-26", titre: "Essai" },
  ],
};

beforeEach(() => {
  vi.clearAllMocks();
  d.ajouterProposition.mockImplementation(async (userId: string, o: string, a: any, changements: any, empreinte: any, expireA: Date) => ({
    id: 77, userId, outil: o, arguments: a, changements, empreinte, statut: "en_attente", expireA,
  }));
  s.getProject.mockImplementation(async (id: number, u: string) => (id === 5 && u === "u1" ? { id: 5, name: "Agence JMD", userId: "u1" } : undefined));
  let n = 100;
  c.creerCarteContenu.mockImplementation(async () => n++);
});

describe("ajouter_contenus", () => {
  it("est à valider", () => {
    expect(OUTIL_AJOUTER_CONTENUS.classe).toBe("a_valider");
  });

  it("propose une ligne par contenu (format, réseau, jour, heure, texte), sans rien créer", async () => {
    const r = await OUTIL_AJOUTER_CONTENUS.executer(ctx, args);
    expect(c.creerCarteContenu).not.toHaveBeenCalled();
    expect(r.proposition).toMatchObject({
      id: 77, resume: "Ajouter 4 contenus à l'atelier de « Agence JMD »", selectionnable: true,
      changements: [
        { libelle: "carrousel Instagram « 5 erreurs »", avant: null, apres: "22 déc. à 10 h, texte en place" },
        { libelle: "post texte LinkedIn « Bilan 2026 »", avant: null, apres: "23 déc. à 8 h 30, texte en place" },
        { libelle: "story Instagram « Coulisses »", avant: null, apres: "24 déc. à 10 h, à écrire" },
        { libelle: "article Substack « Essai »", avant: null, apres: "26 déc. à 10 h, à écrire" },
      ],
    });
    expect((r.pourModele as any).consigne).toMatch(/Rien n'est fait/);
  });

  it("refuse un projet qui n'est pas à elle ou un contenu qui ne va pas, sans proposition", async () => {
    for (const a of [
      { ...args, projetId: 9 },
      { projetId: 5, contenus: [{ reseau: "linkedin", format: "story", jour: "2026-12-22", titre: "S" }] },
      { projetId: 5, contenus: [{ reseau: "instagram", format: "feed_image", jour: "2026-12-20", titre: "Hier" }] },
      { projetId: 5, contenus: [] },
    ]) {
      const r = await OUTIL_AJOUTER_CONTENUS.executer(ctx, a);
      expect((r.pourModele as any).erreur).toBeTruthy();
      expect(r.proposition).toBeUndefined();
    }
    expect(d.ajouterProposition).not.toHaveBeenCalled();
  });

  it("validée, crée les cartes (origine agent) dans le projet", async () => {
    const bilan = await OUTIL_AJOUTER_CONTENUS.aValider.executer(ctx, args);
    expect(c.creerCarteContenu.mock.calls.map(([u, p, x, o]) => [u, p, x.reseau, x.format, x.jour, x.heure, x.texte, o])).toEqual([
      ["u1", 5, "instagram", "carousel", "2026-12-22", "10:00", "Légende", "agent"],
      ["u1", 5, "linkedin", "text", "2026-12-23", "08:30", "Mon bilan", "agent"],
      ["u1", 5, "instagram", "story", "2026-12-24", "10:00", null, "agent"],
      ["u1", 5, "substack", "article", "2026-12-26", "10:00", null, "agent"],
    ]);
    expect(bilan.echecs).toEqual([]);
    expect(bilan.reussis[1]).toBe("post texte LinkedIn « Bilan 2026 » ajouté au 23 déc.");
  });

  it("validée en partie, ne crée que les lignes retenues ; une ligne écartée ne bloque pas les autres", async () => {
    await OUTIL_AJOUTER_CONTENUS.aValider.executer(ctx, { ...args, lignesRetenues: [1, 3] } as any);
    expect(c.creerCarteContenu.mock.calls.map((x) => x[2].titre)).toEqual(["Bilan 2026", "Essai"]);
    // Le 22 déc. est passé, mais la seule ligne retenue est le 23.
    c.creerCarteContenu.mockClear();
    const tard = { ...ctx, maintenant: new Date("2026-12-22T12:00:00Z") };
    expect((await OUTIL_AJOUTER_CONTENUS.aValider.executer(tard, { ...args, lignesRetenues: [1] } as any)).echecs).toEqual([]);
    expect(c.creerCarteContenu).toHaveBeenCalledTimes(1);
  });

  it("validée après coup : projet disparu ou jour passé, rien n'est créé et le bilan le dit", async () => {
    s.getProject.mockResolvedValue(undefined);
    expect((await OUTIL_AJOUTER_CONTENUS.aValider.executer(ctx, args)).echecs).toEqual(["Projet introuvable : aucun contenu ajouté"]);
    s.getProject.mockResolvedValue({ id: 5, name: "Agence JMD" });
    const tard = { ...ctx, maintenant: new Date("2026-12-22T12:00:00Z") };
    expect((await OUTIL_AJOUTER_CONTENUS.aValider.executer(tard, args)).echecs)
      .toEqual(["Contenu 1 : le 2026-12-22 à 10:00 est passé. Aucun contenu ajouté"]);
    expect(c.creerCarteContenu).not.toHaveBeenCalled();
  });
});
