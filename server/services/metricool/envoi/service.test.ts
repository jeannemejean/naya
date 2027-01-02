import { describe, expect, it } from "vitest";
import { fauxMetricool, type OptionsFaux } from "./faux-metricool";
import { reseauxDesMarques } from "./api";
import { routageMetricool, problemesAvantEnvoi, publieAvantChangement, envoyerPost, retirerPost, retirerPostPublie, retirerSaufEnLigne, mettreAJourPost, renvoyerPost, compteDuPost, annonceMetricool, type DepsEnvoi } from "./service";
import { devaliderPost, validerPost } from "../../atelier/validation";

const MAINTENANT = new Date("2026-12-21T10:00:00.000Z");
const DEMAIN_14H = "2026-12-22T13:00:00.000Z";
const VIDEO = { url: "https://media.naya.test/reel.mp4", genre: "video" as const };
const IMAGE = { url: "https://media.naya.test/i.jpg", genre: "image" as const };

/** Une utilisatrice, ses posts en mémoire, sa connexion et un faux Metricool. */
function monde(o: { faux?: OptionsFaux; actif?: boolean; brouillon?: boolean | ((reseau: string) => boolean); marques?: Array<{ blogId: string; nom: string; projectId: number | null }>; top?: any } = {}) {
  const faux = fauxMetricool({ marques: { "6238443": { nom: "jeanne__md", reseaux: ["instagram", "facebook", "linkedin", "tiktok"] } }, ...o.faux });
  const posts = new Map<number, any>();
  const taches: Array<{ postId: number; message: string }> = [];
  const medias = new Map<number, Array<typeof VIDEO | typeof IMAGE>>();
  /** Posts « à valider » ou « refusés » d'une marque dont la validation client est active. */
  const bloques = new Set<number>();
  const deps: DepsEnvoi = {
    f: faux.f,
    maintenant: () => MAINTENANT,
    actif: () => o.actif !== false,
    brouillon: (_u, reseau) => (typeof o.brouillon === "function" ? o.brouillon(String(reseau).toLowerCase()) : o.brouillon === true),
    connexion: async () => ({ jeton: "jeton-factice", mcUserId: "42", marques: o.marques ?? [{ blogId: "6238443", nom: "jeanne__md", projectId: 15 }] }),
    profils: async (cx) => { const r = await reseauxDesMarques(cx.jeton, cx.mcUserId, faux.f); return r.ok ? r.parMarque : null; },
    comptes: async (cx) => { const r = await reseauxDesMarques(cx.jeton, cx.mcUserId, faux.f); return r.ok ? r.comptes : null; },
    fichiers: async (_u, post) => medias.get(post.id) ?? [],
    lirePost: async (id) => posts.get(id),
    majPost: async (id, _u, patch) => { const p = { ...posts.get(id), ...patch }; posts.set(id, p); return p; },
    async verrouiller(id, _u, patch) {
      const p = posts.get(id);
      if (!p || ["uploading", "posting", "processing", "posted"].includes(p.postStatus) || p.publishedAt) return null;
      const n = { ...p, ...patch };
      posts.set(id, n);
      return n;
    },
    signaler: async (_u, post, message) => { if (!taches.some((t) => t.postId === post.id)) taches.push({ postId: post.id, message }); },
    apaiser: async (_u, post) => { for (let i = taches.length - 1; i >= 0; i--) if (taches[i].postId === post.id) taches.splice(i, 1); },
    top: async () => o.top ?? { jour: "2026-12-21", morceaux: [
      { rang: 1, audioId: "980466651724974", titre: "Nicole Kidman", artiste: "ADÉLA", explicite: true },
      { rang: 3, audioId: "2111814179306968", titre: "silly cat", artiste: "Carpe, sakuracloud", explicite: false },
    ] },
    musiquesRecentes: async () => new Set(["980466651724974"]),
    attendClient: async (_u, post) => bloques.has(post.id),
    tenus: async (_u, sauf, refs, uuids) => Array.from(posts.values())
      .filter((p) => p.id !== sauf && (refs.includes(p.metricoolRef) || uuids.some((x) => p.providerContainerId === `mc:${x}`)))
      .map((p) => ({ ref: p.metricoolRef, uuid: p.providerContainerId?.slice(3) ?? null, externe: (p.origine ?? "").startsWith("metricool") })),
  };
  const ajouter = (p: Record<string, any>, m: Array<typeof VIDEO | typeof IMAGE> = [VIDEO]) => {
    const post = {
      id: p.id ?? 7, userId: "u1", projectId: 15, title: "Le Reel", body: "Le texte", platform: "instagram", postFormat: "reel",
      scheduledFor: DEMAIN_14H, contentStatus: "ready", autoPost: false, postStatus: "pending", publishedAt: null, supprimeLe: null,
      origine: null, metricoolRef: null, providerContainerId: null, envoiMetricool: null, lastError: null, ...p,
    };
    posts.set(post.id, post);
    medias.set(post.id, m);
    return post;
  };
  return { faux, posts, taches, deps, ajouter, bloques };
}

describe("routageMetricool", () => {
  it("interrupteur éteint, projet sans marque : le chemin actuel, sans rien lire", async () => {
    const m = monde({ actif: false });
    expect(await routageMetricool(m.deps, "u1", m.ajouter({}))).toEqual({ par: "actuel" });
    const m2 = monde();
    expect(await routageMetricool(m2.deps, "u1", m2.ajouter({ projectId: 99 }))).toEqual({ par: "actuel" });
    expect(m.faux.appels.length + m2.faux.appels.length).toBe(0);
  });

  it("la marque du projet qui a le réseau du post", async () => {
    const m = monde();
    expect(await routageMetricool(m.deps, "u1", m.ajouter({}))).toMatchObject({ par: "metricool", marque: { blogId: "6238443" } });
  });

  it("refuse un réseau que la marque n'a pas, ou que Metricool ne publie pas, avec un message clair", async () => {
    const m = monde();
    expect(await routageMetricool(m.deps, "u1", m.ajouter({ platform: "youtube" })))
      .toEqual({ par: "refus", message: "YouTube n'est pas connecté à la marque Metricool jeanne__md : connecte-le dans Metricool, ou coche « À finir sur le téléphone »." });
    expect(await routageMetricool(m.deps, "u1", m.ajouter({ id: 8, platform: "pinterest" })))
      .toEqual({ par: "refus", message: "Pinterest n'est pas connecté à la marque Metricool jeanne__md : connecte-le dans Metricool, ou coche « À finir sur le téléphone »." });
    expect(await routageMetricool(m.deps, "u1", m.ajouter({ id: 9, platform: "snapchat" })))
      .toEqual({ par: "refus", message: "snapchat ne part pas par Metricool : coche « À finir sur le téléphone » pour le publier toi-même." });
  });

  it("deux marques sur le projet : celle qui a le réseau ; les deux l'ont : refus", async () => {
    const m = monde({
      faux: { marques: { "1": { nom: "A", reseaux: ["instagram"] }, "2": { nom: "B", reseaux: ["linkedin", "instagram"] } } },
      marques: [{ blogId: "1", nom: "A", projectId: 15 }, { blogId: "2", nom: "B", projectId: 15 }],
    });
    expect(await routageMetricool(m.deps, "u1", m.ajouter({ platform: "linkedin" }))).toMatchObject({ par: "metricool", marque: { blogId: "2" } });
    expect(await routageMetricool(m.deps, "u1", m.ajouter({ id: 8 }))).toEqual({
      par: "refus", message: "Plusieurs marques Metricool du projet ont Instagram (A, B) : ne relie qu'une marque par réseau à ce projet.",
    });
  });
});

async function envoyerSur(m: ReturnType<typeof monde>, post: any, valider?: Record<string, unknown>) {
  const r = await routageMetricool(m.deps, "u1", post);
  if (r.par !== "metricool") throw new Error(`routage ${r.par}`);
  return envoyerPost(m.deps, "u1", post, r, valider);
}

