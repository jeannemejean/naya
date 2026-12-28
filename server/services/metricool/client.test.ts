import { describe, it, expect, vi } from "vitest";
import { lirePostsPlanifies, marquesMetricool, storiesMetricool, postsMetricool, postsPlanifiesMetricool, statsLinkedinMetricool, statsPostsMetricool, URL_API_METRICOOL } from "./client";

const cx = { jeton: "tok", mcUserId: "11", blogId: "22" };
const D = new Date("2026-11-10T00:00:00Z"); const F = new Date("2026-11-25T09:00:00Z");
const rep = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as any;

describe("postsMetricool", () => {
  it("appelle l'endpoint documenté avec le jeton dans X-Mc-Auth, userId et blogId", async () => {
    const f = vi.fn(async () => rep(200, { data: [] }));
    await postsMetricool(cx, D, F, f as any);
    const [url, init] = (f.mock.calls[0] as any);
    expect(String(url)).toMatch(new RegExp(`^${URL_API_METRICOOL}/v2/scheduler/posts\\?`));
    expect(String(url)).toContain("userId=11");
    expect(String(url)).toContain("blogId=22");
    expect(init.headers["X-Mc-Auth"]).toBe("tok");
    // Bornes en heure de Paris (D = 10 nov. 0 h UTC = 1 h à Paris).
    expect(String(url)).toContain("start=2026-11-10T01%3A00%3A00");
  });
  it("lit réseau, date prévue, publié ou non", async () => {
    const f = vi.fn(async () => rep(200, { data: [
      { text: "Actu 1", publicationDate: { dateTime: "2026-11-12T09:00:00", timezone: "Europe/Paris" }, providers: [{ network: "linkedin", status: "PUBLISHED" }, { network: "instagram", status: "ERROR" }] },
    ] }));
    const r = await postsMetricool(cx, D, F, f as any);
    // 9 h à Paris le 12 nov. = 8 h UTC.
    expect(r).toEqual({ ok: true, posts: [
      { reseau: "linkedin", prevuLe: "2026-11-12T08:00:00.000Z", publie: true, texte: "Actu 1" },
      { reseau: "instagram", prevuLe: "2026-11-12T08:00:00.000Z", publie: false, texte: "Actu 1" },
    ] });
  });
  it("401/403 : refuse ; autre erreur : erreur ; réponse illisible : indisponible", async () => {
    expect(await postsMetricool(cx, D, F, (async () => rep(403, {})) as any)).toEqual({ ok: false, raison: "refuse" });
    expect(await postsMetricool(cx, D, F, (async () => rep(401, {})) as any)).toEqual({ ok: false, raison: "refuse" });
    expect(await postsMetricool(cx, D, F, (async () => rep(500, {})) as any)).toEqual({ ok: false, raison: "erreur" });
    expect(await postsMetricool(cx, D, F, (async () => rep(200, { pas: "de data" })) as any)).toEqual({ ok: false, raison: "indisponible" });
    expect(await postsMetricool(cx, D, F, (async () => { throw new Error("fetch failed"); }) as any)).toEqual({ ok: false, raison: "erreur" });
  });
});

