// Gestes de Claude sur la marque, l'offre et les personas (spec 2026-12-21-claude-modifie-tout-etape-2).
// Storage et fonction de l'écran mockés : aucun test ne touche une base.
import { describe, it, expect, vi, beforeEach } from "vitest";

const s = vi.hoisted(() => ({
  getProject: vi.fn(), getProjects: vi.fn(), getBrandDnaForProject: vi.fn(), getBrandDna: vi.fn(), upsertBrandDnaForProject: vi.fn(),
  getFondations: vi.fn(), getTargetPersonas: vi.fn(), getTargetPersona: vi.fn(), createTargetPersona: vi.fn(), updateTargetPersona: vi.fn(),
}));
const fondations = vi.hoisted(() => ({ ecrireSection: vi.fn() }));
vi.mock("../../storage", () => ({ storage: s }));
vi.mock("../fondations/ecrire-section", () => fondations);

const { adaptateursMarque: A } = await import("./deps-marque");
const MAINTENANT = new Date("2026-12-21T10:00:00Z");
const LUNE = { id: 1, name: "Atelier Lune", userId: "u1", isPrimary: true };

beforeEach(() => {
  vi.clearAllMocks();
  s.getProject.mockImplementation(async (id: number, userId: string) => (id === 1 && userId === "u1" ? LUNE : undefined));
  s.getProjects.mockResolvedValue([LUNE]);
});

describe("marque", () => {
  const propre = { id: 40, userId: "u1", projectId: 1, uniquePositioning: "Bijoux upcyclés", brandVoiceKeywords: ["doux"], updatedAt: new Date("2026-12-01T09:00:00Z") };

  it("marque propre : modifiée par la fonction de l'écran, état d'avant journalisé (id = projet)", async () => {
    s.getBrandDnaForProject.mockResolvedValue(propre);
    s.upsertBrandDnaForProject.mockResolvedValue({ ...propre, uniquePositioning: "Le seul atelier qui…", brandVoiceKeywords: ["direct", "chaleureux"] });
    const f = await A.marque.modifier!("u1", 1, { positionnement: "Le seul atelier qui…", mots_voix: ["direct", "chaleureux"] }, MAINTENANT);
    expect(s.upsertBrandDnaForProject).toHaveBeenCalledWith("u1", 1, { uniquePositioning: "Le seul atelier qui…", brandVoiceKeywords: ["direct", "chaleureux"] });
    expect(f.lignes).toEqual([{
      table: "brand_dna", id: 1,
      avant: { uniquePositioning: "Bijoux upcyclés", brandVoiceKeywords: ["doux"] },
      apres: { uniquePositioning: "Le seul atelier qui…", brandVoiceKeywords: ["direct", "chaleureux"] },
    }]);
    expect(f.libelle).toBe("Atelier Lune");
  });

  it("sans marque propre : créée à partir de la marque générale, comme l'écran ; annulable tant qu'intacte", async () => {
    s.getBrandDnaForProject.mockResolvedValue(undefined);
    s.getBrandDna.mockResolvedValue({ id: 2, userId: "u1", projectId: null, communicationStyle: "posé" });
    const creee = { id: 41, userId: "u1", projectId: 1, communicationStyle: "direct", updatedAt: new Date("2026-12-21T10:00:01Z") };
    s.upsertBrandDnaForProject.mockResolvedValue(creee);
    expect(await A.marque.controlerModification!("u1", 1, { ton: "direct" }, MAINTENANT)).toBeNull();
    const f = await A.marque.modifier!("u1", 1, { ton: "direct" }, MAINTENANT);
    expect(f.lignes).toEqual([{ table: "brand_dna", id: 1, avant: null, apres: { communicationStyle: "direct", updatedAt: "2026-12-21T10:00:01.000Z" } }]);
    expect(f.phrase).toMatch(/marque générale/);
  });

  it("refuse sans marque d'où partir, et le projet d'une autre", async () => {
    s.getBrandDnaForProject.mockResolvedValue(undefined);
    s.getBrandDna.mockResolvedValue(undefined);
    expect(await A.marque.controlerModification!("u1", 1, { ton: "direct" }, MAINTENANT)).toMatch(/se remplit dans Naya/);
    expect(await A.marque.controlerModification!("u2", 1, { ton: "direct" }, MAINTENANT)).toMatch(/introuvable/);
    expect(s.upsertBrandDnaForProject).not.toHaveBeenCalled();
  });

  it("lire : la marque du projet, ou la générale dont il hérite", async () => {
    s.getBrandDnaForProject.mockResolvedValue(undefined);
    s.getBrandDna.mockResolvedValue({ id: 2, userId: "u1", projectId: null, communicationStyle: "posé" });
    const [m] = await A.marque.lire("u1", { limite: 50 }, MAINTENANT);
    expect(m).toMatchObject({ id: 1, projet: "Atelier Lune", propre: false, ton: "posé" });
  });
});