describe("envoyerPost", () => {
  it("programmé : la musique proposée part avec le Reel, la référence et l'uuid sont gardés", async () => {
    const m = monde();
    const r = await envoyerSur(m, m.ajouter({}));
    expect(r).toEqual({ envoi: "programme" });
    const post = m.posts.get(7);
    expect(post).toMatchObject({
      postStatus: "pending", autoPost: false, lastError: null, metricoolRef: "901:instagram", providerContainerId: "mc:uuid-901",
      envoiMetricool: {
        blogId: "6238443", brouillon: false, envoyeLe: MAINTENANT.toISOString(),
        // Le n° 1 du top a déjà servi au projet : le n° 3 est proposé.
        musique: { audioId: "2111814179306968", titre: "silly cat", artiste: "Carpe, sakuracloud", rang: 3, jour: "2026-12-21" },
      },
    });
    expect(post.envoiMetricool.empreinte).toMatch(/^[0-9a-f]{16}$/);
    const cree = m.faux.appels.find((a) => a.methode === "POST")!.corps;
    expect(cree).toMatchObject({ autoPublish: true, draft: false, instagramData: { type: "REEL", audioConfiguration: { audioId: "2111814179306968" } } });
    expect(m.taches).toEqual([]);
  });

  it("la validation s'écrit avec le verrou : jamais un post validé sans envoi", async () => {
    const m = monde({ faux: { jetonRefuse: true } });
    const post = m.ajouter({ contentStatus: "draft" });
    const ecrits: any[] = [];
    const verrouiller = m.deps.verrouiller;
    m.deps.verrouiller = async (id, u, patch) => { ecrits.push(patch); return verrouiller(id, u, patch); };
    await envoyerPost(m.deps, "u1", post, { par: "metricool", cx: { jeton: "j", mcUserId: "42", marques: [] }, marque: { blogId: "6238443", nom: "jeanne__md" } }, { contentStatus: "ready" });
    expect(ecrits[0]).toMatchObject({ contentStatus: "ready", postStatus: "uploading", autoPost: false });
    expect(m.posts.get(7)).toMatchObject({ contentStatus: "ready", postStatus: "failed", lastError: "Metricool refuse la connexion : reconnecte Metricool dans les réglages." });
  });

  it("« Sans musique » choisi : rien n'est ajouté ; mode brouillon : draft", async () => {
    const m = monde({ brouillon: true });
    expect(await envoyerSur(m, m.ajouter({ envoiMetricool: { musique: null } }))).toEqual({ envoi: "brouillon" });
    const cree = m.faux.appels.find((a) => a.methode === "POST")!.corps;
    expect(cree.draft).toBe(true);
    expect(cree.instagramData).not.toHaveProperty("audioConfiguration");
    expect(m.posts.get(7).envoiMetricool).toMatchObject({ musique: null, brouillon: true });
  });

  it("le top illisible : le Reel part sans musique ajoutée", async () => {
    const m = monde({ top: { jour: null, morceaux: [] } });
    expect(await envoyerSur(m, m.ajouter({}))).toEqual({ envoi: "programme" });
    expect(m.faux.appels.find((a) => a.methode === "POST")!.corps.instagramData).not.toHaveProperty("audioConfiguration");
  });

  it("refusé par Metricool : échec dit en clair, une tâche, aucune référence", async () => {
    const m = monde({ faux: { refuse: "Instagram video must be between 3 and 90 seconds" } });
    expect(await envoyerSur(m, m.ajouter({}))).toEqual({ envoi: "echec", message: "Metricool a refusé le post : Instagram video must be between 3 and 90 seconds" });
    expect(m.posts.get(7)).toMatchObject({ postStatus: "failed", metricoolRef: null, lastError: "Metricool a refusé le post : Instagram video must be between 3 and 90 seconds" });
    expect(m.taches).toEqual([{ postId: 7, message: "Metricool a refusé le post : Instagram video must be between 3 and 90 seconds" }]);
  });

  it("arrivé à moitié : la référence est gardée pour corriger ou retirer, l'échec dit ce qui manque", async () => {
    const m = monde({ faux: { perdMusique: true } });
    expect(await envoyerSur(m, m.ajouter({}))).toEqual({ envoi: "incomplet", message: "Metricool n'a pas gardé la musique." });
    expect(m.posts.get(7)).toMatchObject({ postStatus: "failed", metricoolRef: "901:instagram", lastError: "Metricool n'a pas gardé la musique." });
    expect(m.taches).toHaveLength(1);
  });

  it("un post déjà en cours d'envoi n'est jamais envoyé deux fois", async () => {
    const m = monde();
    const post = m.ajouter({ postStatus: "uploading" });
    const r = await routageMetricool(m.deps, "u1", post);
    expect(await envoyerPost(m.deps, "u1", post, r as any)).toEqual({ envoi: "echec", message: "Un envoi de ce post est déjà en cours." });
    expect(m.faux.appels.some((a) => a.methode === "POST")).toBe(false);
  });
});

describe("retirerPost", () => {
  it("retiré de Metricool, vérifié, puis la référence est vidée", async () => {
    const m = monde();
    await envoyerSur(m, m.ajouter({}));
    await m.deps.majPost(7, "u1", { contentStatus: "draft" });
    expect(await retirerPost(m.deps, "u1", m.posts.get(7))).toEqual({ ok: true });
    expect(m.faux.posts.size).toBe(0);
    expect(m.posts.get(7)).toMatchObject({ metricoolRef: null, providerContainerId: null, postStatus: "pending", envoiMetricool: { empreinte: null, envoyeLe: null } });
  });

  it("retrait refusé : la référence reste et une tâche dit de le retirer à la main", async () => {
    const m = monde();
    await envoyerSur(m, m.ajouter({}));
    m.faux.options.refuseSuppression = true;
    expect(await retirerPost(m.deps, "u1", m.posts.get(7))).toEqual({ ok: false, message: "Retire ce post de Metricool à la main : il partirait quand même." });
    expect(m.posts.get(7).metricoolRef).toBe("901:instagram");
    expect(m.taches).toEqual([{ postId: 7, message: "Retire ce post de Metricool à la main : il partirait quand même." }]);
  });

  it("jamais sur un post écrit hors de Naya, ni sur un post publié", async () => {
    const m = monde();
    expect(await retirerPost(m.deps, "u1", m.ajouter({ metricoolRef: "5:instagram", origine: "metricool" }))).toEqual({ ok: true });
    expect(await retirerPost(m.deps, "u1", m.ajouter({ id: 8, metricoolRef: "6:instagram", postStatus: "posted" }))).toEqual({ ok: true });
    expect(m.faux.appels).toEqual([]);
  });
});

