// Annuler un geste de Claude sur la marque, l'offre, un persona, un client ou un livrable
// (spec 2026-12-21-claude-modifie-tout-etape-2). Storage et dépôt mockés.
import { describe, it, expect, vi, beforeEach } from "vitest";

const s = vi.hoisted(() => ({
  getBrandDnaForProject: vi.fn(), upsertBrandDnaForProject: vi.fn(), deleteBrandDnaForProject: vi.fn(), getBrandDna: vi.fn(), upsertBrandDna: vi.fn(),
  getFondations: vi.fn(), upsertFondations: vi.fn(),
  getTargetPersona: vi.fn(), updateTargetPersona: vi.fn(), deleteTargetPersona: vi.fn(),
  getClient: vi.fn(), updateClient: vi.fn(), deleteClient: vi.fn(),
  getContentByIdMemeSupprime: vi.fn(), updateContent: vi.fn(),
}));
const d = vi.hoisted(() => ({ getAction: vi.fn(), marquerAnnulee: vi.fn() }));
const liv = vi.hoisted(() => ({ lire: vi.fn(), supprimerLivrable: vi.fn(), modifierLivrable: vi.fn() }));
vi.mock("../../storage", () => ({ storage: s }));
vi.mock("./depot", () => ({ depot: d }));
vi.mock("../memory/ranger", () => ({ lireSouvenir: vi.fn(), perimerSouvenir: vi.fn() }));
vi.mock("../gestion-posts/historique", () => ({ journaliser: vi.fn() }));
vi.mock("../livrables/deps", () => ({ livrablesDeps: { lire: liv.lire } }));
vi.mock("../livrables/service", () => ({ supprimerLivrable: liv.supprimerLivrable, modifierLivrable: liv.modifierLivrable }));

const { annulerAction } = await import("./journal");

const MAINTENANT = new Date("2026-12-21T10:00:00Z");
const action = (lignes: any[]) => ({ id: 9, userId: "u1", outil: "connecteur:modifier", resume: "r", lignes, createdAt: new Date("2026-12-21T09:00:00Z"), annuleeAt: null });

beforeEach(() => vi.clearAllMocks());

describe("marque", () => {
  it("modifiée : les champs d'avant reviennent, par la fonction de l'écran", async () => {
    d.getAction.mockResolvedValue(action([{ table: "brand_dna", id: 1, avant: { brandVoiceKeywords: ["doux"] }, apres: { brandVoiceKeywords: ["direct"] } }]));
    s.getBrandDnaForProject.mockResolvedValue({ id: 40, userId: "u1", projectId: 1, brandVoiceKeywords: ["direct"] });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.upsertBrandDnaForProject).toHaveBeenCalledWith("u1", 1, { brandVoiceKeywords: ["doux"] });
  });

  it("créée par Claude : retirée si personne n'y a touché ; sinon rien", async () => {
    const ligne = { table: "brand_dna", id: 1, avant: null, apres: { communicationStyle: "direct", updatedAt: "2026-12-21T09:00:00.000Z" } };
    d.getAction.mockResolvedValue(action([ligne]));
    s.getBrandDnaForProject.mockResolvedValue({ id: 41, projectId: 1, communicationStyle: "direct", updatedAt: new Date("2026-12-21T09:00:00Z") });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.deleteBrandDnaForProject).toHaveBeenCalledWith("u1", 1);

    vi.clearAllMocks();
    d.getAction.mockResolvedValue(action([ligne]));
    s.getBrandDnaForProject.mockResolvedValue({ id: 41, projectId: 1, communicationStyle: "direct", updatedAt: new Date("2026-12-21T09:30:00Z") });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: false, raison: "modifiee" });
    expect(s.deleteBrandDnaForProject).not.toHaveBeenCalled();
  });
});