describe("statsPostsMetricool (Swagger public, 2 déc. 2026)", () => {
  it("Instagram : l'endpoint documenté, bornes en heure de Paris, chiffres lus", async () => {
    const f = vi.fn(async () => rep(200, { data: [
      { content: "Actu", url: "https://ig/p/1", publishedAt: { dateTime: "2026-11-12T09:00:00", timezone: "Europe/Paris" }, reach: 820, views: 1200, interactions: 45, saved: 7, shares: 3 },
    ] }));
    const r = await statsPostsMetricool(cx, "instagram", D, F, f as any);
    const [url, init] = (f.mock.calls[0] as any);
    expect(String(url)).toMatch(new RegExp(`^${URL_API_METRICOOL}/v2/analytics/posts/instagram\\?`));
    expect(String(url)).toContain("userId=11");
    expect(String(url)).toContain("blogId=22");
    expect(String(url)).toContain("from=2026-11-10T01%3A00%3A00");
    expect(init.headers["X-Mc-Auth"]).toBe("tok");
    expect(r).toEqual({ ok: true, posts: [{ reseau: "instagram", publieLe: "2026-11-12T08:00:00.000Z", texte: "Actu", url: "https://ig/p/1", portee: 820, vues: 1200, interactions: 45, enregistrements: 7, partages: 3 }] });
  });
  it("Reels et TikTok : leurs endpoints et leurs champs", async () => {
    const f = vi.fn(async (u: string) => rep(200, { data: String(u).includes("tiktok")
      ? [{ videoDescription: "Vidéo", shareUrl: "https://tt/1", createTime: "2026-11-13T10:00:00", reach: 300, viewCount: 900, likeCount: 50, commentCount: 5, shareCount: 2, saves: 4 }]
      : [{ content: "Reel", url: "https://ig/r/1", publishedAt: { dateTime: "2026-11-14T18:00:00", timezone: "Europe/Paris" }, reach: 2000, views: 5000, interactions: 120, saved: 30, shares: 12 }] }));
    const reels: any = await statsPostsMetricool(cx, "instagram_reels", D, F, f as any);
    expect(String((f.mock.calls[0] as any)[0])).toContain("/v2/analytics/reels/instagram?");
    expect(reels.posts[0]).toMatchObject({ reseau: "instagram", vues: 5000, portee: 2000 });
    const tt: any = await statsPostsMetricool(cx, "tiktok", D, F, f as any);
    expect(tt.posts[0]).toMatchObject({ reseau: "tiktok", texte: "Vidéo", vues: 900, interactions: 55, enregistrements: 4, partages: 2 });
  });
  it("refus et réponses illisibles comme pour les posts programmés", async () => {
    expect(await statsPostsMetricool(cx, "instagram", D, F, (async () => rep(403, {})) as any)).toEqual({ ok: false, raison: "refuse" });
    expect(await statsPostsMetricool(cx, "instagram", D, F, (async () => rep(200, {})) as any)).toEqual({ ok: false, raison: "indisponible" });
  });
});

