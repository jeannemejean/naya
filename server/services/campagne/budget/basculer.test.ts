import { describe, expect, it, vi } from "vitest";
import { executerBascule, postsRetirables, proposerBascule, type DepsBascule } from "./basculer";

const MAINTENANT = new Date("2026-12-04T09:00:00Z");
const post = (o: any = {}) => ({
  id: 1, title: "Sujet", campaignId: 7, projectId: 15, platform: "instagram", sourceId: null,
  scheduledFor: new Date("2026-12-10T08:00:00Z"), publishedAt: null, postStatus: "pending",
  mediaUrl: null, mediaIds: null, ...o,
});

describe("postsRetirables", () => {
  it("garde les posts commencés (média, étape faite), publiés, passés, déclinés et les messages privés", () => {
    const posts = [
      post({ id: 1 }),
      post({ id: 2, mediaUrl: "https://r2/x.mp4" }),
      post({ id: 3 }),
      post({ id: 4, scheduledFor: new Date("2026-12-01T08:00:00Z") }),
      post({ id: 5, platform: "instagram-dm" }),
      post({ id: 6, sourceId: 1 }),
      post({ id: 7, postStatus: "posted" }),
      post({ id: 8, mediaIds: ["m1"] }),
      post({ id: 9, campaignId: null }),
    ];
    const taches = [{ contentId: 3, completed: true }, { contentId: 1, completed: false }];
    expect(postsRetirables(posts, taches, MAINTENANT).map((p) => p.id)).toEqual([1]);
  });
  it("un post que le budget a lui-même écrit (sujet marqué écrit) n'est jamais retiré", () => {
    expect(postsRetirables([post({ id: 1, title: "Écrit" }), post({ id: 2 })], [], MAINTENANT, new Set(["7|Écrit"])).map((p) => p.id)).toEqual([2]);
  });
});

function deps(over: Partial<DepsBascule> = {}): DepsBascule {
  return {
    postsAVenir: vi.fn(async () => [post({ id: 1 }), post({ id: 2, scheduledFor: new Date("2026-12-20T08:00:00Z") })]),
    tachesDe: vi.fn(async () => [{ id: 50, contentId: 1, completed: false, archivedAt: null }]),
    dejaProposee: vi.fn(async () => false),
    proposer: vi.fn(async () => ({})),
    retirer: vi.fn(async () => {}),
    archiverTache: vi.fn(async () => {}),
    journaliser: vi.fn(async () => {}),
    ecrire: vi.fn(async () => ({ sources: 1, declinaisons: 1 })),
    reajusterAteliers: vi.fn(async () => {}),
    sujetsEcrits: vi.fn(async () => new Set<string>()),
    ...over,
  };
}

describe("proposerBascule", () => {
  it("propose les posts retirables, avec leur nombre et la dernière date", async () => {
    const d = deps();
    expect(await proposerBascule("u", MAINTENANT, d)).toEqual({ proposee: true });
    expect(d.proposer).toHaveBeenCalledWith("u", { postIds: [1, 2], n: 2, jusquau: "2026-12-20" }, MAINTENANT);
  });
  it("une seule fois", async () => {
    const d = deps({ dejaProposee: vi.fn(async () => true) });
    expect(await proposerBascule("u", MAINTENANT, d)).toEqual({ proposee: false });
    expect(d.postsAVenir).not.toHaveBeenCalled();
  });
  it("rien à retirer : pas de proposition", async () => {
    const d = deps({ postsAVenir: vi.fn(async () => []) });
    expect(await proposerBascule("u", MAINTENANT, d)).toEqual({ proposee: false });
  });
});

describe("bascule et écriture du budget", () => {
  it("proposerBascule n'inclut pas les posts écrits par le budget", async () => {
    const d = deps({ sujetsEcrits: vi.fn(async () => new Set(["7|Sujet"])) });
    expect(await proposerBascule("u", MAINTENANT, d)).toEqual({ proposee: false });
  });
});

describe("executerBascule", () => {
  it("retire chaque post encore retirable, archive ses étapes non faites, journalise post_retire (annulable), puis réécrit la semaine", async () => {
    const d = deps();
    const r = await executerBascule("u", [1, 2, 99], MAINTENANT, d);
    expect(r).toEqual({ retires: 2 });
    expect(d.retirer).toHaveBeenCalledWith(1);
    expect(d.archiverTache).toHaveBeenCalledWith(50);
    const [lignes] = (d.journaliser as any).mock.calls[0];
    expect(lignes).toHaveLength(2);
    expect(lignes[0]).toMatchObject({
      userId: "u", contentId: 1, action: "post_retire",
      raison: "Au-delà de ton budget de production : son sujet reste dans le fil de la campagne.",
      avant: { title: "Sujet", scheduledFor: "2026-12-10T08:00:00.000Z", scheduledDate: "2026-12-10" },
      apres: { scheduledFor: null, archive: true, tachesArchivees: [50] },
    });
    expect(d.ecrire).toHaveBeenCalledWith("u", [15]);
    // Les ateliers des semaines touchées suivent (avant la réécriture).
    expect(d.reajusterAteliers).toHaveBeenCalledWith("u", ["2026-12-07", "2026-12-14"]);
    expect((d.reajusterAteliers as any).mock.invocationCallOrder[0]).toBeLessThan((d.ecrire as any).mock.invocationCallOrder[0]);
  });
  it("un post qui a reçu un média entre-temps n'est pas retiré", async () => {
    const d = deps({ postsAVenir: vi.fn(async () => [post({ id: 1, mediaUrl: "x" })]) });
    expect(await executerBascule("u", [1], MAINTENANT, d)).toEqual({ retires: 0 });
    expect(d.retirer).not.toHaveBeenCalled();
  });
});