describe("retirerPostPublie : une story envoyée, puis cochée « Faite et publiée » à la main", () => {
  const storyEnvoyee = async (m: ReturnType<typeof monde>) => {
    await envoyerSur(m, m.ajouter({ postFormat: "story" }));
    return m.posts.get(7);
  };
  const dansMetricool = (m: ReturnType<typeof monde>) => [...m.faux.posts.values()][0];
  const suppressions = (m: ReturnType<typeof monde>) => m.faux.appels.filter((a) => a.methode === "DELETE").length;

  it("programmée dans Metricool : retirée, vérifiée, sa référence vidée (elle ne partira pas une seconde fois)", async () => {
    const m = monde();
    const p = await storyEnvoyee(m);
    expect(m.faux.posts.size).toBe(1);
    expect(await retirerPostPublie(m.deps, "u1", p)).toEqual({ etat: "retire" });
    expect(m.faux.posts.size).toBe(0);
    expect(m.posts.get(7)).toMatchObject({ metricoolRef: null, providerContainerId: null });
  });

  it("Metricool l'a déjà publiée : rien n'est retiré, elle est publiée par le réseau, à l'heure de Metricool", async () => {
    const m = monde();
    const p = await storyEnvoyee(m);
    dansMetricool(m).providers[0].status = "PUBLISHED";
    expect(await retirerPostPublie(m.deps, "u1", p)).toEqual({ etat: "publiee_par_metricool", le: new Date(DEMAIN_14H) });
    expect(suppressions(m)).toBe(0);
    expect(m.faux.posts.size).toBe(1);
  });

  it("Metricool est en train de la publier : rien n'est retiré non plus", async () => {
    const m = monde();
    const p = await storyEnvoyee(m);
    dansMetricool(m).providers[0].status = "PUBLISHING";
    expect((await retirerPostPublie(m.deps, "u1", p)).etat).toBe("publiee_par_metricool");
    expect(suppressions(m)).toBe(0);
  });

  it("Metricool refuse le retrait : la story garde sa référence, la raison est dite en clair", async () => {
    const m = monde();
    const p = await storyEnvoyee(m);
    m.faux.options.refuseSuppression = true;
    const r = await retirerPostPublie(m.deps, "u1", p);
    expect(r).toEqual({ etat: "echec", message: "Metricool n'a pas voulu la retirer de son planificateur : elle partirait une seconde fois. Retire-la dans Metricool, puis recoche « Faite et publiée »." });
    expect(m.posts.get(7).metricoolRef).toBe("901:instagram");
    expect(m.faux.posts.size).toBe(1);
  });

  it("retrait d'abord refusé (une alerte est créée), puis réussi : l'alerte se ferme", async () => {
    const m = monde();
    const p = await storyEnvoyee(m);
    m.faux.options.refuseSuppression = true;
    expect((await retirerPostPublie(m.deps, "u1", p)).etat).toBe("echec");
    expect(m.taches).toHaveLength(1);
    m.faux.options.refuseSuppression = false;
    expect(await retirerPostPublie(m.deps, "u1", m.posts.get(7))).toEqual({ etat: "retire" });
    expect(m.taches).toEqual([]);
  });

  it("retrait d'abord refusé, puis Metricool l'a publiée : l'alerte se ferme aussi", async () => {
    const m = monde();
    const p = await storyEnvoyee(m);
    m.faux.options.refuseSuppression = true;
    await retirerPostPublie(m.deps, "u1", p);
    dansMetricool(m).providers[0].status = "PUBLISHED";
    expect((await retirerPostPublie(m.deps, "u1", m.posts.get(7))).etat).toBe("publiee_par_metricool");
    expect(m.taches).toEqual([]);
  });

  it("Metricool ne répond pas : rien n'est retiré, la raison est dite", async () => {
    const m = monde();
    const p = await storyEnvoyee(m);
    m.faux.options.jetonRefuse = true;
    expect(await retirerPostPublie(m.deps, "u1", p)).toEqual({ etat: "echec", message: "Naya n'a pas pu lire Metricool pour vérifier cette story : réessaie dans un instant." });
    expect(suppressions(m)).toBe(0);
    expect(m.posts.get(7).metricoolRef).toBe("901:instagram");
  });

  it("Metricool n'est plus relié : rien n'est retiré, la raison est dite", async () => {
    const m = monde();
    const p = await storyEnvoyee(m);
    m.deps.connexion = async () => null;
    expect(await retirerPostPublie(m.deps, "u1", p)).toEqual({ etat: "echec", message: "Metricool n'est plus relié à Naya : retire cette story dans Metricool, puis recoche « Faite et publiée »." });
  });

  it("un Reel envoyé : retiré aussi, et un refus parle d'un post", async () => {
    const m = monde();
    await envoyerSur(m, m.ajouter({}));
    m.faux.options.refuseSuppression = true;
    expect(await retirerPostPublie(m.deps, "u1", m.posts.get(7))).toEqual({ etat: "echec", message: "Metricool n'a pas voulu le retirer de son planificateur : il partirait une seconde fois. Retire-le dans Metricool, puis recoche « Déjà publié »." });
    m.faux.options.refuseSuppression = false;
    expect(await retirerPostPublie(m.deps, "u1", m.posts.get(7))).toEqual({ etat: "retire" });
    expect(m.faux.posts.size).toBe(0);
  });

  it("jamais envoyée à Metricool : rien à retirer, aucun appel", async () => {
    const m = monde();
    expect(await retirerPostPublie(m.deps, "u1", m.ajouter({ postFormat: "story" }))).toEqual({ etat: "retire" });
    expect(m.faux.appels).toEqual([]);
  });
});

describe("mettreAJourPost", () => {
  it("modifié dans Naya : PUT, nouvel id gardé (même uuid) ; inchangé : aucun appel", async () => {
    const m = monde();
    await envoyerSur(m, m.ajouter({}));
    const avant = m.faux.appels.length;
    expect(await mettreAJourPost(m.deps, "u1", m.posts.get(7))).toEqual({ rien: true });
    expect(m.faux.appels.length).toBe(avant);
    await m.deps.majPost(7, "u1", { body: "Le texte corrigé" });
    expect(await mettreAJourPost(m.deps, "u1", m.posts.get(7))).toEqual({ envoi: "programme" });
    expect(m.posts.get(7)).toMatchObject({ metricoolRef: "902:instagram", providerContainerId: "mc:uuid-901", postStatus: "pending" });
    expect(Array.from(m.faux.posts.values()).map((p) => p.text)).toEqual(["Le texte corrigé"]);
  });

  it("un brouillon reste un brouillon à la modification, même si le mode brouillon est éteint", async () => {
    const m = monde({ brouillon: true });
    await envoyerSur(m, m.ajouter({}));
    m.deps.brouillon = () => false;
    await m.deps.majPost(7, "u1", { body: "Autre" });
    expect(await mettreAJourPost(m.deps, "u1", m.posts.get(7))).toEqual({ envoi: "brouillon" });
    expect(m.faux.appels.filter((a) => a.methode === "PUT")[0].corps.draft).toBe(true);
  });

  it("LinkedIn seul en envoi normal : il est programmé, Instagram reste en brouillon", async () => {
    const m = monde({ brouillon: (r) => r !== "linkedin" });
    expect(await envoyerSur(m, m.ajouter({ id: 8, platform: "LinkedIn", postFormat: "feed_image" }, [IMAGE]))).toEqual({ envoi: "programme" });
    expect(await envoyerSur(m, m.ajouter({ id: 9, platform: "instagram", postFormat: "feed_image" }, [IMAGE]))).toEqual({ envoi: "brouillon" });
    expect(m.faux.appels.filter((a) => a.methode === "POST").map((a) => [a.corps.providers[0].network, a.corps.draft, a.corps.autoPublish]))
      .toEqual([["linkedin", false, true], ["instagram", true, true]]);
    expect(m.posts.get(8).envoiMetricool.brouillon).toBe(false);
  });

  it("programmé sur LinkedIn puis passé sur Instagram, encore en brouillon : il ne se publie pas seul", async () => {
    const m = monde({ brouillon: (r) => r !== "linkedin" });
    await envoyerSur(m, m.ajouter({ platform: "linkedin", postFormat: "feed_image" }, [IMAGE]));
    await m.deps.majPost(7, "u1", { platform: "instagram" });
    await mettreAJourPost(m.deps, "u1", m.posts.get(7));
    expect(m.faux.appels.filter((a) => a.methode === "PUT").at(-1)!.corps).toMatchObject({ draft: true, providers: [{ network: "instagram" }] });
  });

  it("un brouillon Instagram passé sur LinkedIn reste un brouillon : seul un geste le programme", async () => {
    const m = monde({ brouillon: (r) => r !== "linkedin" });
    await envoyerSur(m, m.ajouter({ platform: "instagram", postFormat: "feed_image" }, [IMAGE]));
    await m.deps.majPost(7, "u1", { platform: "linkedin" });
    await mettreAJourPost(m.deps, "u1", m.posts.get(7));
    expect(m.faux.appels.filter((a) => a.methode === "PUT").at(-1)!.corps.draft).toBe(true);
  });

  it("modification refusée : l'échec prévient que l'ancienne version partirait", async () => {
    const m = monde();
    await envoyerSur(m, m.ajouter({}));
    m.faux.options.refuse = "Bad request";
    await m.deps.majPost(7, "u1", { body: "Autre" });
    expect(await mettreAJourPost(m.deps, "u1", m.posts.get(7))).toEqual({
      envoi: "echec", message: "Metricool a refusé le post : Bad request L'ancienne version est toujours programmée dans Metricool.",
    });
    expect(m.posts.get(7)).toMatchObject({ postStatus: "failed", metricoolRef: "901:instagram" });
  });
});

