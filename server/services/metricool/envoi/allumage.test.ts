import { describe, expect, it, vi } from "vitest";
import { listeAllumage, envoyerAllumage, type DepsAllumage } from "./allumage";

const MAINTENANT = new Date("2026-12-21T10:00:00.000Z");
const post = (o: any) => ({ userId: "u1", projectId: 15, title: "Le post", platform: "instagram", postFormat: "reel", contentStatus: "ready",
  autoPost: false, postStatus: "pending", scheduledFor: new Date("2026-12-23T09:00:00.000Z"), publishedAt: null, supprimeLe: null, metricoolRef: null, origine: null, ...o });

function deps(posts: any[], o: Partial<DepsAllumage> = {}) {
  const d = {
    maintenant: () => MAINTENANT,
    postsValides: vi.fn(async () => posts),
    dejaDansMetricool: vi.fn(async () => new Map<number, "remplace" | "doute">()),
    routage: vi.fn(async (_u: string, p: any) => (p.platform === "pinterest"
      ? { par: "refus" as const, message: "Pinterest ne part pas par Metricool." }
      : { par: "metricool" as const, cx: {} as any, marque: {} as any })),
    problemes: vi.fn(async (_u: string, p: any) => (p.mediaIds?.length === 0 ? ["Ce format demande une vidéo."] : [])),
    envoyer: vi.fn(async () => ({ envoi: "programme" as const })),
    ...o,
  };
  return d as typeof d & DepsAllumage;
}

describe("listeAllumage (premier allumage : la liste montrée avant tout envoi)", () => {
  it("chaque post validé du projet : part, ou la raison pour laquelle il ne part pas", async () => {
    const d = deps([
      post({ id: 1 }),
      post({ id: 2, scheduledFor: new Date("2026-12-20T09:00:00.000Z") }),
      post({ id: 3 }),
      post({ id: 4 }),
      post({ id: 5, platform: "pinterest" }),
      post({ id: 6, mediaIds: [] }),
      post({ id: 7, autoPost: true, contentStatus: "draft" }),
    ], { dejaDansMetricool: vi.fn(async () => new Map([[3, "remplace" as const], [4, "doute" as const]])) });
    const l = await listeAllumage(d, "u1");
    expect(l.map((x) => [x.id, x.partira, x.partira ? null : x.raison])).toEqual([
      [1, true, null],
      [2, false, "Sa date est passée : il ne part pas."],
      [3, false, "Un post écrit dans Metricool le remplace déjà : il ne part pas."],
      [4, false, "Un post écrit dans Metricool le remplace peut-être : réponds sur sa carte, puis reviens ici."],
      [5, false, "Pinterest ne part pas par Metricool."],
      [6, false, "Ce format demande une vidéo."],
      [7, true, null],
    ]);
    expect(l[0]).toMatchObject({ titre: "Le post", reseau: "instagram", date: "2026-12-23T09:00:00.000Z" });
    expect(d.envoyer).not.toHaveBeenCalled();
  });

  it("jamais un post publié, à la corbeille, écrit hors de Naya, déjà envoyé ou pas validé", async () => {
    const d = deps([
      post({ id: 1, publishedAt: new Date() }), post({ id: 2, supprimeLe: new Date() }), post({ id: 3, origine: "metricool" }),
      post({ id: 4, metricoolRef: "901:instagram" }), post({ id: 5, contentStatus: "draft" }), post({ id: 6, postStatus: "uploading" }),
    ]);
    expect(await listeAllumage(d, "u1")).toEqual([]);
  });

  it("prévu dans moins de 10 minutes : ne part pas (date passée pour l'envoi)", async () => {
    const d = deps([post({ id: 1, scheduledFor: new Date(MAINTENANT.getTime() + 8 * 60_000) }), post({ id: 2, scheduledFor: new Date(MAINTENANT.getTime() + 11 * 60_000) })]);
    expect((await listeAllumage(d, "u1")).map((x) => [x.id, x.partira])).toEqual([[1, false], [2, true]]);
  });

  it("un post que le projet ne route pas par Metricool (article, téléphone) n'est pas listé", async () => {
    const d = deps([post({ id: 1 })], { routage: vi.fn(async () => ({ par: "actuel" as const })) });
    expect(await listeAllumage(d, "u1")).toEqual([]);
  });
});

describe("envoyerAllumage", () => {
  it("n'envoie que les posts montrés à Jeanne et qui partent ; dit ce qui a raté", async () => {
    const d = deps([post({ id: 1 }), post({ id: 2, scheduledFor: new Date("2026-12-20T09:00:00.000Z") }), post({ id: 3 }), post({ id: 4 })]);
    d.envoyer.mockImplementation(async (_u: string, p: any) => (p.id === 4 ? { envoi: "echec", message: "Metricool n'a pas répondu." } : { envoi: "programme" }) as any);
    const r = await envoyerAllumage(d, "u1", [1, 2, 4]);
    expect(d.envoyer.mock.calls.map((c: any) => c[1].id)).toEqual([1, 4]);
    expect(r).toEqual({ envoyes: 1, attenteClient: 0, echecs: [{ id: 4, titre: "Le post", message: "Metricool n'a pas répondu." }] });
  });

  it("un post qui attend le client (lot 8) n'est pas compté comme envoyé", async () => {
    const d = deps([post({ id: 1 }), post({ id: 3 })]);
    d.envoyer.mockImplementation(async (_u: string, p: any) => ({ envoi: p.id === 3 ? "attente_client" : "programme" }) as any);
    expect(await envoyerAllumage(d, "u1", [1, 3])).toEqual({ envoyes: 1, attenteClient: 1, echecs: [] });
  });

  it("un post que Metricool avait déjà publié n'est pas compté comme envoyé", async () => {
    const d = deps([post({ id: 1 }), post({ id: 3 })]);
    d.envoyer.mockImplementation(async (_u: string, p: any) => ({ envoi: p.id === 3 ? "deja_publie" : "programme" }) as any);
    expect(await envoyerAllumage(d, "u1", [1, 3])).toEqual({ envoyes: 1, attenteClient: 0, echecs: [] });
  });
});
