import { describe, it, expect, vi } from "vitest";
import { etatPost } from "@shared/atelier";
import { validerPost, devaliderPost, publicationManuelle, lireModifications, marquerPublie, publierALaMain, reponsePublie } from "./validation";

const maintenant = new Date("2026-10-19T08:00:00Z");
const post = (over: any = {}) => ({
  id: 5, userId: "u", projectId: 9, campaignId: 3, title: "Mon post", body: "Le texte", platform: "linkedin",
  postFormat: "text", contentType: "post", scheduledFor: new Date("2026-10-22T07:00:00Z"),
  contentStatus: "draft", autoPost: false, consigne: "L'idée", postStatus: "pending", publishedAt: null, mediaIds: [], ...over,
});
const compte = { id: 40, platform: "linkedin", isActive: true, expiresAt: null };

function fabrique(p: any = post(), over: any = {}) {
  const ecrits: any[] = [];
  return {
    ecrits,
    lirePost: vi.fn(async () => p),
    majPost: vi.fn(async (_id: number, _u: string, patch: any) => { ecrits.push(patch); Object.assign(p, patch); return p; }),
    mediasDuPost: vi.fn(async () => [] as Array<"image" | "video">),
    compteDuPost: vi.fn(async () => compte as any),
    tachesDuPost: vi.fn(async () => [] as any[]),
    archiverTaches: vi.fn(async () => {}),
    creerTache: vi.fn(async (t: any) => ({ id: 900, ...t })),
    majTache: vi.fn(async () => {}),
    postsEntre: vi.fn(async () => [p]),
    tachesAtelier: vi.fn(async () => [] as any[]),
    cocherTaches: vi.fn(async () => {}),
    decocherTaches: vi.fn(async () => {}),
    maintenant: () => maintenant,
    ...over,
  };
}

describe("validerPost", () => {
  it("un article de plus de 5 000 caractères est validé en entier", async () => {
    const long = "mot ".repeat(2500);
    const deps = fabrique(post({ id: 7, platform: "substack", postFormat: "article", body: long }));
    await validerPost(deps, "u", 7, { body: long });
    expect(deps.ecrits.some((e: any) => typeof e.body === "string" && e.body.length < long.length)).toBe(false);
  });
  it("lireModifications : un article garde un texte long, un post reste limité", () => {
    const long = "x".repeat(9000);
    expect((lireModifications({ body: long }, "article")!.body as string).length).toBe(9000);
    expect((lireModifications({ body: long })!.body as string).length).toBe(5000);
  });

  it("un article validé n'est jamais programmé, une tâche Publier est créée", async () => {
    const deps = fabrique(post({ id: 7, platform: "substack", postFormat: "article", contentType: "article", title: "Le titre" }));
    const r = await validerPost(deps, "u", 7, {});
    expect(r).toEqual({ statut: "a_publier_soi_meme" });
    expect(deps.ecrits.some((e: any) => e.autoPost === true)).toBe(false);
    expect(deps.creerTache).toHaveBeenCalledWith(expect.objectContaining({
      title: "Publier — Le titre", estimatedDuration: 10,
      actionData: expect.objectContaining({ lien: "/article/7" }),
    }));
  });

  it("un visuel disparu de la médiathèque avant la validation est retiré : on valide ce que l'écran montre", async () => {
    const deps = fabrique(post({ mediaIds: [5, 6] }), { visuelsRestants: vi.fn(async () => [5]) });
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "programme" });
    expect(deps.ecrits).toContainEqual(expect.objectContaining({ mediaIds: [5] }));
    const intact = fabrique(post({ mediaIds: [5, 6] }), { visuelsRestants: vi.fn(async () => null) });
    await validerPost(intact, "u", 5, {});
    expect(intact.ecrits.some((e: any) => "mediaIds" in e)).toBe(false);
  });

  it("compte connecté, rien ne manque : programmé (Naya publie seule) et validé", async () => {
    const deps = fabrique();
    const r = await validerPost(deps, "u", 5, {});
    expect(r).toEqual({ statut: "programme" });
    expect(deps.ecrits.at(-1)).toMatchObject({ autoPost: true, postStatus: "pending", contentStatus: "ready", socialAccountId: 40, platform: "linkedin", lastError: null });
    expect(deps.creerTache).not.toHaveBeenCalled();
  });

  it("les modifications envoyées sont enregistrées avant de valider", async () => {
    const deps = fabrique();
    await validerPost(deps, "u", 5, { body: "Nouveau texte", scheduledFor: "2026-10-23T08:00:00Z", postFormat: "feed_image" });
    expect(deps.ecrits[0]).toEqual({ body: "Nouveau texte", scheduledFor: new Date("2026-10-23T08:00:00Z"), postFormat: "feed_image" });
  });

  it("il manque un visuel : rien n'est programmé, les manques sont dits", async () => {
    const deps = fabrique(post({ postFormat: "feed_image" }));
    const r = await validerPost(deps, "u", 5, {});
    expect(r).toEqual({ statut: "manques", manques: ["visuel"] });
    expect(deps.ecrits.some((e) => e.autoPost === true || e.contentStatus === "ready")).toBe(false);
  });

  it("vidéo : sans vidéo, jamais programmée (même avec une image)", async () => {
    const deps = fabrique(post({ platform: "instagram", postFormat: "reel" }), {
      mediasDuPost: vi.fn(async () => ["image"]), compteDuPost: vi.fn(async () => ({ ...compte, platform: "instagram" })),
    });
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "manques", manques: ["video", "format_incoherent"] });
  });

  it("Instagram en texte seul : Instagram exige un visuel (et n'a pas de format texte)", async () => {
    const deps = fabrique(post({ platform: "instagram" }), { compteDuPost: vi.fn(async () => ({ ...compte, platform: "instagram" })) });
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "manques", manques: ["format_reseau", "visuel"] });
  });

  it("date passée ou texte vide : manques", async () => {
    const deps = fabrique(post({ body: " ", scheduledFor: new Date("2026-10-19T07:00:00Z") }));
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "manques", manques: ["texte", "date"] });
  });

  it("sans compte connecté : validé quand même, non programmé, une tâche « Publier » de 5 min le jour J à l'heure du post", async () => {
    const deps = fabrique(post(), { compteDuPost: vi.fn(async () => null) });
    const r = await validerPost(deps, "u", 5, {});
    expect(r).toEqual({ statut: "a_publier_soi_meme" });
    expect(deps.ecrits.at(-1)).toMatchObject({ contentStatus: "ready", autoPost: false });
    expect(deps.creerTache).toHaveBeenCalledWith(expect.objectContaining({
      userId: "u", contentId: 5, title: "Publier — Mon post", estimatedDuration: 5, type: "content", taskType: "post_publish",
      scheduledDate: "2026-10-22", scheduledTime: "09:00", scheduledEndTime: "09:05", completed: false,
      actionData: expect.objectContaining({ postContent: "Le texte", platform: "linkedin" }),
    }));
  });

  it("sans compte, une tâche « Publier » existante non faite est réutilisée (pas de doublon)", async () => {
    const deps = fabrique(post(), {
      compteDuPost: vi.fn(async () => null),
      tachesDuPost: vi.fn(async () => [{ id: 31, title: "Publier — Mon post", completed: false, archivedAt: null }]),
    });
    await validerPost(deps, "u", 5, {});
    expect(deps.creerTache).not.toHaveBeenCalled();
    expect(deps.majTache).toHaveBeenCalledWith("u", 31, expect.objectContaining({ scheduledDate: "2026-10-22", scheduledTime: "09:00", estimatedDuration: 5 }));
    expect(deps.archiverTaches).not.toHaveBeenCalledWith("u", expect.arrayContaining([31]));
  });

  it("une tâche « Publier » déjà COCHÉE : le post est déjà parti, rien n'est recréé (cas réel des 13 et 15 oct.)", async () => {
    const faite = { id: 805, title: "Publier — Mon post", completed: true, completedAt: new Date("2026-10-13T14:53:15Z"), archivedAt: null };
    const deps = fabrique(post(), { compteDuPost: vi.fn(async () => null), tachesDuPost: vi.fn(async () => [faite]) });
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "deja_publie" });
    expect(deps.creerTache).not.toHaveBeenCalled();
    expect(deps.ecrits).toEqual([{ publishedAt: new Date("2026-10-13T14:53:15Z"), status: "published", contentStatus: "published" }]);
  });

  it("archive les anciennes étapes d'écran non faites du post ; garde Tourner, Monter et les étapes faites", async () => {
    const deps = fabrique(post(), {
      tachesDuPost: vi.fn(async () => [
        { id: 1, title: "Rédiger le texte — Mon post", completed: false, archivedAt: null },
        { id: 2, title: "Relire et valider le post — Mon post", completed: false, archivedAt: null },
        { id: 3, title: "Publier — Mon post", completed: false, archivedAt: null },
        { id: 4, title: "Tourner — Mon post", completed: false, archivedAt: null },
        { id: 5, title: "Préparer le visuel — Mon post", completed: true, archivedAt: null },
      ]),
    });
    await validerPost(deps, "u", 5, {});
    expect(deps.archiverTaches).toHaveBeenCalledWith("u", [1, 2, 3]);
  });

  it("dernier post de la semaine validé : les tâches d'atelier non faites de la semaine sont cochées", async () => {
    const autre = post({ id: 6, contentStatus: "ready" });
    const celui = post();
    const deps = fabrique(celui, {
      postsEntre: vi.fn(async () => [autre, celui]),
      tachesAtelier: vi.fn(async () => [{ id: 70, completed: false }, { id: 71, completed: true }, { id: 72, completed: false }]),
    });
    await validerPost(deps, "u", 5, {});
    expect(deps.tachesAtelier).toHaveBeenCalledWith("u", "2026-10-19");
    expect(deps.cocherTaches).toHaveBeenCalledWith("u", [70, 72]);
  });

  it("il reste un post à valider dans la semaine : rien n'est coché", async () => {
    const deps = fabrique(post(), {
      postsEntre: vi.fn(async () => [post({ id: 6, contentStatus: "draft" })]),
      tachesAtelier: vi.fn(async () => [{ id: 70, completed: false }]),
    });
    await validerPost(deps, "u", 5, {});
    expect(deps.cocherTaches).not.toHaveBeenCalled();
  });

  it("publié, en cours de publication, introuvable", async () => {
    expect((await validerPost(fabrique(post({ postStatus: "posted" })), "u", 5, {})).statut).toBe("deja_publie");
    expect((await validerPost(fabrique(post({ postStatus: "posting" })), "u", 5, {})).statut).toBe("en_cours");
    expect((await validerPost(fabrique(post(), { lirePost: vi.fn(async () => undefined) }), "u", 5, {})).statut).toBe("introuvable");
  });

  it("format inconnu ou date illisible : refusés", async () => {
    expect((await validerPost(fabrique(), "u", 5, { postFormat: "hologramme" })).statut).toBe("invalide");
    expect((await validerPost(fabrique(), "u", 5, { scheduledFor: "pas une date" })).statut).toBe("invalide");
  });
});