describe("renvoyerPost", () => {
  it("un envoi arrivé à moitié est retiré puis renvoyé entier", async () => {
    const m = monde({ faux: { perdMusique: true } });
    await envoyerSur(m, m.ajouter({}));
    m.faux.options.perdMusique = false;
    expect(await renvoyerPost(m.deps, "u1", m.posts.get(7))).toEqual({ envoi: "programme" });
    expect(m.faux.appels.map((a) => a.methode).filter((x) => x !== "GET")).toEqual(["POST", "DELETE", "POST"]);
    expect(Array.from(m.faux.posts.keys())).toEqual([902]);
    expect(m.posts.get(7)).toMatchObject({ metricoolRef: "902:instagram", postStatus: "pending", lastError: null });
    // Le raté est réparé : sa tâche du jour se ferme seule.
    expect(m.taches).toEqual([]);
  });
});

describe("un post ne sort jamais deux fois : « Renvoyer », « Modifier », un changement dans le calendrier", () => {
  const LE_JOUR = "2026-12-22";
  const a = (heure: string, jour = LE_JOUR) => new Date(`${jour}T${heure}:00+01:00`);
  /** Un post LinkedIn en texte, prévu à 17 h, sur une horloge qu'on avance. */
  function linkedin(o: Parameters<typeof monde>[0] = {}) {
    const m = monde(o);
    const horloge = { maintenant: a("10:00") };
    m.deps.maintenant = () => horloge.maintenant;
    m.ajouter({ platform: "linkedin", postFormat: "text", body: "Première version", scheduledFor: a("17:00").toISOString() }, []);
    const ecritures = () => m.faux.appels.map((x) => x.methode).filter((x) => x !== "GET");
    const chezMc = () => Array.from(m.faux.posts.values());
    const statut = (s: string) => chezMc().forEach((p) => { p.providers[0].status = s; });
    /** La correction de 16 h 50, refusée : le post est en échec, l'ancienne version reste programmée à 17 h. */
    const correctionRefusee = async (patch: Record<string, unknown> = { body: "Version corrigée" }) => {
      await envoyerSur(m, m.posts.get(7));
      horloge.maintenant = a("16:50");
      await m.deps.majPost(7, "u1", patch);
      m.faux.options.refuse = "panne";
      await mettreAJourPost(m.deps, "u1", m.posts.get(7));
      m.faux.options.refuse = null;
      expect(m.posts.get(7).postStatus).toBe("failed");
    };
    /** Metricool crée le post, mais sa réponse n'arrive jamais. */
    const reponsePerdue = async (post = m.posts.get(7)) => {
      const f = m.deps.f;
      m.deps.f = (async (url: any, init: any) => {
        const r = await f(url, init);
        if (init?.method === "POST") throw new Error("connexion coupée");
        return r;
      }) as typeof fetch;
      expect(await envoyerSur(m, post)).toMatchObject({ envoi: "echec" });
      m.deps.f = f;
      expect(m.posts.get(post.id)).toMatchObject({ postStatus: "failed", metricoolRef: null });
    };
    const illisible = () => {
      const f = m.deps.f;
      m.deps.f = (async (url: any, init: any) => (!init?.method || init.method === "GET") && String(url).includes("/scheduler/posts")
        ? new Response("x", { status: 503 }) : f(url, init)) as typeof fetch;
    };
    return { ...m, horloge, ecritures, chezMc, statut, correctionRefusee, reponsePerdue, illisible };
  }
  const renvoyer = (m: ReturnType<typeof linkedin>, id = 7) => renvoyerPost(m.deps, "u1", m.posts.get(id));

  it.each(["PUBLISHED", "PUBLISHING"])("l'ancienne version est partie (%s) : rien n'est renvoyé, le post est noté publié", async (statut) => {
    const m = linkedin();
    await m.correctionRefusee();
    m.statut(statut);
    m.horloge.maintenant = a("18:05");
    await m.deps.majPost(7, "u1", { scheduledFor: a("19:00").toISOString() });
    expect(await renvoyer(m)).toEqual({ envoi: "deja_publie", le: a("17:00").toISOString(), ancienneVersion: true });
    expect(m.ecritures()).toEqual(["POST", "PUT"]);
    expect(m.posts.get(7)).toMatchObject({
      postStatus: "posted", status: "published", contentStatus: "published", publishedAt: a("17:00"), lastError: null, autoPost: false, metricoolRef: "901:linkedin",
    });
    expect(m.taches).toEqual([]);
  });

  it("le même texte est en ligne : il n'est pas question d'une ancienne version", async () => {
    const m = linkedin();
    await m.correctionRefusee({ scheduledFor: a("19:00").toISOString() });
    m.statut("PUBLISHED");
    m.horloge.maintenant = a("18:05");
    expect(await renvoyer(m)).toMatchObject({ envoi: "deja_publie", ancienneVersion: false });
  });

  it("reporté de dix jours entre-temps : l'ancienne version est cherchée à son heure à elle", async () => {
    const m = linkedin();
    await m.correctionRefusee({ scheduledFor: a("09:00", "2027-01-01").toISOString() });
    m.statut("PUBLISHED");
    m.horloge.maintenant = a("18:05");
    expect(await renvoyer(m)).toMatchObject({ envoi: "deja_publie", le: a("17:00").toISOString() });
    expect(m.ecritures()).toEqual(["POST", "PUT"]);
  });

  it("modifié dans Metricool (son id a changé), puis publié : reconnu, et sa référence suit", async () => {
    const m = linkedin();
    await m.correctionRefusee();
    const [p] = m.chezMc();
    m.faux.posts.clear();
    m.faux.posts.set(950, { ...p, id: 950 });
    m.statut("PUBLISHED");
    m.horloge.maintenant = a("18:05");
    await m.deps.majPost(7, "u1", { scheduledFor: a("19:00").toISOString() });
    expect(await renvoyer(m)).toMatchObject({ envoi: "deja_publie" });
    expect(m.posts.get(7).metricoolRef).toBe("950:linkedin");
  });

  it("l'ancienne version attend encore : elle est retirée, la nouvelle est seule dans Metricool", async () => {
    const m = linkedin();
    await m.correctionRefusee({ body: "Version corrigée", scheduledFor: a("09:00", "2027-01-01").toISOString() });
    expect(await renvoyer(m)).toEqual({ envoi: "programme" });
    expect(m.ecritures()).toEqual(["POST", "PUT", "DELETE", "POST"]);
    expect(m.chezMc().map((p) => p.text)).toEqual(["Version corrigée"]);
  });

  it("Metricool n'a pas pu le publier : il est renvoyé, comme avant", async () => {
    const m = linkedin();
    await envoyerSur(m, m.posts.get(7));
    m.statut("ERROR");
    m.horloge.maintenant = a("18:05");
    await m.deps.majPost(7, "u1", { postStatus: "failed", scheduledFor: a("19:00").toISOString() });
    expect(await renvoyer(m)).toEqual({ envoi: "programme" });
    expect(m.ecritures()).toEqual(["POST", "DELETE", "POST"]);
  });

  it("Metricool illisible : rien n'est renvoyé ni retiré, le post reste en échec, et c'est dit", async () => {
    const m = linkedin();
    await m.correctionRefusee();
    const avant = m.posts.get(7);
    m.illisible();
    expect(await renvoyer(m)).toEqual({ envoi: "echec", raison: "illisible", message: expect.stringContaining("rien n'a été renvoyé") });
    expect(m.ecritures()).toEqual(["POST", "PUT"]);
    expect(m.posts.get(7)).toEqual(avant);
  });

  it("Metricool n'est plus relié : rien n'est renvoyé, et c'est dit", async () => {
    const m = linkedin();
    await m.correctionRefusee();
    m.deps.connexion = async () => null;
    expect(await renvoyer(m)).toEqual({ envoi: "echec", raison: "nonRelie", message: expect.stringContaining("rien n'a été renvoyé") });
    expect(m.ecritures()).toEqual(["POST", "PUT"]);
  });

  it("le retrait est refusé : rien n'est renvoyé, et c'est dit", async () => {
    const m = linkedin();
    await m.correctionRefusee();
    m.faux.options.refuseSuppression = true;
    expect(await renvoyer(m)).toEqual({ envoi: "echec", raison: "refuse", message: expect.stringContaining("rien n'a été renvoyé") });
    expect(m.chezMc()).toHaveLength(1);
    expect(m.posts.get(7)).toMatchObject({ postStatus: "failed", metricoolRef: "901:linkedin" });
  });

  it("deux clics en même temps (deux fenêtres) : un seul envoi", async () => {
    const m = linkedin();
    await m.correctionRefusee({ body: "Version corrigée", scheduledFor: a("19:00").toISOString() });
    const r = await Promise.all([renvoyer(m), renvoyer(m)]);
    expect(r.map((x) => x.envoi).sort()).toEqual(["echec", "programme"]);
    expect(r.find((x) => x.envoi === "echec")).toMatchObject({ raison: "enCours" });
    expect(m.chezMc()).toHaveLength(1);
    expect(m.ecritures().filter((x) => x === "POST")).toHaveLength(2);
  });

  describe("« Déjà publié » : elle l'a publié elle-même, alors que la réponse à la création s'est perdue", () => {
    it("encore programmé, même corrigé et déplacé depuis : retiré de Metricool, et l'alerte de l'échec se ferme", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      expect(m.taches).toHaveLength(1);
      await m.deps.majPost(7, "u1", { body: "Corrigé entre-temps", scheduledFor: a("19:00").toISOString() });
      expect(await retirerPostPublie(m.deps, "u1", m.posts.get(7))).toEqual({ etat: "retire" });
      expect(m.chezMc()).toEqual([]);
      expect(m.taches).toEqual([]);
    });

    it("sorti par Metricool : rien n'est retiré, il est noté publié avec sa vraie heure et sa référence", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      m.statut("PUBLISHED");
      m.horloge.maintenant = a("18:05");
      await m.deps.majPost(7, "u1", { scheduledFor: a("19:00").toISOString() });
      expect(await retirerPostPublie(m.deps, "u1", m.posts.get(7))).toEqual({ etat: "publiee_par_metricool", le: a("17:00") });
      expect(m.ecritures()).toEqual(["POST"]);
      // Sans sa référence, le suivi l'importerait comme un post écrit hors de Naya : deux cartes pour un post.
      expect(m.posts.get(7)).toMatchObject({
        postStatus: "posted", publishedAt: a("17:00"), scheduledFor: a("17:00"), lastError: null,
        metricoolRef: "901:linkedin", providerContainerId: "mc:uuid-901",
      });
    });

    it("jamais arrivé dans Metricool : rien à retirer, la case se coche", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      m.faux.posts.clear();
      expect(await retirerPostPublie(m.deps, "u1", m.posts.get(7))).toEqual({ etat: "retire" });
      expect(m.ecritures()).not.toContain("DELETE");
      expect(m.taches).toEqual([]);
    });

    it("Metricool illisible : rien n'est coché à l'aveugle", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      m.illisible();
      expect(await retirerPostPublie(m.deps, "u1", m.posts.get(7)))
        .toEqual({ etat: "echec", message: "Naya n'a pas pu lire Metricool pour vérifier ce post : réessaie dans un instant." });
      expect(m.ecritures()).toEqual(["POST"]);
    });

    it("Metricool n'est plus relié : la case ne reste pas bloquée, une tâche lui dit d'aller regarder", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      m.taches.length = 0;
      m.deps.connexion = async () => null;
      expect(await retirerPostPublie(m.deps, "u1", m.posts.get(7))).toEqual({ etat: "retire" });
      expect(m.taches).toEqual([{ postId: 7, message: "Ce post est peut-être dans Metricool, et Naya n'arrive pas à le vérifier : regarde, et retire-le s'il y est." }]);
    });
  });

  describe("la réponse à la création s'est perdue", () => {
    it("encore programmé : le premier est retiré avant d'en créer un autre, même corrigé et déplacé", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      await m.deps.majPost(7, "u1", { body: "Corrigé entre-temps", scheduledFor: a("09:00", "2027-01-01").toISOString() });
      expect(await renvoyer(m)).toEqual({ envoi: "programme" });
      expect(m.ecritures()).toEqual(["POST", "DELETE", "POST"]);
      expect(m.chezMc().map((p) => p.text)).toEqual(["Corrigé entre-temps"]);
      expect(m.posts.get(7)).toMatchObject({ metricoolRef: "902:linkedin", postStatus: "pending" });
    });

    it("déjà publié : rien n'est renvoyé, et Naya retrouve sa référence", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      m.statut("PUBLISHED");
      m.horloge.maintenant = a("18:05");
      await m.deps.majPost(7, "u1", { scheduledFor: a("19:00").toISOString() });
      expect(await renvoyer(m)).toEqual({ envoi: "deja_publie", le: a("17:00").toISOString(), ancienneVersion: false });
      expect(m.ecritures()).toEqual(["POST"]);
      expect(m.posts.get(7)).toMatchObject({ postStatus: "posted", metricoolRef: "901:linkedin", providerContainerId: "mc:uuid-901" });
    });

    it("publié, et déjà importé par le suivi : noté publié, sans prendre la référence d'une autre ligne", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      m.ajouter({ id: 8, origine: "metricool", metricoolRef: "901:linkedin" });
      m.statut("PUBLISHED");
      m.horloge.maintenant = a("18:05");
      expect(await renvoyer(m)).toMatchObject({ envoi: "deja_publie" });
      expect(m.posts.get(7)).toMatchObject({ postStatus: "posted", metricoolRef: null });
    });

    it("jamais arrivé : il est envoyé, une seule fois", async () => {
      const m = linkedin();
      m.faux.options.refuse = "panne";
      await envoyerSur(m, m.posts.get(7));
      m.faux.options.refuse = null;
      expect(await renvoyer(m)).toEqual({ envoi: "programme" });
      expect(m.chezMc()).toHaveLength(1);
    });

    it("Metricool illisible : pas de second envoi à l'aveugle", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      m.illisible();
      expect(await renvoyer(m)).toMatchObject({ envoi: "echec", raison: "illisible" });
      expect(m.ecritures()).toEqual(["POST"]);
    });

    it("un échec d'avant cette trace : retrouvé par le texte et l'heure du post", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      const { parti: _parti, ...ancienne } = m.posts.get(7).envoiMetricool;
      await m.deps.majPost(7, "u1", { envoiMetricool: ancienne });
      expect(await renvoyer(m)).toEqual({ envoi: "programme" });
      expect(m.chezMc()).toHaveLength(1);
    });

    it("deux stories sans texte à la même heure : celle d'un autre post n'est jamais retirée", async () => {
      const m = linkedin();
      const story = { platform: "instagram", postFormat: "story", body: "", scheduledFor: a("17:00").toISOString() };
      await envoyerSur(m, m.ajouter({ id: 8, ...story }, [IMAGE]));
      const perdue = m.ajouter({ id: 9, ...story }, [IMAGE]);
      m.faux.options.refuse = "panne";
      await envoyerSur(m, perdue);
      m.faux.options.refuse = null;
      expect(await renvoyer(m, 9)).toEqual({ envoi: "programme" });
      expect(m.ecritures()).not.toContain("DELETE");
      expect(m.chezMc()).toHaveLength(2);
    });

    it("le même texte à une autre heure est un autre post : il n'est pas touché", async () => {
      const m = linkedin();
      m.faux.posts.set(5, { id: 5, uuid: "x", text: "Première version", media: [], publicationDate: { dateTime: "2026-12-22T09:00:00", timezone: "Europe/Paris" }, providers: [{ network: "linkedin", status: "PUBLISHED" }] });
      m.faux.options.refuse = "panne";
      await envoyerSur(m, m.posts.get(7));
      m.faux.options.refuse = null;
      expect(await renvoyer(m)).toEqual({ envoi: "programme" });
      expect(m.faux.posts.has(5)).toBe(true);
    });
  });

  describe("« Modifier », puis valider de nouveau", () => {
    const retirer = retirerSaufEnLigne;
    /** La vraie validation de l'atelier, branchée sur le vrai service d'envoi et le faux Metricool. */
    const atelier = (m: ReturnType<typeof linkedin>) => ({
      lirePost: m.deps.lirePost, majPost: m.deps.majPost, maintenant: () => m.horloge.maintenant,
      mediasDuPost: async () => [], compteDuPost: async () => null, tachesDuPost: async () => [], postsEntre: async () => [], tachesAtelier: async () => [],
      archiverTaches: async () => {}, cocherTaches: async () => {}, decocherTaches: async () => {}, majTache: async () => {}, creerTache: async () => {},
      metricool: {
        routage: (u: string, p: any) => routageMetricool(m.deps, u, p), problemes: (u: string, p: any) => problemesAvantEnvoi(m.deps, u, p),
        envoyer: (u: string, p: any, r: any, v: any) => envoyerPost(m.deps, u, p, r, v), retirer: (u: string, p: any) => retirer(m.deps, u, p),
        retirerPostPublie: (u: string, p: any) => retirerPostPublie(m.deps, u, p),
      },
    }) as unknown as Parameters<typeof devaliderPost>[0];
    const modifier = (m: ReturnType<typeof linkedin>) => devaliderPost(atelier(m), "u1", 7);
    const valider = (m: ReturnType<typeof linkedin>, quand: Date, body = "Version corrigée") =>
      validerPost(atelier(m), "u1", 7, { body, scheduledFor: quand.toISOString() });
    const programme = async () => { const m = linkedin(); await envoyerSur(m, m.posts.get(7)); return m; };
    const publie = { postStatus: "posted", status: "published", contentStatus: "published", publishedAt: a("17:00"), autoPost: false, lastError: null };

    it.each(["PUBLISHED", "PUBLISHING"])("Metricool l'a publié (%s), Naya l'apprend ici : il reste publié, rien n'est retiré ni renvoyé", async (statut) => {
      const m = await programme();
      m.statut(statut);
      m.horloge.maintenant = a("18:05");
      expect(await modifier(m)).toEqual({ statut: "publiee_par_metricool" });
      expect(m.posts.get(7)).toMatchObject({ ...publie, metricoolRef: "901:linkedin" });
      expect(await valider(m, a("19:00"))).toEqual({ statut: "deja_publie" });
      expect(m.ecritures()).toEqual(["POST"]);
    });

    it("il attend encore son heure : retiré, redevenu brouillon, puis une seule version repart", async () => {
      const m = await programme();
      expect(await modifier(m)).toEqual({ statut: "brouillon" });
      expect(m.posts.get(7)).toMatchObject({ contentStatus: "draft", postStatus: "pending", metricoolRef: null });
      expect(m.chezMc()).toEqual([]);
      expect(await valider(m, a("19:00"))).toEqual({ statut: "metricool", envoi: "programme" });
      expect(m.chezMc().map((p) => p.text)).toEqual(["Version corrigée"]);
    });

    it("il avait été passé « à publier soi-même » : la trace de l'envoi effacée par le retrait ne revient pas", async () => {
      const m = await programme();
      await m.deps.majPost(7, "u1", { envoiMetricool: { ...m.posts.get(7).envoiMetricool, aLaMain: true } });
      expect(await modifier(m)).toEqual({ statut: "brouillon" });
      expect(m.posts.get(7).envoiMetricool).toMatchObject({ aLaMain: false, parti: null, envoyeLe: null, empreinte: null });
    });

    it("Metricool illisible : rien n'est retiré à l'aveugle ; au tour suivant, Naya voit qu'il est sorti", async () => {
      const m = await programme();
      m.statut("PUBLISHED");
      m.horloge.maintenant = a("18:05");
      const f = m.deps.f;
      m.illisible();
      expect(await modifier(m)).toMatchObject({ statut: "brouillon", message: expect.stringContaining("elle réessaie dans deux minutes") });
      expect(m.ecritures()).toEqual(["POST"]);
      expect(m.posts.get(7)).toMatchObject({ contentStatus: "draft", metricoolRef: "901:linkedin" });
      m.deps.f = f;
      // Le rattrapage, toutes les deux minutes.
      await retirer(m.deps, "u1", m.posts.get(7));
      expect(m.posts.get(7)).toMatchObject(publie);
      expect(m.ecritures()).toEqual(["POST"]);
    });

    it("retrait refusé, puis validé de nouveau : l'ancienne version est retirée avant d'en créer une autre", async () => {
      const m = await programme();
      m.faux.options.refuseSuppression = true;
      expect(await modifier(m)).toEqual({ statut: "brouillon", message: "Retire ce post de Metricool à la main : il partirait quand même." });
      m.faux.options.refuseSuppression = false;
      expect(await valider(m, a("19:00"))).toEqual({ statut: "metricool", envoi: "programme" });
      expect(m.chezMc().map((p) => p.text)).toEqual(["Version corrigée"]);
    });

    it("toujours refusé : aucune seconde version, et le post validé le dit, avec « Renvoyer »", async () => {
      const m = await programme();
      m.faux.options.refuseSuppression = true;
      await modifier(m);
      expect(await valider(m, a("19:00"))).toMatchObject({ statut: "metricool", envoi: "echec", message: expect.stringContaining("sortirait deux fois") });
      expect(m.ecritures().filter((x) => x === "POST")).toHaveLength(1);
      expect(m.posts.get(7)).toMatchObject({ contentStatus: "ready", postStatus: "failed", metricoolRef: "901:linkedin", lastError: expect.stringContaining("sortirait deux fois") });
      m.faux.options.refuseSuppression = false;
      expect(await renvoyer(m)).toEqual({ envoi: "programme" });
      expect(m.chezMc().map((p) => p.text)).toEqual(["Version corrigée"]);
    });

    it("sorti pendant qu'elle le modifie (le retrait avait échoué) : valider ne le renvoie pas", async () => {
      const m = await programme();
      m.faux.options.refuseSuppression = true;
      await modifier(m);
      m.faux.options.refuseSuppression = false;
      m.statut("PUBLISHED");
      m.horloge.maintenant = a("18:05");
      expect(await valider(m, a("19:00"))).toEqual({ statut: "publiee_par_metricool" });
      expect(m.ecritures().filter((x) => x === "POST")).toHaveLength(1);
      expect(m.posts.get(7)).toMatchObject(publie);
    });

    it("la réponse à l'envoi s'était perdue : le post retrouvé est retiré, ou noté publié s'il est sorti", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      expect(await modifier(m)).toEqual({ statut: "brouillon" });
      expect(m.chezMc()).toEqual([]);

      const n = linkedin();
      await n.reponsePerdue();
      n.statut("PUBLISHED");
      n.horloge.maintenant = a("18:05");
      expect(await modifier(n)).toEqual({ statut: "publiee_par_metricool" });
      expect(n.posts.get(7)).toMatchObject({ ...publie, metricoolRef: "901:linkedin" });
      expect(n.ecritures()).toEqual(["POST"]);
    });

    it("réponse perdue et Metricool illisible : c'est dit, et valider de nouveau n'en laisse qu'un", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      const f = m.deps.f;
      m.illisible();
      expect(await modifier(m)).toMatchObject({ statut: "brouillon", message: expect.stringContaining("peut-être dans Metricool") });
      m.deps.f = f;
      expect(await valider(m, a("19:00"))).toEqual({ statut: "metricool", envoi: "programme" });
      expect(m.chezMc().map((p) => p.text)).toEqual(["Version corrigée"]);
    });

    it("refusé net par Metricool : il n'y est pas, aucune fausse alerte en le modifiant", async () => {
      const m = linkedin({ faux: { refuse: "texte trop long" } });
      expect(await envoyerSur(m, m.posts.get(7))).toMatchObject({ envoi: "echec" });
      m.illisible();
      expect(await modifier(m)).toEqual({ statut: "brouillon" });
    });

    it("mis à la corbeille après sa sortie : noté publié, rien n'est retiré (restauré, il ne repartira pas)", async () => {
      const m = await programme();
      m.statut("PUBLISHED");
      m.horloge.maintenant = a("18:05");
      await m.deps.majPost(7, "u1", { supprimeLe: a("18:05") });
      await retirer(m.deps, "u1", m.posts.get(7));
      expect(m.posts.get(7)).toMatchObject(publie);
      expect(m.ecritures()).toEqual(["POST"]);
    });

    it("renvoyé au client après sa sortie : noté publié, il n'attend pas un accord qui le ferait repartir", async () => {
      const m = await programme();
      m.statut("PUBLISHED");
      m.horloge.maintenant = a("18:05");
      m.bloques.add(7);
      expect(await mettreAJourPost(m.deps, "u1", m.posts.get(7))).toEqual({ rien: true });
      expect(m.posts.get(7)).toMatchObject(publie);
      expect(m.posts.get(7).envoiMetricool.attendClient).toBe(false);
      expect(m.ecritures()).toEqual(["POST"]);
    });
  });

  describe("changer sa date, son texte ou son visuel (calendrier, rattrapage)", () => {
    const avantChangement = (m: ReturnType<typeof linkedin>, changements: Record<string, unknown>) =>
      publieAvantChangement(m.deps, "u1", m.posts.get(7), changements);
    const suivre = (m: ReturnType<typeof linkedin>) => mettreAJourPost(m.deps, "u1", m.posts.get(7));
    const programme = async () => { const m = linkedin(); await envoyerSur(m, m.posts.get(7)); return m; };
    const sorti = async (statut = "PUBLISHED") => { const m = await programme(); m.statut(statut); m.horloge.maintenant = a("18:05"); return m; };
    const publie = { postStatus: "posted", status: "published", contentStatus: "published", publishedAt: a("17:00"), autoPost: false, lastError: null };
    const demain = a("09:00", "2026-12-23").toISOString();

    it.each(["PUBLISHED", "PUBLISHING"])("déplacé après sa sortie (%s) : le changement est refusé, le post est noté publié à sa vraie heure", async (statut) => {
      const m = await sorti(statut);
      expect(await avantChangement(m, { scheduledFor: new Date(demain) })).toBe(true);
      expect(m.posts.get(7)).toMatchObject({ ...publie, scheduledFor: a("17:00").toISOString() });
      expect(m.ecritures()).toEqual(["POST"]);
    });

    it("texte changé après sa sortie : refusé aussi", async () => {
      const m = await sorti();
      expect(await avantChangement(m, { body: "Version corrigée" })).toBe(true);
      expect(m.posts.get(7)).toMatchObject({ ...publie, body: "Première version" });
    });

    it("rien de ce qui part ne change : Metricool n'est pas lu, le geste passe", async () => {
      const m = await sorti();
      const lectures = m.faux.appels.length;
      expect(await avantChangement(m, { pillar: "x", scheduledFor: a("17:00") })).toBe(false);
      expect(m.faux.appels.length).toBe(lectures);
    });

    it("pas encore sorti, ou Metricool illisible : le geste passe, rien n'est noté", async () => {
      const m = await programme();
      expect(await avantChangement(m, { scheduledFor: new Date(demain) })).toBe(false);
      m.illisible();
      expect(await avantChangement(m, { scheduledFor: new Date(demain) })).toBe(false);
      expect(m.posts.get(7)).toMatchObject({ postStatus: "pending", publishedAt: null });
      expect(m.ecritures()).toEqual(["POST"]);
    });

    it("la réponse à l'envoi s'était perdue, et il est sorti : refusé, noté publié", async () => {
      const m = linkedin();
      await m.reponsePerdue();
      m.statut("PUBLISHED");
      m.horloge.maintenant = a("18:05");
      expect(await avantChangement(m, { scheduledFor: new Date(demain) })).toBe(true);
      expect(m.posts.get(7)).toMatchObject({ ...publie, metricoolRef: "901:linkedin" });
    });

    it("pas encore sorti : une seule version, à sa nouvelle heure", async () => {
      const m = await programme();
      await m.deps.majPost(7, "u1", { scheduledFor: demain });
      expect(await suivre(m)).toEqual({ envoi: "programme" });
      expect(m.chezMc().map((p) => p.publicationDate.dateTime)).toEqual(["2026-12-23T09:00:00"]);
    });

    it.each(["PUBLISHED", "PUBLISHING"])("changé par un autre chemin après sa sortie (%s) : rien n'est envoyé, sa date redevient la vraie", async (statut) => {
      const m = await sorti(statut);
      await m.deps.majPost(7, "u1", { scheduledFor: demain });
      expect(await suivre(m)).toEqual({ envoi: "deja_publie", le: a("17:00").toISOString(), ancienneVersion: false });
      expect(m.ecritures()).toEqual(["POST"]);
      expect(m.posts.get(7)).toMatchObject(publie);
      expect(new Date(m.posts.get(7).scheduledFor).toISOString()).toBe(a("17:00").toISOString());
    });

    it("envoyé avant que Naya garde la trace de son heure, puis reporté de dix jours : trouvé quand même", async () => {
      const m = await sorti();
      const { parti: _parti, ...trace } = m.posts.get(7).envoiMetricool;
      await m.deps.majPost(7, "u1", { envoiMetricool: trace, scheduledFor: a("09:00", "2027-01-01").toISOString() });
      expect(await suivre(m)).toMatchObject({ envoi: "deja_publie" });
      expect(m.ecritures()).toEqual(["POST"]);
    });

    it("reporté, puis son heure passée : il n'est pas dit « toujours programmé » alors qu'il est en ligne", async () => {
      const m = await sorti();
      await m.deps.majPost(7, "u1", { scheduledFor: a("17:30").toISOString() });
      expect(await suivre(m)).toMatchObject({ envoi: "deja_publie" });
      expect(m.taches).toEqual([]);
    });

    it("Metricool illisible : rien n'est envoyé à l'aveugle, la carte le dit, et « Renvoyer » voit qu'il est sorti", async () => {
      const m = await sorti();
      const f = m.deps.f;
      await m.deps.majPost(7, "u1", { scheduledFor: demain });
      m.illisible();
      expect(await suivre(m)).toMatchObject({ envoi: "echec", message: expect.stringContaining("n'a pas pu lire Metricool") });
      expect(m.ecritures()).toEqual(["POST"]);
      expect(m.posts.get(7)).toMatchObject({ postStatus: "failed", metricoolRef: "901:linkedin" });
      m.deps.f = f;
      expect(await renvoyer(m)).toMatchObject({ envoi: "deja_publie" });
      expect(m.posts.get(7)).toMatchObject(publie);
      expect(m.ecritures()).toEqual(["POST"]);
    });
  });
});

