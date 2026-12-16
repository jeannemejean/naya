import { describe, it, expect, vi } from "vitest";
import { agregerReleve, releveDuProjet, reelsDuProjet, statsDuProjet, texteReleve, type DepsReleve } from "./releve";

const MAINTENANT = new Date("2026-12-02T09:00:00Z");
const jour = (j: number, h = 9) => new Date(MAINTENANT.getTime() + j * 86_400_000 + (h - 9) * 3_600_000).toISOString();
const post = (j: number, reseau = "linkedin", publie = j <= 0) => ({ reseau, prevuLe: jour(j), publie, texte: `Actu ${j}` });

describe("agregerReleve (ce que la marque publie hors de Naya)", () => {
  it("régularité : posts publiés par semaine sur 4 semaines, ce qui est déjà programmé sur 7 jours", () => {
    const posts = [
      ...[-27, -26, -20, -13, -12, -11, -6, -5, -4, -3, -1].map((j) => post(j)),
      post(-2, "linkedin", false), // prévu, jamais parti : ne compte pas
      post(1), post(2), post(3, "instagram"),
    ];
    const r = agregerReleve({ posts, stats: [], maintenant: MAINTENANT, marques: ["Agence JMD"], limites: [] });
    expect(r.semaines).toEqual([2, 1, 3, 5]);
    expect(r.publiesParSemaine).toBe(2.8);
    expect(r.prevus7j).toBe(3);
    expect(r.parReseau.find((x) => x.reseau === "linkedin")).toMatchObject({ publies28j: 11, prevus7j: 2 });
    expect(r.parReseau.find((x) => x.reseau === "instagram")).toMatchObject({ publies28j: 0, prevus7j: 1 });
  });
  it("chiffres : moyennes par réseau et les 3 posts qui ont le plus fait réagir", () => {
    const stat = (n: number, interactions: number | null, portee: number | null) => ({ reseau: "instagram", publieLe: jour(-n), texte: `Post ${n}`, url: null, portee, vues: null, interactions, enregistrements: null, partages: null });
    const r = agregerReleve({ posts: [], stats: [stat(1, 10, 100), stat(2, 50, 300), stat(3, 30, null), stat(4, null, 200), stat(5, 5, 50)], maintenant: MAINTENANT, marques: [], limites: [] });
    expect(r.parReseau.find((x) => x.reseau === "instagram")).toMatchObject({ postsMesures: 5, interactionsMoyennes: 24, porteeMoyenne: 163 });
    expect(r.meilleurs.map((m) => m.texte)).toEqual(["Post 2", "Post 3", "Post 1"]);
  });
});

describe("texteReleve (pour la génération et le chat)", () => {
  it("dit la cadence hors de Naya, ce qui est programmé, les chiffres et les limites", () => {
    const t = texteReleve({ marques: ["Agence JMD"], publiesParSemaine: 21, semaines: [20, 21, 22, 21], prevus7j: 21,
      parReseau: [{ reseau: "instagram", publies28j: 84, prevus7j: 21, postsMesures: 80, porteeMoyenne: 410, interactionsMoyennes: 12 }],
      meilleurs: [], limites: ["statistiques_refusees"] });
    expect(t).toMatch(/Agence JMD/);
    expect(t).toMatch(/21 posts publiés par semaine/);
    expect(t).toMatch(/21 déjà programmés/);
    expect(t).toMatch(/instagram : 84 publiés en 4 semaines, portée moyenne 410, 12 interactions/);
    expect(t).toMatch(/statistiques refusées/);
  });
});