describe("statsLinkedinMetricool (Swagger public, 28 déc. 2026)", () => {
  const li = (o: any = {}) => ({
    postId: "urn:li:share:1", created: { dateTime: "2026-12-09T09:00:00", timezone: "Europe/Paris" }, comment: "On a enterré les influenceurs un peu vite.\nLa suite.",
    url: "https://www.linkedin.com/feed/update/urn:li:share:1", impressions: 268, uniqueImpressions: 202, likes: 4, comments: 1, shares: 0, ...o,
  });
  const lire = (data: unknown, status = 200) => statsLinkedinMetricool(cx, D, F, (async () => rep(status, data)) as any);

  it("l'endpoint documenté, le jeton en en-tête, les chiffres lus", async () => {
    const f = vi.fn(async () => rep(200, { data: [li()] }));
    const r = await statsLinkedinMetricool(cx, D, F, f as any);
    const [url, init] = (f.mock.calls[0] as any);
    expect(String(url)).toMatch(new RegExp(`^${URL_API_METRICOOL}/v2/analytics/posts/linkedin\\?`));
    expect(String(url)).toContain("blogId=22");
    expect(String(url)).toContain("from=2026-11-10T01%3A00%3A00");
    expect(String(url)).not.toContain("tok");
    expect(init.headers["X-Mc-Auth"]).toBe("tok");
    expect(init.method ?? "GET").toBe("GET");
    expect(r).toEqual({ ok: true, posts: [{
      id: "urn:li:share:1", publieLe: "2026-12-09T08:00:00.000Z", texte: "On a enterré les influenceurs un peu vite.\nLa suite.",
      url: "https://www.linkedin.com/feed/update/urn:li:share:1", vues: 268, personnes: 202, reactions: 4, commentaires: 1, partages: 0,
    }] });
  });
  it("un chiffre absent reste absent (null), un vrai zéro reste zéro", async () => {
    const r: any = await lire({ data: [li({ uniqueImpressions: null, likes: undefined, comments: 0 })] });
    expect(r.posts[0]).toMatchObject({ personnes: null, reactions: null, commentaires: 0 });
  });
  it("une date illisible : le post est ignoré, les autres restent", async () => {
    const r: any = await lire({ data: [li({ created: null }), li({ created: { dateTime: "hier" }, postId: "b" }), li({ postId: "c" })] });
    expect(r.posts.map((p: any) => p.id)).toEqual(["c"]);
  });
  it("le même post rendu deux fois ne compte qu'une fois", async () => {
    const r: any = await lire({ data: [li(), li()] });
    expect(r.posts).toHaveLength(1);
  });
  it("sans texte principal, le titre puis la description ; un lien qui n'est pas https est retiré", async () => {
    const r: any = await lire({ data: [li({ comment: "", title: "Un article", url: "javascript:alert(1)" }), li({ postId: "b", comment: null, title: null, description: "Une description" })] });
    expect(r.posts[0]).toMatchObject({ texte: "Un article", url: null });
    expect(r.posts[1].texte).toBe("Une description");
  });
  it("refus, réponse illisible, panne", async () => {
    expect(await lire({}, 403)).toEqual({ ok: false, raison: "refuse" });
    expect(await lire({}, 400)).toEqual({ ok: false, raison: "indisponible" });
    expect(await lire({}, 500)).toEqual({ ok: false, raison: "erreur" });
    expect(await lire({ pas: "de data" })).toEqual({ ok: false, raison: "indisponible" });
    expect(await statsLinkedinMetricool(cx, D, F, (async () => { throw new Error("fetch failed"); }) as any)).toEqual({ ok: false, raison: "erreur" });
  });
});

describe("marquesMetricool", () => {
  it("liste les marques du compte par l'endpoint documenté (jeton en en-tête, userId seul)", async () => {
    const f = vi.fn(async () => rep(200, [
      { id: 6238528, userId: 48, label: "Agence JMD " },
      { id: 7185063, userId: 48, label: "Encore Merci" },
      { id: 99, userId: 48 },
    ]));
    const r = await marquesMetricool("tok", "48", f as any);
    const [url, init] = (f.mock.calls[0] as any);
    expect(String(url)).toBe(`${URL_API_METRICOOL}/admin/simpleProfiles?userId=48`);
    expect(init.headers["X-Mc-Auth"]).toBe("tok");
    expect(r).toEqual({ ok: true, marques: [
      { blogId: "6238528", nom: "Agence JMD" }, { blogId: "7185063", nom: "Encore Merci" }, { blogId: "99", nom: "99" },
    ] });
  });
  it("accepte aussi { data: [...] } ; refus et erreurs comme pour les posts", async () => {
    expect(await marquesMetricool("t", "1", (async () => rep(200, { data: [{ id: 1, label: "A" }] })) as any)).toEqual({ ok: true, marques: [{ blogId: "1", nom: "A" }] });
    expect(await marquesMetricool("t", "1", (async () => rep(401, {})) as any)).toEqual({ ok: false, raison: "refuse" });
    expect(await marquesMetricool("t", "1", (async () => rep(200, { rien: 1 })) as any)).toEqual({ ok: false, raison: "indisponible" });
    expect(await marquesMetricool("t", "1", (async () => { throw new Error("x"); }) as any)).toEqual({ ok: false, raison: "erreur" });
  });
});