describe("validerPost — jamais la consigne, jamais un post déjà programmé", () => {
  it("une story neuve, avec son visuel et sans texte, se valide ; un autre post sans texte, non", async () => {
    const vide = { contentStatus: "idea", consigne: null, body: "", platform: "instagram", campaignId: null };
    const avecVideo = { mediasDuPost: vi.fn(async () => ["video"]), compteDuPost: vi.fn(async () => ({ ...compte, platform: "instagram" })) };
    expect(await validerPost(fabrique(post({ ...vide, postFormat: "story" }), avecVideo), "u", 5, { body: "" })).toEqual({ statut: "programme" });
    expect(await validerPost(fabrique(post({ ...vide, postFormat: "story" })), "u", 5, { body: "" })).toEqual({ statut: "manques", manques: ["visuel"] });
    expect(await validerPost(fabrique(post({ ...vide, postFormat: "reel" }), avecVideo), "u", 5, { body: "" })).toEqual({ statut: "manques", manques: ["redaction"] });
  });
  it("un post encore « à rédiger » (son texte est la consigne) n'est jamais validé, même avec ce texte renvoyé", async () => {
    const p = post({ contentStatus: "idea", consigne: null, body: "Raconter le retour d'un client" });
    const deps = fabrique(p);
    expect(await validerPost(deps, "u", 5, { body: "Raconter le retour d'un client" })).toEqual({ statut: "manques", manques: ["redaction"] });
    expect(deps.ecrits).toEqual([]);
  });
  it("un post « à rédiger » dont l'utilisatrice a écrit le texte : c'est son texte, il est validé", async () => {
    const p = post({ contentStatus: "idea", consigne: null, body: "Raconter le retour d'un client" });
    const deps = fabrique(p);
    expect((await validerPost(deps, "u", 5, { body: "Mon vrai post." })).statut).toBe("programme");
    expect(deps.ecrits[0]).toMatchObject({ body: "Mon vrai post.", contentStatus: "draft", consigne: "Raconter le retour d'un client" });
  });
  it("un post déjà validé n'est ni modifié ni revalidé (on le dévalide d'abord)", async () => {
    const deps = fabrique(post({ contentStatus: "ready", autoPost: true }));
    expect(await validerPost(deps, "u", 5, { scheduledFor: "2026-10-19T07:00:00Z" })).toEqual({ statut: "deja_valide" });
    expect(deps.ecrits).toEqual([]);
  });
});