describe("offre", () => {
  const offre = { nom: "Coffret", description: "3 bijoux", pourquoi: "petit prix", existe: true };

  it("validée : Claude ne valide jamais, elle redevient « proposée »", async () => {
    s.getFondations
      .mockResolvedValueOnce({ offre, statuts: { offre: "valide" } })
      .mockResolvedValueOnce({ offre: { ...offre, prix: "49 €" }, statuts: { offre: "propose" } });
    fondations.ecrireSection.mockResolvedValue({ ok: true, statuts: { offre: "propose" } });
    const f = await A.offre.modifier!("u1", 1, { prix: "49 €" }, MAINTENANT);
    expect(fondations.ecrireSection).toHaveBeenCalledWith("u1", 1, "offre", { valeur: { ...offre, prix: "49 €" }, statut: "propose" });
    expect(f.lignes).toEqual([{
      table: "fondations", id: 1,
      avant: { offre, statutOffre: "valide" },
      apres: { offre: { ...offre, prix: "49 €" }, statutOffre: "propose" },
    }]);
    expect(f.phrase).toMatch(/redevient « proposée »/);
  });

  it("proposée : le statut reste celui de l'écran ; null retire le prix", async () => {
    s.getFondations.mockResolvedValue({ offre: { ...offre, prix: "49 €" }, statuts: { offre: "propose" } });
    fondations.ecrireSection.mockResolvedValue({ ok: true, statuts: { offre: "propose" } });
    await A.offre.modifier!("u1", 1, { prix: null }, MAINTENANT);
    expect(fondations.ecrireSection).toHaveBeenCalledWith("u1", 1, "offre", { valeur: offre, statut: undefined });
  });

  it("pas encore d'offre : il faut un nom", async () => {
    s.getFondations.mockResolvedValue(undefined);
    expect(await A.offre.controlerModification!("u1", 1, { prix: "49 €" }, MAINTENANT)).toMatch(/« nom »/);
    expect(await A.offre.controlerModification!("u1", 1, { nom: "Coffret" }, MAINTENANT)).toBeNull();
  });

  it("refus de l'écran : l'écriture échoue, rien n'est journalisé", async () => {
    s.getFondations.mockResolvedValue({ offre, statuts: { offre: "propose" } });
    fondations.ecrireSection.mockResolvedValue({ ok: false, status: 400, message: "offre_nom_requis" });
    await expect(A.offre.modifier!("u1", 1, { description: "x" }, MAINTENANT)).rejects.toThrow(/offre_nom_requis/);
  });
});

describe("persona", () => {
  it("créé tel que Claude le donne : jamais marqué généré, rien de déduit", async () => {
    s.createTargetPersona.mockResolvedValue({ id: 7, name: "Claire, 34 ans" });
    const f = await A.persona.creer!("u1", { nom: "Claire, 34 ans", projet: 1, motivations: ["offrir unique"] }, MAINTENANT);
    expect(s.createTargetPersona).toHaveBeenCalledWith({ userId: "u1", projectId: 1, name: "Claire, 34 ans", motivations: ["offrir unique"], isAiGenerated: false });
    expect(f.lignes).toEqual([{ table: "target_personas", id: 7, avant: null, apres: { name: "Claire, 34 ans" } }]);
  });

  it("modifié champ par champ ; celui d'une autre est introuvable", async () => {
    s.getTargetPersona.mockImplementation(async (id: number, userId: string) => (userId === "u1" ? { id, userId, name: "Claire", frustrations: ["prix"] } : undefined));
    s.updateTargetPersona.mockResolvedValue({ id: 7, userId: "u1", name: "Claire", frustrations: ["délais"] });
    expect(await A.persona.controlerModification!("u2", 7, { frustrations: ["délais"] }, MAINTENANT)).toMatch(/introuvable/);
    const f = await A.persona.modifier!("u1", 7, { frustrations: ["délais"] }, MAINTENANT);
    expect(s.updateTargetPersona).toHaveBeenCalledWith(7, "u1", { frustrations: ["délais"] });
    expect(f.lignes[0]).toEqual({ table: "target_personas", id: 7, avant: { frustrations: ["prix"] }, apres: { frustrations: ["délais"] } });
  });
});