describe("offre", () => {
  const avant = { nom: "Coffret", existe: true };
  const apres = { nom: "Coffret", prix: "49 €", existe: true };

  it("le texte et le statut d'avant reviennent (c'était son offre validée)", async () => {
    d.getAction.mockResolvedValue(action([{ table: "fondations", id: 1, avant: { offre: avant, statutOffre: "valide" }, apres: { offre: apres, statutOffre: "propose" } }]));
    s.getFondations.mockResolvedValue({ userId: "u1", projectId: 1, offre: { existe: true, prix: "49 €", nom: "Coffret" }, statuts: { offre: "propose" } });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.upsertFondations).toHaveBeenCalledWith("u1", 1, { offre: avant, statuts: { offre: "valide" } });
  });

  it("revalidée ou réécrite depuis : rien n'est remis", async () => {
    d.getAction.mockResolvedValue(action([{ table: "fondations", id: 1, avant: { offre: avant, statutOffre: "valide" }, apres: { offre: apres, statutOffre: "propose" } }]));
    s.getFondations.mockResolvedValue({ userId: "u1", projectId: 1, offre: apres, statuts: { offre: "valide" } });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: false, raison: "modifiee" });
    expect(s.upsertFondations).not.toHaveBeenCalled();
  });
});

describe("persona", () => {
  it("créé : supprimé ; modifié : remis", async () => {
    d.getAction.mockResolvedValue(action([{ table: "target_personas", id: 7, avant: null, apres: { name: "Claire" } }]));
    s.getTargetPersona.mockResolvedValue({ id: 7, userId: "u1", name: "Claire" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.deleteTargetPersona).toHaveBeenCalledWith(7, "u1");

    vi.clearAllMocks();
    d.getAction.mockResolvedValue(action([{ table: "target_personas", id: 7, avant: { frustrations: ["prix"] }, apres: { frustrations: ["délais"] } }]));
    s.getTargetPersona.mockResolvedValue({ id: 7, userId: "u1", name: "Claire", frustrations: ["délais"] });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateTargetPersona).toHaveBeenCalledWith(7, "u1", { frustrations: ["prix"] });
  });
});

describe("client", () => {
  it("créé : désactivé (comme « Supprimer » à l'écran) ; rangé : réactivé", async () => {
    d.getAction.mockResolvedValue(action([{ table: "clients", id: 12, avant: null, apres: { name: "Maison Vega" } }]));
    s.getClient.mockResolvedValue({ id: 12, userId: "u1", name: "Maison Vega", isActive: true });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.deleteClient).toHaveBeenCalledWith(12);

    vi.clearAllMocks();
    d.getAction.mockResolvedValue(action([{ table: "clients", id: 12, avant: { isActive: true }, apres: { isActive: false } }]));
    s.getClient.mockResolvedValue({ id: 12, userId: "u1", name: "Maison Vega", isActive: false });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateClient).toHaveBeenCalledWith(12, { isActive: true });
  });

  it("le client d'une autre : introuvable, rien n'est écrit", async () => {
    d.getAction.mockResolvedValue(action([{ table: "clients", id: 12, avant: { urgencyLevel: "medium" }, apres: { urgencyLevel: "high" } }]));
    s.getClient.mockResolvedValue({ id: 12, userId: "u2", urgencyLevel: "high" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: false, raison: "modifiee" });
    expect(s.updateClient).not.toHaveBeenCalled();
  });
});

describe("livrable", () => {
  it("modifié : l'ancien texte revient par modifierLivrable", async () => {
    d.getAction.mockResolvedValue(action([{ table: "livrables", id: 50, avant: { content: "v1" }, apres: { content: "v2" } }]));
    liv.lire.mockResolvedValue({ id: 50, userId: "u1", content: "v2" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(liv.modifierLivrable).toHaveBeenCalledWith({ lire: liv.lire }, 50, "u1", "v1");
  });

  it("déposé et post nourri : le texte du post revient, puis le livrable est retiré", async () => {
    d.getAction.mockResolvedValue(action([
      { table: "livrables", id: 50, avant: null, apres: { content: "Nouveau" } },
      { table: "content", id: 8, avant: { body: "Ancien" }, apres: { body: "Nouveau" } },
    ]));
    liv.lire.mockResolvedValue({ id: 50, userId: "u1", content: "Nouveau" });
    s.getContentByIdMemeSupprime.mockResolvedValue({ id: 8, userId: "u1", body: "Nouveau" });
    expect(await annulerAction("u1", 9, MAINTENANT)).toEqual({ ok: true });
    expect(s.updateContent).toHaveBeenCalledWith(8, { body: "Ancien" });
    expect(liv.supprimerLivrable).toHaveBeenCalledWith({ lire: liv.lire }, 50, "u1");
    expect(s.updateContent.mock.invocationCallOrder[0]).toBeLessThan(liv.supprimerLivrable.mock.invocationCallOrder[0]);
  });
});