describe("validerPost — à finir sur le téléphone (lot 10)", () => {
  const fichiers = vi.fn(async () => [
    { url: "https://cdn/x/visuel-1.jpg", nom: "Couverture.jpg", genre: "image" as const },
    { url: "https://cdn/x/Vue%20du%20comptoir.jpg?v=2", nom: null, genre: "image" as const },
  ]);
  const ig = (over: any = {}) => post({
    platform: "instagram", postFormat: "carousel", body: "Ouverture samedi #Lyon #café", premierCommentaire: "Plus d'infos #lyon #brunch",
    mediaIds: [1, 2], ...over,
  });
  const avecCompteIg = (p: any) => fabrique(p, {
    compteDuPost: vi.fn(async () => ({ ...compte, platform: "instagram" })),
    mediasDuPost: vi.fn(async () => ["image", "image"]),
    fichiersDuPost: fichiers,
  });

  it("drapeau posé : jamais programmé malgré le compte connecté ; tâche « Publier » qui porte tout", async () => {
    const deps = avecCompteIg(ig({ finirSurTelephone: true }));
    const r = await validerPost(deps, "u", 5, {});
    expect(r).toEqual({ statut: "a_publier_soi_meme" });
    expect(deps.ecrits.some((e) => e.autoPost === true)).toBe(false);
    expect(deps.ecrits.at(-1)).toMatchObject({ contentStatus: "ready", autoPost: false });
    const tache = deps.creerTache.mock.calls[0][0];
    expect(tache).toMatchObject({ title: "Publier — Mon post", taskType: "post_publish", scheduledTime: "09:00" });
    expect(tache.description).toMatch(/téléphone/);
    expect(tache.actionData.telephone).toEqual({
      version: 1, reseau: "instagram", format: "carousel",
      legende: "Ouverture samedi #Lyon #café", premierCommentaire: "Plus d'infos #lyon #brunch",
      hashtags: ["#Lyon", "#café", "#brunch"],
      medias: [
        { ordre: 1, url: "https://cdn/x/visuel-1.jpg", nom: "Couverture.jpg", genre: "image" },
        { ordre: 2, url: "https://cdn/x/Vue%20du%20comptoir.jpg?v=2", nom: "Vue du comptoir.jpg", genre: "image" },
      ],
      raisons: ["demande"],
    });
  });

  it("sans drapeau, même post et même compte : programmé, aucune tâche", async () => {
    const deps = avecCompteIg(ig());
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "programme" });
    expect(deps.creerTache).not.toHaveBeenCalled();
  });

  it("TikTok (pas de publication automatique) : la tâche porte la raison et les médias", async () => {
    const deps = fabrique(post({ platform: "tiktok", postFormat: "short", mediaIds: [2] }), {
      compteDuPost: vi.fn(async () => null), mediasDuPost: vi.fn(async () => ["video"]), fichiersDuPost: fichiers,
    });
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "a_publier_soi_meme" });
    const t = deps.creerTache.mock.calls[0][0];
    expect(t.actionData.telephone.raisons).toEqual(["sans_publication_auto"]);
    expect(t.actionData.telephone.medias).toHaveLength(2);
  });

  it("tâche « Publier » existante : mise à jour avec le contenu à copier, pas de doublon", async () => {
    const existante = { id: 77, title: "Publier — Mon post", completed: false, archivedAt: null };
    const deps = avecCompteIg(ig({ finirSurTelephone: true }));
    deps.tachesDuPost = vi.fn(async () => [existante]);
    await validerPost(deps, "u", 5, {});
    expect(deps.creerTache).not.toHaveBeenCalled();
    expect(deps.majTache).toHaveBeenCalledWith("u", 77, expect.objectContaining({
      taskType: "post_publish", actionData: expect.objectContaining({ telephone: expect.objectContaining({ raisons: ["demande"] }) }),
    }));
  });

  it("le drapeau s'enregistre avec la validation ; une valeur non booléenne est refusée", async () => {
    const deps = avecCompteIg(ig());
    expect(await validerPost(deps, "u", 5, { finirSurTelephone: true })).toEqual({ statut: "a_publier_soi_meme" });
    expect(deps.ecrits[0]).toEqual({ finirSurTelephone: true });
    expect(lireModifications({ finirSurTelephone: "oui" })).toBeNull();
    expect(lireModifications({ finirSurTelephone: false })).toEqual({ finirSurTelephone: false });
  });
});