describe("lirePostsPlanifies", () => {
  const post = (o: any = {}) => ({
    id: "p1", text: "Texte", publicationDate: { dateTime: "2026-12-10T11:00:00", timezone: "Europe/Paris" },
    providers: [{ network: "linkedin", status: "PENDING" }, { network: "instagram", status: "PUBLISHED" }],
    media: ["https://m/1.jpg"], ...o,
  });
  it("une entrée par post et par réseau, même id, statut et instant recopiés", () => {
    const r = lirePostsPlanifies({ data: [post()] });
    expect(r.map((x) => [x.id, x.reseau, x.statut])).toEqual([["p1", "linkedin", "PENDING"], ["p1", "instagram", "PUBLISHED"]]);
    expect(r[0].prevuLe).toBe("2026-12-10T10:00:00.000Z");
    expect(r[0].media).toBe("https://m/1.jpg");
    expect(r[0].format).toBe("feed_image");
  });
  it("TRIAL_REEL + #ReadingRoom : essaiNews ; sans le hashtag : reel normal", () => {
    const ig = { providers: [{ network: "instagram", status: "PENDING" }], instagramData: { type: "TRIAL_REEL" } };
    expect(lirePostsPlanifies([post({ ...ig, text: "News #ReadingRoom" })])[0].essaiNews).toBe(true);
    const r = lirePostsPlanifies([post({ ...ig, text: "Autre" })])[0];
    expect(r.essaiNews).toBe(false);
    expect(r.format).toBe("reel");
  });
  it("sans média : text, media null ; 7 images + PDF LinkedIn : carousel ; vidéo : feed_video", () => {
    expect(lirePostsPlanifies([post({ media: [] })])[0]).toMatchObject({ format: "text", media: null });
    const imgs = Array.from({ length: 7 }, (_, i) => `https://m/${i}.jpg`);
    expect(lirePostsPlanifies([post({ media: imgs, linkedinData: { publishImagesAsPDF: true } })])[0]).toMatchObject({ format: "carousel", media: imgs[0] });
    expect(lirePostsPlanifies([post({ media: ["https://m/v.mp4"] })])[0].format).toBe("feed_video");
  });
  it("typeLinkedin : lu dans linkedinData, null à défaut, null hors LinkedIn", () => {
    expect(lirePostsPlanifies([post()])[0].typeLinkedin).toBeNull();
    const org = lirePostsPlanifies([post({ linkedinData: { authorUrn: "urn:li:organization:123" } })]);
    expect(org[0].typeLinkedin).toBe("organisation");
    expect(org[1].typeLinkedin).toBeNull();
    expect(lirePostsPlanifies([post({ linkedinData: { authorUrn: "urn:li:person:abc" } })])[0].typeLinkedin).toBe("personne");
  });
  it("postsMetricool n'expose plus un Reel d'essai de news ; postsPlanifiesMetricool le garde marqué", async () => {
    const corps = { data: [post({ providers: [{ network: "instagram", status: "PENDING" }], instagramData: { type: "TRIAL_REEL" }, text: "x #ReadingRoom" }), post({ id: "p2" })] };
    const f = (async () => rep(200, corps)) as any;
    const r: any = await postsMetricool(cx, D, F, f);
    expect(r.posts.map((x: any) => x.reseau)).toEqual(["linkedin", "instagram"]);
    const p: any = await postsPlanifiesMetricool(cx, D, F, f);
    expect(p.posts.filter((x: any) => x.essaiNews)).toHaveLength(1);
    expect(await postsPlanifiesMetricool(cx, D, F, (async () => rep(403, {})) as any)).toEqual({ ok: false, raison: "refuse" });
  });
  it("postsPlanifiesMetricool : corps sans liste = refus (jamais une liste vide qui viderait la semaine) ; data vide = ok", async () => {
    expect(await postsPlanifiesMetricool(cx, D, F, (async () => rep(200, {})) as any)).toEqual({ ok: false, raison: "indisponible" });
    expect(await postsPlanifiesMetricool(cx, D, F, (async () => rep(200, { data: null })) as any)).toEqual({ ok: false, raison: "indisponible" });
    expect(await postsPlanifiesMetricool(cx, D, F, (async () => rep(200, { data: [] })) as any)).toEqual({ ok: true, posts: [] });
  });
  it("postsPlanifiesMetricool : des posts reçus mais aucun lisible (pas d'id) = refus, jamais « Metricool est vide »", async () => {
    const sansId = { data: [{ ...post(), id: undefined }, { ...post(), id: null }] };
    expect(await postsPlanifiesMetricool(cx, D, F, (async () => rep(200, sansId)) as any)).toEqual({ ok: false, raison: "indisponible" });
    // Un seul lisible suffit : la lecture vaut.
    const mixte = { data: [{ ...post(), id: undefined }, post({ id: "p9" })] };
    const r: any = await postsPlanifiesMetricool(cx, D, F, (async () => rep(200, mixte)) as any);
    expect(r.ok).toBe(true);
    expect(r.posts.map((x: any) => x.id)).toEqual(["p9", "p9"]);
  });
  it("Reel d'essai #ReadingRoom publié aussi ailleurs : essaiNews sur TOUTES les entrées réseau du post", () => {
    const r = lirePostsPlanifies([post({
      providers: [{ network: "instagram", status: "PENDING" }, { network: "facebook", status: "PENDING" }],
      instagramData: { type: "TRIAL_REEL" }, text: "News #ReadingRoom",
    })]);
    expect(r.map((x) => [x.reseau, x.essaiNews])).toEqual([["instagram", true], ["facebook", true]]);
  });
});