describe("validation client (lot 8) : un post qui attend le client ne part jamais seul", () => {
  it("validé dans Naya, pas par le client : rien ne part, le post attend le client", async () => {
    const m = monde();
    const post = m.ajouter({ contentStatus: "draft" });
    m.bloques.add(7);
    expect(await envoyerSur(m, post, { contentStatus: "ready" })).toEqual({ envoi: "attente_client" });
    expect(m.faux.appels.some((a) => a.methode === "POST")).toBe(false);
    expect(m.posts.get(7)).toMatchObject({ contentStatus: "ready", postStatus: "pending", autoPost: false, metricoolRef: null, envoiMetricool: { attendClient: true } });
    expect(m.taches).toEqual([]);
  });

  it("le client l'a validé : il part, et n'attend plus", async () => {
    const m = monde();
    const post = m.ajouter({ envoiMetricool: { attendClient: true } });
    expect(await envoyerSur(m, post)).toEqual({ envoi: "programme" });
    expect(m.posts.get(7).envoiMetricool.attendClient).toBe(false);
  });

  it("déjà dans Metricool et renvoyé au client (modifié, ou envoyé en validation) : retiré de Metricool jusqu'à son accord", async () => {
    const m = monde();
    await envoyerSur(m, m.ajouter({}));
    m.bloques.add(7);
    expect(await mettreAJourPost(m.deps, "u1", m.posts.get(7))).toEqual({ envoi: "attente_client" });
    expect(m.faux.posts.size).toBe(0);
    expect(m.posts.get(7)).toMatchObject({ metricoolRef: null, postStatus: "pending", envoiMetricool: { attendClient: true } });
  });

  it("retrait impossible : l'échec le dit, la référence reste", async () => {
    const m = monde();
    await envoyerSur(m, m.ajouter({}));
    m.bloques.add(7);
    m.faux.options.refuseSuppression = true;
    expect(await mettreAJourPost(m.deps, "u1", m.posts.get(7))).toEqual({ envoi: "echec", message: "Retire ce post de Metricool à la main : il partirait quand même." });
    expect(m.posts.get(7).metricoolRef).toBe("901:instagram");
  });
});