describe("validerPost — par Metricool (spec 2026-12-21-metricool-envoi)", () => {
  const reel = (over: any = {}) => post({ platform: "instagram", postFormat: "reel", mediaIds: [3], body: "Le Reel", ...over });
  /** La passerelle Metricool, simulée : le service lui-même est testé à part. */
  const passerelle = (over: any = {}) => ({
    routage: vi.fn(async () => ({ par: "metricool", marque: { blogId: "6238443" } })),
    problemes: vi.fn(async () => [] as string[]),
    envoyer: vi.fn(async () => ({ envoi: "programme" })),
    retirer: vi.fn(async () => ({ ok: true })),
    ...over,
  });
  const parMetricool = (p: any, mc: any = passerelle(), over: any = {}) =>
    fabrique(p, { compteDuPost: vi.fn(async () => null), mediasDuPost: vi.fn(async () => ["video"]), metricool: mc, ...over });

  it("valider, c'est envoyer : validé dans la même écriture que le verrou d'envoi, jamais programmé pour le worker", async () => {
    const mc = passerelle();
    const deps = parMetricool(reel(), mc);
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "metricool", envoi: "programme" });
    expect(mc.envoyer).toHaveBeenCalledWith("u", expect.objectContaining({ id: 5 }), { par: "metricool", marque: { blogId: "6238443" } },
      { contentStatus: "ready", platform: "instagram" });
    expect(deps.ecrits.some((e: any) => e.autoPost === true || e.contentStatus === "ready")).toBe(false);
    // Aucun compte connecté, et pourtant aucune tâche « Publier » : Metricool publie.
    expect(deps.creerTache).not.toHaveBeenCalled();
  });

  it("un échec d'envoi est rendu tel quel, avec son message", async () => {
    const mc = passerelle({ envoyer: vi.fn(async () => ({ envoi: "echec", message: "Metricool a refusé le post : trop long" })) });
    expect(await validerPost(parMetricool(reel(), mc), "u", 5, {})).toEqual({ statut: "metricool", envoi: "echec", message: "Metricool a refusé le post : trop long" });
  });

  it("refus du routage ou problème de format : rien n'est validé, la raison est dite", async () => {
    const refus = passerelle({ routage: vi.fn(async () => ({ par: "refus", message: "YouTube n'est pas connecté à la marque." })) });
    const d1 = parMetricool(reel(), refus);
    expect(await validerPost(d1, "u", 5, {})).toEqual({ statut: "refus_metricool", message: "YouTube n'est pas connecté à la marque." });
    expect(refus.envoyer).not.toHaveBeenCalled();
    const pb = passerelle({ problemes: vi.fn(async () => ["Bluesky limite le texte à 300 caractères."]) });
    const d2 = parMetricool(reel(), pb);
    expect(await validerPost(d2, "u", 5, {})).toEqual({ statut: "refus_metricool", message: "Bluesky limite le texte à 300 caractères." });
    expect(pb.envoyer).not.toHaveBeenCalled();
    expect([...d1.ecrits, ...d2.ecrits].some((e: any) => e.contentStatus === "ready")).toBe(false);
  });

  it("chemin actuel : un article, « À finir sur le téléphone », ou un projet sans marque", async () => {
    const mc = passerelle();
    expect(await validerPost(parMetricool(reel({ finirSurTelephone: true }), mc), "u", 5, {})).toEqual({ statut: "a_publier_soi_meme" });
    expect(await validerPost(fabrique(post({ platform: "substack", postFormat: "article", contentType: "article" }), { metricool: mc }), "u", 5, {})).toEqual({ statut: "a_publier_soi_meme" });
    expect(mc.routage).not.toHaveBeenCalled();
    const actuel = passerelle({ routage: vi.fn(async () => ({ par: "actuel" })) });
    const d = fabrique(post(), { metricool: actuel });
    expect(await validerPost(d, "u", 5, {})).toEqual({ statut: "programme" });
    expect(actuel.envoyer).not.toHaveBeenCalled();
  });

  it("une tâche « Publier » restée ouverte est archivée : elle ne servirait plus", async () => {
    const deps = parMetricool(reel(), passerelle(), {
      tachesDuPost: vi.fn(async () => [{ id: 31, title: "Publier — Mon post", completed: false, archivedAt: null }]),
    });
    await validerPost(deps, "u", 5, {});
    expect(deps.archiverTaches).toHaveBeenCalledWith("u", [31]);
  });

  // maintenant : lundi 19 octobre 2026, 10 h à Paris (UTC+2).
  const story = (over: any = {}) => post({ platform: "instagram", postFormat: "story", mediaIds: [3], ...over });

  it("une story dont l'heure est passée garde sa journée : à publier soi-même, avec la tâche « Publier » du jour", async () => {
    const mc = passerelle();
    const deps = parMetricool(story({ scheduledFor: new Date("2026-10-19T07:00:00Z") }), mc);
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "a_publier_soi_meme" });
    // Metricool ne programme pas dans le passé : rien ne lui est envoyé, rien n'est refusé.
    expect(mc.problemes).not.toHaveBeenCalled();
    expect(mc.envoyer).not.toHaveBeenCalled();
    expect(deps.ecrits).toContainEqual({ contentStatus: "ready", autoPost: false, envoiMetricool: { attendClient: false, aLaMain: true } });
    expect(deps.creerTache).toHaveBeenCalledWith(expect.objectContaining({
      title: "Publier — Mon post", taskType: "post_publish", scheduledDate: "2026-10-19", scheduledTime: "09:00",
      description: expect.stringContaining("Elle garde sa journée"),
      actionData: expect.objectContaining({ telephone: expect.objectContaining({ raisons: ["story_du_jour"] }) }),
    }));
  });

  it("à moins de 5 minutes de son heure, pareil ; une story de demain part par Metricool comme avant", async () => {
    const proche = parMetricool(story({ scheduledFor: new Date("2026-10-19T08:03:00Z") }));
    expect(await validerPost(proche, "u", 5, {})).toEqual({ statut: "a_publier_soi_meme" });
    const mc = passerelle();
    const demain = parMetricool(story({ scheduledFor: new Date("2026-10-20T07:00:00Z") }), mc);
    expect(await validerPost(demain, "u", 5, {})).toEqual({ statut: "metricool", envoi: "programme" });
    expect(demain.creerTache).not.toHaveBeenCalled();
  });

  it("une story passée à la main, dévalidée : la trace s'efface (revalidée demain, elle repartira par Metricool)", async () => {
    const mc = passerelle();
    const deps = fabrique(story({ contentStatus: "ready", envoiMetricool: { aLaMain: true, blogId: "6238443" } }), { metricool: mc });
    expect(await devaliderPost(deps, "u", 5)).toEqual({ statut: "brouillon" });
    expect(deps.ecrits[0]).toMatchObject({ contentStatus: "draft", envoiMetricool: { aLaMain: false, blogId: "6238443" } });
    expect(mc.retirer).not.toHaveBeenCalled();
  });

  it("publierALaMain (le filet, quand le client valide une story trop tard) : la trace d'attente s'efface, la tâche est créée", async () => {
    const deps = fabrique(story({ contentStatus: "ready", scheduledFor: new Date("2026-10-19T07:00:00Z"), envoiMetricool: { attendClient: true, blogId: "6238443" } }));
    await publierALaMain(deps, "u", await deps.lirePost(), ["story_du_jour"]);
    expect(deps.ecrits).toContainEqual({ contentStatus: "ready", autoPost: false, envoiMetricool: { attendClient: false, aLaMain: true, blogId: "6238443" } });
    expect(deps.creerTache).toHaveBeenCalledWith(expect.objectContaining({ scheduledDate: "2026-10-19", scheduledTime: "09:00", contentId: 5 }));
  });

  it("dévalider un post envoyé par Naya le retire de Metricool ; un retrait raté est dit", async () => {
    const mc = passerelle();
    const envoye = fabrique(reel({ contentStatus: "ready", metricoolRef: "901:instagram" }), { metricool: mc });
    expect(await devaliderPost(envoye, "u", 5)).toEqual({ statut: "brouillon" });
    expect(mc.retirer).toHaveBeenCalledWith("u", expect.objectContaining({ id: 5, metricoolRef: "901:instagram" }));
    expect(envoye.ecrits.at(-1)).toMatchObject({ contentStatus: "draft", postStatus: "pending", autoPost: false });
    const rate = passerelle({ retirer: vi.fn(async () => ({ ok: false, message: "Retire ce post de Metricool à la main : il partirait quand même." })) });
    expect(await devaliderPost(fabrique(reel({ contentStatus: "ready", metricoolRef: "901:instagram" }), { metricool: rate }), "u", 5))
      .toEqual({ statut: "brouillon", message: "Retire ce post de Metricool à la main : il partirait quand même." });
    const jamaisEnvoye = passerelle();
    await devaliderPost(fabrique(reel({ contentStatus: "ready" }), { metricool: jamaisEnvoye }), "u", 5);
    expect(jamaisEnvoye.retirer).not.toHaveBeenCalled();
  });

  it("Metricool l'a publié entre-temps : « Modifier » ne le remet pas en brouillon, « Valider » ne le dit pas programmé", async () => {
    const sorti = fabrique(reel({ contentStatus: "ready", metricoolRef: "901:instagram" }), { metricool: passerelle({ retirer: vi.fn(async () => ({ ok: true, publie: true })) }) });
    expect(await devaliderPost(sorti, "u", 5)).toEqual({ statut: "publiee_par_metricool" });
    expect(sorti.ecrits).toEqual([]);
    const garde = parMetricool(reel({ metricoolRef: "901:instagram" }), passerelle({ envoyer: vi.fn(async () => ({ envoi: "deja_publie", le: "2026-12-22T16:00:00.000Z", ancienneVersion: true })) }));
    expect(await validerPost(garde, "u", 5, {})).toEqual({ statut: "publiee_par_metricool" });
  });
});