describe("storiesMetricool (Swagger public, 22 déc. 2026)", () => {
  const story = { postId: "405", type: "VIDEO", content: "hier, au frigo", thumbnailUrl: "https://metricool-download.s3.eu-west-1.amazonaws.com/a.jpeg",
    permalink: "https://www.instagram.com/stories/x/405", replies: 2, publishedAt: { dateTime: "2026-12-21T18:12:41", timezone: "Europe/Paris" } };
  it("lit les stories publiées : texte, image, instant, de la plus ancienne à la plus récente", async () => {
    const f = vi.fn(async () => rep(200, { data: [story, { ...story, postId: "404", replies: null, publishedAt: { dateTime: "2026-12-21T13:24:07", timezone: "Europe/Paris" } }] }));
    const r: any = await storiesMetricool(cx, D, F, f as any);
    const [url, init] = (f.mock.calls[0] as any);
    expect(String(url)).toMatch(new RegExp(`^${URL_API_METRICOOL}/v2/analytics/stories/instagram\\?`));
    expect(String(url)).toContain("blogId=22");
    expect(init.headers["X-Mc-Auth"]).toBe("tok");
    expect(r.stories.map((s: any) => s.id)).toEqual(["404", "405"]);
    expect(r.stories[1]).toEqual({ id: "405", publieeLe: "2026-12-21T17:12:00.000Z", texte: "hier, au frigo", image: story.thumbnailUrl, video: true, reponses: 2 });
    expect(r.stories[0].reponses).toBeNull();
  });
  it("refus, panne et réponse illisible ne passent jamais pour « aucune story »", async () => {
    expect(await storiesMetricool(cx, D, F, (async () => rep(403, {})) as any)).toEqual({ ok: false, raison: "refuse" });
    expect(await storiesMetricool(cx, D, F, (async () => rep(404, {})) as any)).toEqual({ ok: false, raison: "indisponible" });
    expect(await storiesMetricool(cx, D, F, (async () => rep(200, { rien: 1 })) as any)).toEqual({ ok: false, raison: "indisponible" });
    // Des stories reçues mais aucune datée : format changé, pas une journée sans story.
    expect(await storiesMetricool(cx, D, F, (async () => rep(200, { data: [{ postId: "1", content: "x" }] })) as any)).toEqual({ ok: false, raison: "indisponible" });
    expect(await storiesMetricool(cx, D, F, (async () => rep(200, { data: [] })) as any)).toEqual({ ok: true, stories: [] });
  });
});