describe("tous les réseaux, tous les formats, chaque type de compte (spec § 8)", () => {
  const TOUT = { nom: "Agence JMD", reseaux: ["instagram", "linkedin", "tiktok", "youtube", "twitter", "pinterest", "gmb"] };

  it("Instagram en connexion seule : aucune musique proposée, la musique choisie ne part pas", async () => {
    const m = monde({ faux: { marques: { "6238443": { ...TOUT, champs: { instagramConnectionType: "BUSINESS" } } } } });
    expect(await envoyerSur(m, m.ajouter({}))).toEqual({ envoi: "programme" });
    expect(m.posts.get(7).envoiMetricool).not.toHaveProperty("musique");
    const m2 = monde({ faux: { marques: { "6238443": { ...TOUT, champs: { instagramConnectionType: "BUSINESS" } } } } });
    await envoyerSur(m2, m2.ajouter({ envoiMetricool: { musique: { audioId: "1", titre: "t", artiste: "a" } } }));
    expect(m2.faux.appels.find((a) => a.methode === "POST")!.corps.instagramData).not.toHaveProperty("audioConfiguration");
    // Rien n'a changé dans Naya : le rattrapage ne renvoie rien (la musique retirée n'est pas un changement).
    expect(await mettreAJourPost(m2.deps, "u1", m2.posts.get(7))).toEqual({ rien: true });
    // La mise à jour retire aussi ce que le compte n'a pas.
    m2.posts.set(7, { ...m2.posts.get(7), body: "Nouveau texte" });
    expect(await mettreAJourPost(m2.deps, "u1", m2.posts.get(7))).toEqual({ envoi: "programme" });
    expect(m2.faux.appels.find((a) => a.methode === "PUT")!.corps.instagramData).not.toHaveProperty("audioConfiguration");
  });

  it("un carrousel TikTok de photos, un Short YouTube avec son titre, un document LinkedIn : programmés", async () => {
    const m = monde({ faux: { marques: { "6238443": TOUT } } });
    expect(await envoyerSur(m, m.ajouter({ id: 1, platform: "tiktok", postFormat: "carousel" }, [IMAGE, IMAGE]))).toEqual({ envoi: "programme" });
    expect(await envoyerSur(m, m.ajouter({ id: 2, platform: "youtube", postFormat: "short", optionsReseau: { titre: "3 erreurs de vitrine" } }))).toEqual({ envoi: "programme" });
    expect(await envoyerSur(m, m.ajouter({ id: 3, platform: "linkedin", postFormat: "document", optionsReseau: { titre: "Le guide" } }, [IMAGE, IMAGE]))).toEqual({ envoi: "programme" });
    const crees = m.faux.appels.filter((a) => a.methode === "POST").map((a) => a.corps);
    expect(crees[0]).toMatchObject({ providers: [{ network: "tiktok" }], tiktokData: { photoCoverIndex: 0 } });
    expect(crees[1]).toMatchObject({ providers: [{ network: "youtube" }], youtubeData: { type: "short", title: "3 erreurs de vitrine" } });
    expect(crees[2]).toMatchObject({ providers: [{ network: "linkedin" }], linkedinData: { publishImagesAsPDF: true, documentTitle: "Le guide" } });
  });

  it("TikTok personnel : la couverture choisie ne part pas", async () => {
    const m = monde({ faux: { marques: { "6238443": { ...TOUT, champs: { tiktokAccountType: "PERSONAL" } } } } });
    await envoyerSur(m, m.ajouter({ platform: "tiktok", postFormat: "short", couvertureOffsetMs: 800 }));
    expect(m.faux.appels.find((a) => a.methode === "POST")!.corps).not.toHaveProperty("videoCoverMilliseconds");
  });
});