describe("devaliderPost", () => {
  it("remet le post en brouillon, annule la programmation et archive la tâche « Publier » de secours", async () => {
    const deps = fabrique(post({ contentStatus: "ready", autoPost: true }), {
      tachesDuPost: vi.fn(async () => [{ id: 31, title: "Publier — Mon post", completed: false, archivedAt: null }, { id: 4, title: "Tourner — Mon post", completed: false }]),
    });
    expect(await devaliderPost(deps, "u", 5)).toEqual({ statut: "brouillon" });
    expect(deps.ecrits.at(-1)).toEqual({ autoPost: false, postStatus: "pending", contentStatus: "draft" });
    expect(deps.archiverTaches).toHaveBeenCalledWith("u", [31]);
  });
  it("refuse un post publié ou en cours", async () => {
    expect((await devaliderPost(fabrique(post({ postStatus: "posted" })), "u", 5)).statut).toBe("deja_publie");
    expect((await devaliderPost(fabrique(post({ postStatus: "uploading" })), "u", 5)).statut).toBe("en_cours");
  });
});

describe("lireModifications — dates", () => {
  it("refuse une date aberrante (année tapée chiffre par chiffre)", async () => {
    const { lireModifications } = await import("./validation");
    expect(lireModifications({ scheduledFor: "0002-10-19T07:00:00Z" })).toBeNull();
    expect(lireModifications({ scheduledFor: "20266-10-19T07:00:00Z" })).toBeNull();
    expect(lireModifications({ scheduledFor: "2026-10-19T07:00:00Z" })).toEqual({ scheduledFor: new Date("2026-10-19T07:00:00Z") });
  });
});

describe("publicationManuelle — cocher « Publier », c'est publier", () => {
  const m = new Date("2026-10-20T16:48:00Z");
  const publier = { title: "Publier — Mon post", contentId: 5, completed: true, completedAt: m };
  it("cochée : le post devient publié à l'heure de la coche", () =>
    expect(publicationManuelle(publier, { publishedAt: null, postStatus: "pending" }, m)).toEqual({ publishedAt: m, status: "published", contentStatus: "published" }));
  it("décochée : le post redevient non publié", () =>
    expect(publicationManuelle({ ...publier, completed: false }, { publishedAt: m, postStatus: "pending" }, m)).toEqual({ publishedAt: null, status: "draft", contentStatus: "ready" }));
  it("jamais quand le réseau l'a vraiment publié", () =>
    expect(publicationManuelle({ ...publier, completed: false }, { publishedAt: m, postStatus: "posted" }, m)).toBeNull());
  it("ni pour une autre étape ni sans post", () => {
    expect(publicationManuelle({ ...publier, title: "Préparer le visuel — Mon post" }, { publishedAt: null }, m)).toBeNull();
    expect(publicationManuelle({ ...publier, contentId: null }, { publishedAt: null }, m)).toBeNull();
  });
});


describe("lireModifications — premier commentaire et couverture", () => {
  it("texte gardé (vide → null), trop long refusé ; instant de couverture en ms entier", async () => {
    const { lireModifications, COMMENTAIRE_MAX } = await import("./validation");
    expect(lireModifications({ premierCommentaire: "  Lien en bio  " })).toEqual({ premierCommentaire: "Lien en bio" });
    expect(lireModifications({ premierCommentaire: "  " })).toEqual({ premierCommentaire: null });
    expect(lireModifications({ premierCommentaire: "x".repeat(COMMENTAIRE_MAX + 1) })).toBeNull();
    expect(lireModifications({ couvertureOffsetMs: 2500 })).toEqual({ couvertureOffsetMs: 2500, couvertureUrl: null });
    expect(lireModifications({ couvertureOffsetMs: null })).toEqual({ couvertureOffsetMs: null });
    expect(lireModifications({ couvertureOffsetMs: -1 })).toBeNull();
    expect(lireModifications({ couvertureOffsetMs: 1.5 })).toBeNull();
  });
  it("image de couverture importée : la sienne, en jpg ou png ; elle remplace l'instant, null la retire", async () => {
    const { lireModifications } = await import("./validation");
    const avant = process.env.R2_PUBLIC_BASE_URL;
    process.env.R2_PUBLIC_BASE_URL = "https://media.naya.test";
    try {
      const u = (compte: string, ext: string) => `https://media.naya.test/uploads/${compte}/images/11111111-1111-4111-8111-111111111111.${ext}`;
      const lire = (couvertureUrl: unknown) => lireModifications({ couvertureUrl }, "reel", "moi");
      expect(lire(u("moi", "jpg"))).toEqual({ couvertureUrl: u("moi", "jpg"), couvertureOffsetMs: null });
      expect(lire(null)).toEqual({ couvertureUrl: null });
      for (const refusee of [u("autre", "jpg"), u("moi", "webp"), "https://ailleurs.test/a.jpg", 12, ""]) expect(lire(refusee)).toBeNull();
      // Sans compte connu (gestes de Claude) : jamais acceptée.
      expect(lireModifications({ couvertureUrl: u("moi", "jpg") }, "reel")).toBeNull();
    } finally {
      if (avant === undefined) delete process.env.R2_PUBLIC_BASE_URL; else process.env.R2_PUBLIC_BASE_URL = avant;
    }
  });
});