describe("releveDuProjet", () => {
  const deps = (over: Partial<DepsReleve> = {}): DepsReleve => ({
    connexion: vi.fn(async () => ({ jeton: "t", mcUserId: "7", marques: [
      { blogId: "20", nom: "Agence JMD", projectId: 15 }, { blogId: "30", nom: "Encore Merci", projectId: 18 },
    ] })),
    posts: vi.fn(async () => ({ ok: true as const, posts: [post(-1)] })),
    stats: vi.fn(async () => ({ ok: true as const, posts: [] })),
    ...over,
  });
  it("seules les marques reliées au projet ; null sans marque reliée", async () => {
    const d = deps();
    const r = await releveDuProjet("u1", 15, MAINTENANT, d, { cache: false });
    expect(r?.marques).toEqual(["Agence JMD"]);
    expect((d.posts as any).mock.calls.every((c: any[]) => c[0].blogId === "20")).toBe(true);
    expect(await releveDuProjet("u1", 17, MAINTENANT, d, { cache: false })).toBeNull();
  });
  it("Metricool refuse ou ne répond pas : un relevé partiel qui le dit, jamais de chiffre inventé", async () => {
    const d = deps({ posts: vi.fn(async () => ({ ok: false as const, raison: "erreur" as const })), stats: vi.fn(async () => ({ ok: false as const, raison: "refuse" as const })) });
    const r = await releveDuProjet("u1", 15, MAINTENANT, d, { cache: false });
    expect(r?.limites).toEqual(expect.arrayContaining(["posts_indisponibles", "statistiques_refusees"]));
    expect(r?.publiesParSemaine).toBeNull();
  });
});

describe("reelsDuProjet", () => {
  const cx = vi.fn(async () => ({ jeton: "t", mcUserId: "7", marques: [{ blogId: "20", nom: "Agence JMD", projectId: 15 }] }));
  const reel = { reseau: "instagram_reels", publieLe: jour(-2), texte: "R", url: "u", portee: null, vues: 10, interactions: null, enregistrements: null, partages: null };
  it("les réels Instagram des marques du projet sur 90 jours", async () => {
    const stats = vi.fn(async () => ({ ok: true as const, posts: [reel] }));
    const r = await reelsDuProjet("u1", 15, MAINTENANT, { connexion: cx, posts: vi.fn(), stats } as any);
    expect(r).toEqual([reel]);
    expect(stats).toHaveBeenCalledWith(expect.objectContaining({ blogId: "20" }), "instagram_reels", new Date(MAINTENANT.getTime() - 90 * 86_400_000), MAINTENANT);
  });
  it("lecture refusée, sans connexion ou sans marque : null", async () => {
    const refuse = vi.fn(async () => ({ ok: false as const, raison: "refuse" as const }));
    expect(await reelsDuProjet("u1", 15, MAINTENANT, { connexion: cx, posts: vi.fn(), stats: refuse } as any)).toBeNull();
    expect(await reelsDuProjet("u1", 15, MAINTENANT, { connexion: async () => null, posts: vi.fn(), stats: refuse } as any)).toBeNull();
    expect(await reelsDuProjet("u1", 99, MAINTENANT, { connexion: cx, posts: vi.fn(), stats: refuse } as any)).toBeNull();
  });
});