describe("compteDuPost", () => {
  it("le type du compte de la marque du post : celle de son envoi, sinon celle que le routage choisit", async () => {
    const m = monde({ faux: { marques: { "6238443": { nom: "jeanne__md", reseaux: ["instagram", "tiktok"], champs: { instagramConnectionType: "FACEBOOK_LOGIN", tiktokAccountType: "PERSONAL" } } } } });
    expect(await compteDuPost(m.deps, "u1", m.ajouter({}))).toEqual({ instagram: "relie", tiktok: "perso" });
    expect(await compteDuPost(m.deps, "u1", m.ajouter({ id: 8, envoiMetricool: { blogId: "6238443" } }))).toEqual({ instagram: "relie", tiktok: "perso" });
  });
  it("hors Metricool : rien", async () => {
    const m = monde({ actif: false });
    expect(await compteDuPost(m.deps, "u1", m.ajouter({}))).toBeNull();
  });
});

describe("annonceMetricool : ce que la fenêtre du calendrier dit d'un post", () => {
  const marque = (champs: Record<string, unknown>) => ({ marques: { "6238443": { nom: "Agence JMD", reseaux: ["instagram", "linkedin"], champs } } });
  const marques = [{ blogId: "6238443", nom: "Agence JMD", projectId: 15 }];
  const linkedin = { platform: "linkedin", postFormat: "document", contentStatus: "draft" };

  it("le compte de la marque du projet, page ou profil, et si le post part en brouillon", async () => {
    const m = monde({ marques, faux: marque({ linkedinCompany: "urn:li:organization:1" }), brouillon: (r) => r !== "linkedin" });
    expect(await annonceMetricool(m.deps, "u1", m.ajouter(linkedin))).toMatchObject({ par: "metricool", marque: "Agence JMD", compte: "page", carte: { etat: null, enBrouillon: false } });
    expect(await annonceMetricool(m.deps, "u1", m.ajouter({ id: 8, contentStatus: "draft" }))).toMatchObject({ par: "metricool", carte: { etat: null, enBrouillon: true } });
  });
  it("un réseau que la marque n'a pas : la raison, jamais un autre compte", async () => {
    const m = monde({ marques });
    expect(await annonceMetricool(m.deps, "u1", m.ajouter({ platform: "substack", postFormat: "text" }))).toMatchObject({ par: "refus", message: expect.stringContaining("ne part pas par Metricool") });
  });
  it("à finir sur le téléphone, article, écrit dans Metricool : pas de programmation ici", async () => {
    const m = monde({ marques });
    expect(await annonceMetricool(m.deps, "u1", m.ajouter({ ...linkedin, finirSurTelephone: true }))).toEqual({ par: "a_la_main" });
    expect(await annonceMetricool(m.deps, "u1", m.ajouter({ ...linkedin, postFormat: "article" }))).toEqual({ par: "a_la_main" });
    expect(await annonceMetricool(m.deps, "u1", m.ajouter({ ...linkedin, origine: "metricool" }))).toEqual({ par: "externe" });
  });
  it("un projet sans marque, ou l'envoi éteint : rien, Naya publie elle-même", async () => {
    const m = monde({ marques });
    expect(await annonceMetricool(m.deps, "u1", m.ajouter({ ...linkedin, projectId: 99 }))).toBeNull();
    const eteint = monde({ marques, actif: false });
    expect(await annonceMetricool(eteint.deps, "u1", eteint.ajouter(linkedin))).toBeNull();
  });
  it("déjà publié : la marque de son envoi ; sinon le réseau seul, jamais un compte supposé", async () => {
    const m = monde({ marques });
    const publie = { ...linkedin, publishedAt: "2026-12-20T08:00:00.000Z", postStatus: "posted" };
    expect(await annonceMetricool(m.deps, "u1", m.ajouter({ ...publie, envoiMetricool: { blogId: "6238443" } }))).toMatchObject({ par: "metricool", marque: "Agence JMD", carte: { etat: null } });
    expect(await annonceMetricool(m.deps, "u1", m.ajouter(publie))).toEqual({ par: "publie" });
    expect(await annonceMetricool(m.deps, "u1", m.ajouter({ ...publie, origine: "metricool" }))).toEqual({ par: "publie" });
    // Parti par le compte relié à Naya, avant Metricool : c'est lui qui est dit.
    expect(await annonceMetricool(m.deps, "u1", m.ajouter({ ...publie, socialAccountId: 4 }))).toBeNull();
  });
});