describe("lireModifications — options de post", () => {
  it("texte alternatif : nettoyé, vide → null, > 1000 refusé", async () => {
    const { lireModifications } = await import("./validation");
    expect(lireModifications({ texteAlternatif: "  Une tasse  " })).toEqual({ texteAlternatif: "Une tasse" });
    expect(lireModifications({ texteAlternatif: "" })).toEqual({ texteAlternatif: null });
    expect(lireModifications({ texteAlternatif: null })).toEqual({ texteAlternatif: null });
    expect(lireModifications({ texteAlternatif: "x".repeat(1001) })).toBeNull();
    expect(lireModifications({ texteAlternatif: 3 })).toBeNull();
  });
  it("collaborateurs : ≤ 3 noms Instagram valides, @ retiré, doublons fusionnés, [] → null", async () => {
    const { lireModifications } = await import("./validation");
    expect(lireModifications({ collaborateurs: ["@Mouture.cafe", "jeanne_m", "mouture.cafe"] })).toEqual({ collaborateurs: ["mouture.cafe", "jeanne_m"] });
    expect(lireModifications({ collaborateurs: [] })).toEqual({ collaborateurs: null });
    expect(lireModifications({ collaborateurs: null })).toEqual({ collaborateurs: null });
    expect(lireModifications({ collaborateurs: ["a", "b", "c", "d"] })).toBeNull();
    expect(lireModifications({ collaborateurs: ["pas valide"] })).toBeNull();
    expect(lireModifications({ collaborateurs: ["x".repeat(31)] })).toBeNull();
    expect(lireModifications({ collaborateurs: "jeanne" })).toBeNull();
  });
  it("Reel dans le fil et LinkedIn document : booléen ou null", async () => {
    const { lireModifications } = await import("./validation");
    expect(lireModifications({ reelDansLeFil: false, linkedinDocument: true })).toEqual({ reelDansLeFil: false, linkedinDocument: true });
    expect(lireModifications({ reelDansLeFil: null })).toEqual({ reelDansLeFil: null });
    expect(lireModifications({ reelDansLeFil: "oui" })).toBeNull();
    expect(lireModifications({ linkedinDocument: 1 })).toBeNull();
  });
  it("nom de l'audio : nettoyé, vide → null, trop long refusé", async () => {
    const { lireModifications } = await import("./validation");
    expect(lireModifications({ nomAudio: " Son original " })).toEqual({ nomAudio: "Son original" });
    expect(lireModifications({ nomAudio: "" })).toEqual({ nomAudio: null });
    expect(lireModifications({ nomAudio: "x".repeat(101) })).toBeNull();
  });
});

describe("marquerPublie sur un projet Metricool : jamais publié deux fois", () => {
  const storyEnvoyee = (over: any = {}) => post({ platform: "instagram", postFormat: "story", contentType: "post", contentStatus: "ready", metricoolRef: "901:instagram", ...over });
  const publier = { id: 61, title: "Publier — Mon post", completed: false, archivedAt: null };
  const passerelle = (r: any) => ({
    routage: vi.fn(), problemes: vi.fn(), envoyer: vi.fn(), retirer: vi.fn(),
    retirerPostPublie: vi.fn(async () => r),
  });

  it("envoyée à Metricool : retirée de son planificateur d'abord, puis publiée", async () => {
    const mc = passerelle({ etat: "retire" });
    const deps = fabrique(storyEnvoyee(), { metricool: mc });
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee" });
    expect(mc.retirerPostPublie).toHaveBeenCalledWith("u", expect.objectContaining({ id: 5, metricoolRef: "901:instagram" }));
    expect(mc.retirerPostPublie.mock.invocationCallOrder[0]).toBeLessThan(deps.majPost.mock.invocationCallOrder[0]);
    expect(deps.ecrits).toEqual([{ publishedAt: maintenant, status: "published", contentStatus: "published", autoPost: false }]);
  });

  it("Metricool l'a déjà publiée (ou la publie) : rien n'est retiré, elle est publiée par le réseau, sa « Publier » cochée", async () => {
    const le = new Date("2026-10-19T07:00:00Z");
    const mc = passerelle({ etat: "publiee_par_metricool", le });
    const deps = fabrique(storyEnvoyee(), { metricool: mc, tachesDuPost: vi.fn(async () => [publier]) });
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee_par_metricool" });
    // La passerelle l'a déjà noté publié, avec sa référence et sa vraie date : rien ne l'écrase.
    expect(deps.ecrits).toEqual([]);
    expect(deps.cocherTaches).toHaveBeenCalledWith("u", [61]);
  });

  it("le retrait échoue : rien n'est coché ni écrit, la raison remonte", async () => {
    const mc = passerelle({ etat: "echec", message: "Metricool n'a pas voulu la retirer." });
    const deps = fabrique(storyEnvoyee(), { metricool: mc, tachesDuPost: vi.fn(async () => [publier]) });
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "retrait_impossible", message: "Metricool n'a pas voulu la retirer." });
    expect(deps.majPost).not.toHaveBeenCalled();
    expect(deps.cocherTaches).not.toHaveBeenCalled();
  });

  it("la réponse à son envoi s'est perdue (en échec, sans référence) : Metricool est vérifié avant de cocher", async () => {
    const perdue = { metricoolRef: null, postStatus: "failed", envoiMetricool: { blogId: "6238443", parti: { legende: "", le: "2026-10-22T07:00:00.000Z", reseau: "instagram" } } };
    const mc = passerelle({ etat: "echec", message: "Naya n'a pas pu lire Metricool." });
    const deps = fabrique(storyEnvoyee(perdue), { metricool: mc });
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "retrait_impossible", message: "Naya n'a pas pu lire Metricool." });
    expect(deps.majPost).not.toHaveBeenCalled();
  });

  it("jamais envoyée (story passée à la main) : Metricool n'est pas appelé", async () => {
    const mc = passerelle({ etat: "retire" });
    const deps = fabrique(storyEnvoyee({ metricoolRef: null, envoiMetricool: { aLaMain: true } }), { metricool: mc });
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee" });
    expect(mc.retirerPostPublie).not.toHaveBeenCalled();
  });

  it("décochée : rien ne repart dans Metricool (il faut la revalider), sa trace « à la main » est effacée", async () => {
    const mc = passerelle({ etat: "retire" });
    const deps = fabrique(storyEnvoyee({ metricoolRef: null, publishedAt: maintenant, status: "published", contentStatus: "published", envoiMetricool: { aLaMain: true, blogId: "6238443" } }), { metricool: mc });
    expect(await marquerPublie(deps as any, "u", 5, false)).toEqual({ statut: "a_publier" });
    expect(deps.ecrits).toEqual([{ publishedAt: null, status: "draft", contentStatus: "draft", autoPost: false, envoiMetricool: { aLaMain: false, blogId: "6238443" } }]);
    for (const f of Object.values(mc)) expect(f).not.toHaveBeenCalled();
  });
});