describe("statsDuProjet (atelier v2, ce qui marche)", () => {
  const cx = { jeton: "j", mcUserId: 1, marques: [{ blogId: 7, nom: "JMD", projectId: 15 }] } as any;
  const stat = (o: any = {}) => ({ reseau: "instagram", publieLe: "2026-12-02T10:00:00.000Z", texte: "Un post", url: "https://i/1", portee: 100, vues: null, interactions: 5, enregistrements: null, partages: null, ...o });
  const deps = (over: Partial<DepsReleve> = {}): DepsReleve => ({
    connexion: vi.fn(async () => cx),
    posts: vi.fn(async () => ({ ok: true as const, posts: [] })),
    stats: vi.fn(async (_c, r) => ({ ok: true as const, posts: r === "instagram_reels" ? [stat({ url: "https://i/2", texte: "Un reel" })] : r === "instagram" ? [stat(), stat({ url: "https://i/2", texte: "Un reel" })] : [] })),
    ...over,
  });
  const t = new Date("2026-12-20T10:00:00Z");

  it("sans connexion ou sans marque reliée → non connecté", async () => {
    expect(await statsDuProjet("u", 15, t, deps({ connexion: vi.fn(async () => null) }), { cache: false })).toBe("non_connecte");
    expect(await statsDuProjet("u", 16, t, deps(), { cache: false })).toBe("non_connecte");
  });
  it("une lecture refusée ou en erreur → illisible", async () => {
    expect(await statsDuProjet("u", 15, t, deps({ stats: vi.fn(async () => ({ ok: false as const, raison: "refuse" as const })) }), { cache: false })).toBe("illisible");
  });
  it("TikTok refusé pour une marque sans TikTok : ignoré quand Instagram se lit", async () => {
    const r = await statsDuProjet("u", 15, t, deps({ stats: vi.fn(async (_c, res) => (res === "tiktok" ? { ok: false as const, raison: "refuse" as const } : { ok: true as const, posts: res === "instagram" ? [stat()] : [] })) }), { cache: false });
    expect(Array.isArray(r) && r.length).toBe(1);
  });
  it("une panne passagère d'un réseau (erreur) → illisible, jamais une liste partielle", async () => {
    const r = await statsDuProjet("u", 15, t, deps({ stats: vi.fn(async (_c, res) => (res === "instagram" ? { ok: false as const, raison: "erreur" as const } : { ok: true as const, posts: [stat()] })) }), { cache: false });
    expect(r).toBe("illisible");
  });
  it("réseau indisponible pour la marque : ignoré, pas une panne", async () => {
    const r = await statsDuProjet("u", 15, t, deps({ stats: vi.fn(async (_c, res) => (res === "tiktok" ? { ok: false as const, raison: "indisponible" as const } : { ok: true as const, posts: [] })) }), { cache: false });
    expect(r).toEqual([]);
  });
  it("chaque stat porte son type ; un reel lu deux fois ne compte qu'une fois (reel)", async () => {
    const r = await statsDuProjet("u", 15, t, deps(), { cache: false });
    expect(Array.isArray(r) && r.map((x) => [x.url, x.type])).toEqual([["https://i/1", "post"], ["https://i/2", "reel"]]);
  });
});

describe("cache : une panne passagère de Metricool ne reste pas à l'écran", () => {
  const cx = { jeton: "j", mcUserId: 1, marques: [{ blogId: 7, nom: "JMD", projectId: 15 }] } as any;
  const t = new Date("2026-12-20T10:00:00Z");
  const apres = (min: number) => new Date(t.getTime() + min * 60_000);
  const panne = { ok: false as const, raison: "erreur" as const };
  const deps = (o: Partial<DepsReleve> = {}): DepsReleve => ({
    connexion: vi.fn(async () => cx), posts: vi.fn(async () => ({ ok: true as const, posts: [] })), stats: vi.fn(async () => ({ ok: true as const, posts: [] })), ...o,
  });
  it("les chiffres illisibles se relisent au bout de 2 minutes (pas 20), les bons restent 20 minutes", async () => {
    expect(await statsDuProjet("cache-a", 15, t, deps({ stats: vi.fn(async () => panne) }))).toBe("illisible");
    const bon = deps();
    expect(await statsDuProjet("cache-a", 15, apres(1), bon)).toBe("illisible"); // pas de martèlement
    expect(bon.stats).not.toHaveBeenCalled();
    expect(await statsDuProjet("cache-a", 15, apres(3), bon)).toEqual([]);
    const relu = deps();
    await statsDuProjet("cache-a", 15, apres(20), relu);
    expect(relu.stats).not.toHaveBeenCalled();
  });
  it("un relevé aux posts illisibles, ou fait avant de relier la marque, ne reste pas 6 heures", async () => {
    const r = await releveDuProjet("cache-b", 15, t, deps({ posts: vi.fn(async () => panne) }));
    expect(r?.publiesParSemaine).toBeNull();
    expect((await releveDuProjet("cache-b", 15, apres(3), deps()))?.publiesParSemaine).toBe(0);
    expect(await releveDuProjet("cache-c", 15, t, deps({ connexion: vi.fn(async () => null) }))).toBeNull();
    expect(await releveDuProjet("cache-c", 15, apres(3), deps())).not.toBeNull();
    const relu = deps();
    await releveDuProjet("cache-b", 15, apres(300), relu);
    expect(relu.posts).not.toHaveBeenCalled();
  });
});
