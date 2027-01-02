// Le post de remplacement d'un post de campagne refusé arrive avec ses tâches de
// production (le refusé emporte les siennes à la corbeille, cf. storage.mettreALaCorbeille).
import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({
  storage: {
    createContent: vi.fn(),
    deleteContent: vi.fn(),
    mettreALaCorbeille: vi.fn(async () => true),
    getUserPreferences: vi.fn(async () => ({ workDays: "mon,tue,wed,thu,fri" })),
    getDayAvailabilityRange: vi.fn(async () => []),
    getTasksInRange: vi.fn(async () => []),
    checkSlotAvailability: vi.fn(async () => ({ available: true })),
    createTask: vi.fn(async (t: any) => t),
    getPostsEntre: vi.fn(async () => [] as any[]),
    getTachesAtelier: vi.fn(async () => [] as any[]),
    getTasksForContents: vi.fn(async () => [] as any[]),
    updateTask: vi.fn(async () => ({})),
  },
}));

const insertions = vi.hoisted(() => [] as any[]);
vi.mock("../../db", () => ({
  db: { insert: () => ({ values: async (v: any) => { insertions.push(v); } }) },
  pool: { query: vi.fn(), on: vi.fn() },
}));
vi.mock("../../storage", () => ({ storage: h.storage }));
vi.mock("../memory/embed", () => ({ embedText: vi.fn() }));
vi.mock("./remplacement", () => ({ genererPostRemplacement: vi.fn() }));

const { refusPostDeps } = await import("./deps");

const ligne = (over: any = {}) => ({
  userId: "u1", projectId: 9, campaignId: 3, socialAccountId: null, platform: "linkedin", contentType: "post",
  pillar: "p", goal: "g", intent: null, scheduledFor: new Date(Date.now() + 5 * 86400000), postFormat: "feed_image",
  title: "Remplaçant", body: "b", status: "draft" as const, contentStatus: "idea" as const, postStatus: "pending" as const,
  autoPost: false as const, ...over,
});

beforeEach(() => { vi.clearAllMocks(); insertions.length = 0; });

describe("refusPostDeps.ecrireSouvenir", () => {
  it("un post refusé est mémorisé comme un REJET de la marque (jamais comme une préférence à suivre)", async () => {
    await refusPostDeps.ecrireSouvenir({ userId: "u1", projectId: 9, texte: "Post refusé (linkedin, p) « X » — trop vendeur" });
    expect(insertions).toHaveLength(1);
    expect(insertions[0]).toMatchObject({ userId: "u1", projectId: 9, fil: "cap", entryType: "rejet" });
  });
});

describe("refusPostDeps.creerPost", () => {
  it("post de campagne : crée le post puis l'atelier de sa semaine (ou l'allonge)", async () => {
    h.storage.createContent.mockImplementation(async (c: any) => ({ id: 77, ...c }));
    h.storage.getPostsEntre.mockImplementation(async () => [{ id: 77, ...ligne() }]);
    const cree = await refusPostDeps.creerPost(ligne());
    expect(cree.id).toBe(77);
    const taches = h.storage.createTask.mock.calls.map(([t]: any[]) => t);
    expect(taches.filter((t: any) => t.taskType === "atelier_contenu")).toHaveLength(1);
    expect(taches.some((t: any) => t.contentId != null)).toBe(false);
  });

  it("post hors campagne : aucune tâche", async () => {
    h.storage.createContent.mockImplementation(async (c: any) => ({ id: 78, ...c }));
    await refusPostDeps.creerPost(ligne({ campaignId: null }));
    expect(h.storage.createTask).not.toHaveBeenCalled();
  });

  it("l'échec du placement des tâches ne fait pas échouer la création du remplaçant", async () => {
    h.storage.createContent.mockImplementation(async (c: any) => ({ id: 79, ...c }));
    h.storage.createTask.mockRejectedValueOnce(new Error("db down"));
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(refusPostDeps.creerPost(ligne())).resolves.toMatchObject({ id: 79 });
    err.mockRestore();
  });
});

describe("refusPostDeps.supprimerPost", () => {
  it("le post refusé va à la corbeille (30 jours), il n'est jamais effacé : « Annuler » peut le rendre", async () => {
    await refusPostDeps.supprimerPost("u1", 101);
    expect(h.storage.mettreALaCorbeille).toHaveBeenCalledWith(101, "u1");
    expect(h.storage.deleteContent).not.toHaveBeenCalled();
  });
});