describe("marquerPublie : l'alerte d'un échec, une fois le post publié à la main", () => {
  const alertes = [
    { id: 71, title: "Metricool : Mon post", source: "metricool_envoi", completed: false },
    { id: 72, title: "Publication échouée : Mon post", source: "publication_echec", completed: false },
    { id: 73, title: "Metricool : Mon post", source: "metricool_envoi", completed: true },
    { id: 74, title: "Répondre à Léa", source: null, completed: false },
  ];
  const refuse = (o: any = {}) => post({ contentStatus: "ready", postStatus: "failed", lastError: "Refusé", metricoolRef: null, envoiMetricool: { blogId: "6238443", parti: null }, ...o });

  it("refusé net, jamais arrivé dans Metricool : ses alertes se ferment avec lui, le reste ne bouge pas", async () => {
    const deps = fabrique(refuse(), { tachesDuPost: vi.fn(async () => alertes) });
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee" });
    expect(deps.cocherTaches).toHaveBeenCalledWith("u", [71, 72]);
  });

  it("peut-être encore dans Metricool : l'avertissement qui demande d'aller voir reste ouvert", async () => {
    const mc = { retirerPostPublie: vi.fn(async () => ({ etat: "retire" })) };
    const deps = fabrique(refuse({ envoiMetricool: { blogId: "6238443", parti: { legende: "", le: null, reseau: "linkedin" } } }), { metricool: mc, tachesDuPost: vi.fn(async () => alertes) });
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee" });
    expect(deps.cocherTaches).toHaveBeenCalledWith("u", [72]);
  });
});

describe("marquerPublie — publié directement dans l'app, coché sur la carte", () => {
  it("repris alors qu'il attendait le client : il n'attend plus, l'accord du client ne le ferait pas partir seul", async () => {
    const deps = fabrique(post({ contentStatus: "published", status: "published", publishedAt: maintenant, postStatus: "pending", envoiMetricool: { attendClient: true, choix: "garde" } }));
    expect(await marquerPublie(deps as any, "u", 5, false)).toEqual({ statut: "a_publier" });
    expect(deps.ecrits[0]).toMatchObject({ publishedAt: null, envoiMetricool: { attendClient: false, choix: "garde" } });
  });

  it("pas encore rédigé, rangé « Publié » par le calendrier, puis décoché : il redevient une idée, pas un faux publié", async () => {
    const deps = fabrique(post({ consigne: null, body: "", contentStatus: "published", status: "published", publishedAt: maintenant }));
    expect(await marquerPublie(deps as any, "u", 5, false)).toEqual({ statut: "a_publier" });
    expect(deps.ecrits[0]).toMatchObject({ publishedAt: null, contentStatus: "idea" });
  });

  const story = (over: any = {}) => post({ platform: "instagram", postFormat: "story", contentType: "post", ...over });
  const publier = { id: 61, title: "Publier — Mon post", completed: false, archivedAt: null };

  it("cochée : la story passe publiée maintenant, et Naya ne l'envoie plus", async () => {
    const deps = fabrique(story({ contentStatus: "ready", autoPost: true }));
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee" });
    expect(deps.ecrits).toEqual([{ publishedAt: maintenant, status: "published", contentStatus: "published", autoPost: false }]);
  });

  it("ses étapes encore ouvertes (tourner, publier) sont cochées avec ; ce qui était fait et une autre tâche ne bougent pas", async () => {
    const deps = fabrique(story({ contentStatus: "ready" }), { tachesDuPost: vi.fn(async () => [
      publier, { id: 62, title: "Tourner — Mon post", completed: false }, { id: 63, title: "Monter — Mon post", completed: true },
      { id: 64, title: "Répondre à Léa", completed: false }, { id: 65, title: "Relire et valider le post — Mon post", completed: false, archivedAt: maintenant },
    ]) });
    await marquerPublie(deps as any, "u", 5, true);
    expect(deps.cocherTaches).toHaveBeenCalledTimes(1);
    expect(deps.cocherTaches).toHaveBeenCalledWith("u", [61, 62]);
  });

  it("une story encore en brouillon se coche aussi (faite directement sur le téléphone)", async () => {
    const deps = fabrique(story({ contentStatus: "draft" }));
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee" });
    expect(deps.ecrits[0].status).toBe("published");
  });

  it("déjà publiée : rien ne change", async () => {
    const deps = fabrique(story({ publishedAt: maintenant, status: "published" }));
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee" });
    expect(deps.majPost).not.toHaveBeenCalled();
  });

  it("en cours d'envoi par Naya : on ne touche à rien", async () => {
    const deps = fabrique(story({ contentStatus: "ready", autoPost: true, postStatus: "posting" }));
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "en_cours" });
    expect(deps.majPost).not.toHaveBeenCalled();
  });

  it.each(["reel", "trial_reel", "feed_image", "carousel", "text", "article"])("tous les formats : %s", async (postFormat) => {
    const deps = fabrique(post({ platform: "instagram", postFormat, contentStatus: "ready", autoPost: true }));
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee" });
    expect(deps.ecrits).toEqual([{ publishedAt: maintenant, status: "published", contentStatus: "published", autoPost: false }]);
  });

  it("écrit hors de Naya (Metricool) : jamais marqué d'ici", async () => {
    const deps = fabrique(post({ platform: "instagram", postFormat: "reel", origine: "metricool" }));
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "externe" });
    expect(deps.majPost).not.toHaveBeenCalled();
  });

  it("pas encore rédigé : publié quand même ; décoché, il redevient « à écrire » (son texte est encore la consigne)", async () => {
    const p = post({ platform: "instagram", postFormat: "reel", contentStatus: "idea", campaignId: 3, consigne: null, body: "Montrer les coulisses" });
    const deps = fabrique(p);
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "publiee" });
    expect(etatPost(p)).toBe("publie");
    expect(await marquerPublie(deps as any, "u", 5, false)).toEqual({ statut: "a_publier" });
    expect(etatPost(p)).toBe("a_rediger");
  });

  it("le dernier post à préparer de sa semaine : l'atelier de la semaine est coché aussi", async () => {
    const deps = fabrique(post({ platform: "instagram", postFormat: "reel", contentStatus: "draft" }), { tachesAtelier: vi.fn(async () => [{ id: 70, title: "Atelier contenu", completed: false }]) });
    await marquerPublie(deps as any, "u", 5, true);
    expect(deps.cocherTaches).toHaveBeenCalledWith("u", [70]);
  });

  it("décoché : les étapes cochées avec lui se rouvrent, un tournage fait avant reste fait", async () => {
    const deps = fabrique(post({ platform: "instagram", postFormat: "reel", publishedAt: maintenant, status: "published", contentStatus: "published" }), { tachesDuPost: vi.fn(async () => [
      { id: 61, title: "Publier — Mon post", completed: true, completedAt: new Date(maintenant.getTime() + 40) },
      { id: 62, title: "Tourner — Mon post", completed: true, completedAt: new Date(maintenant.getTime() - 86400000) },
      { id: 63, title: "Monter — Mon post", completed: true, completedAt: new Date(maintenant.getTime() + 40) },
    ]) });
    await marquerPublie(deps as any, "u", 5, false);
    expect(deps.archiverTaches).toHaveBeenCalledWith("u", [61]);
    expect(deps.decocherTaches).toHaveBeenCalledWith("u", [63]);
  });

  it("introuvable", async () => {
    const deps = fabrique(undefined as any, { lirePost: vi.fn(async () => undefined) });
    expect(await marquerPublie(deps as any, "u", 5, true)).toEqual({ statut: "introuvable" });
  });

  it("décochée : la story redevient un brouillon, sa tâche « Publier » cochée est mise de côté (revalider la recrée)", async () => {
    const faite = { ...publier, completed: true };
    const deps = fabrique(story({ publishedAt: maintenant, status: "published", contentStatus: "published" }), { tachesDuPost: vi.fn(async () => [faite]) });
    expect(await marquerPublie(deps as any, "u", 5, false)).toEqual({ statut: "a_publier" });
    expect(deps.ecrits).toEqual([{ publishedAt: null, status: "draft", contentStatus: "draft", autoPost: false }]);
    expect(deps.archiverTaches).toHaveBeenCalledWith("u", [61]);
  });

  it("décochée alors que le réseau l'a vraiment publiée : impossible", async () => {
    const deps = fabrique(story({ publishedAt: maintenant, postStatus: "posted" }));
    expect(await marquerPublie(deps as any, "u", 5, false)).toEqual({ statut: "publiee_par_le_reseau" });
    expect(deps.majPost).not.toHaveBeenCalled();
  });

  it("décochée alors qu'elle n'est pas publiée : rien ne change", async () => {
    const deps = fabrique(story({ contentStatus: "ready" }));
    expect(await marquerPublie(deps as any, "u", 5, false)).toEqual({ statut: "a_publier" });
    expect(deps.majPost).not.toHaveBeenCalled();
  });
});

describe("tous les formats, tous les réseaux (spec 2026-12-21-metricool-envoi § 8)", () => {
  it("lireModifications : les nouveaux formats, et le document PDF qui pose linkedinDocument", () => {
    expect(lireModifications({ postFormat: "trial_reel" })).toEqual({ postFormat: "trial_reel" });
    expect(lireModifications({ postFormat: "document" })).toEqual({ postFormat: "document", linkedinDocument: true });
    expect(lireModifications({ postFormat: "carousel" })).toEqual({ postFormat: "carousel", linkedinDocument: false });
    expect(lireModifications({ postFormat: "poll" })).toEqual({ postFormat: "poll" });
    expect(lireModifications({ postFormat: "pin" })).toBeNull();
  });

  it("lireModifications : les options du réseau, nettoyées ; une option non valable refuse tout", () => {
    expect(lireModifications({ optionsReseau: { titre: "  Mon Short " } })).toEqual({ optionsReseau: { titre: "Mon Short" } });
    expect(lireModifications({ optionsReseau: null })).toEqual({ optionsReseau: null });
    expect(lireModifications({ optionsReseau: { lien: "ftp://x" } })).toBeNull();
  });

  it("validerPost : un format que le réseau n'a pas est un manque", async () => {
    const deps = fabrique(post({ platform: "linkedin", postFormat: "story" }));
    deps.mediasDuPost = vi.fn(async () => ["image"] as Array<"image" | "video">);
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "manques", manques: ["format_reseau"] });
  });

  it("validerPost : un Reel d'essai hors Metricool part en tâche « Publier », jamais en Reel normal", async () => {
    const deps = fabrique(post({ platform: "instagram", postFormat: "trial_reel", mediaIds: [3] }), {
      compteDuPost: vi.fn(async () => ({ id: 41, platform: "instagram", isActive: true, expiresAt: null })),
    });
    deps.mediasDuPost = vi.fn(async () => ["video"] as Array<"image" | "video">);
    expect(await validerPost(deps, "u", 5, {})).toEqual({ statut: "a_publier_soi_meme" });
    expect(deps.ecrits.some((e: any) => e.autoPost === true)).toBe(false);
  });
});

describe("reponsePublie : ce que la route rend, et toujours une raison lisible", () => {
  it("cochée ou décochée : 200", () => {
    expect(reponsePublie({ statut: "publiee" })).toEqual({ code: 200, corps: { statut: "publiee" } });
    expect(reponsePublie({ statut: "a_publier" })).toEqual({ code: 200, corps: { statut: "a_publier" } });
    expect(reponsePublie({ statut: "publiee_par_metricool" })).toEqual({ code: 200, corps: { statut: "publiee_par_metricool" } });
  });

  it("refusée : le code, et la phrase de Metricool quand il y en a une", () => {
    expect(reponsePublie({ statut: "introuvable" })).toEqual({ code: 404, corps: { message: "not_found" } });
    expect(reponsePublie({ statut: "externe" })).toEqual({ code: 409, corps: { message: "externe" } });
    expect(reponsePublie({ statut: "en_cours" })).toEqual({ code: 409, corps: { message: "en_cours" } });
    expect(reponsePublie({ statut: "publiee_par_le_reseau" })).toEqual({ code: 409, corps: { message: "publiee_par_le_reseau" } });
    expect(reponsePublie({ statut: "retrait_impossible", message: "Retire-la dans Metricool." }))
      .toEqual({ code: 409, corps: { message: "retrait_impossible", detail: "Retire-la dans Metricool." } });
  });
});
