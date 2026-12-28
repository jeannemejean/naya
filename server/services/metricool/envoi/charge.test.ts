import { describe, expect, it } from "vitest";
import { chargeMetricool, empreinteEnvoi, problemesEnvoi, messageProbleme, type PostEnvoi } from "./charge";

const IMG = (n: number) => ({ url: `https://media.naya.test/i${n}.jpg`, genre: "image" as const });
const VID = { url: "https://media.naya.test/v.mp4", genre: "video" as const };
// 14 h à Paris le 22 déc. 2026 (UTC+1).
const QUAND = "2026-12-22T13:00:00.000Z";
const base = (p: Partial<PostEnvoi> = {}): PostEnvoi => ({
  id: 7, title: "Le titre", body: "Le texte du post", platform: "instagram", postFormat: "feed_image", scheduledFor: QUAND, ...p,
});

describe("chargeMetricool", () => {
  it("un carrousel Instagram : date de Paris, médias dans l'ordre, alt par image, collaborateurs, identifiés, premier commentaire", () => {
    const c = chargeMetricool(base({
      postFormat: "carousel", premierCommentaire: "Le lien est en bio", texteAlternatif: "Une affiche",
      collaborateurs: ["agencejmd"], envoiMetricool: { identifications: ["salomon"] },
    }), [VID, IMG(1), IMG(2)], { brouillon: false });
    expect(c).toMatchObject({
      publicationDate: { dateTime: "2026-12-22T14:00:00", timezone: "Europe/Paris" },
      text: "Le texte du post", firstCommentText: "Le lien est en bio",
      providers: [{ network: "instagram" }],
      media: [VID.url, IMG(1).url, IMG(2).url],
      mediaAltText: ["", "Une affiche", "Une affiche"],
      autoPublish: true, draft: false, shortener: false,
      instagramData: {
        type: "POST", collaborators: [{ username: "agencejmd" }],
        // Jamais d'identification sur une vidéo de carrousel : la première image la porte.
        carouselTags: { "1": [{ username: "salomon", x: 0.5, y: 0.5 }] },
      },
    });
    expect(c.instagramData).not.toHaveProperty("audioConfiguration");
    expect(c).not.toHaveProperty("videoCoverMilliseconds");
  });

  it("un Reel d'essai avec sa musique : TRIAL_REEL, jamais partagé seul aux abonnés, couverture à l'instant choisi", () => {
    const c = chargeMetricool(base({
      postFormat: "trial_reel", couvertureOffsetMs: 1500, nomAudio: "son original",
      envoiMetricool: { musique: { audioId: "2111814179306968", titre: "silly cat", artiste: "Carpe, sakuracloud", rang: 3 } },
    }), [VID], { brouillon: false });
    expect(c.instagramData).toEqual({
      type: "TRIAL_REEL", shareTrialAutomatically: false, isAiGenerated: false, audioName: "son original",
      audioConfiguration: { audioId: "2111814179306968", audioType: "music", title: "silly cat", displayArtist: "Carpe, sakuracloud" },
    });
    expect(c.videoCoverMilliseconds).toBe(1500);
  });

  it("un Reel d'essai part sans collaborateur (Instagram les refuse), même si la carte en garde de son ancien format", () => {
    const post = base({ postFormat: "trial_reel", collaborateurs: ["agencejmd"] });
    expect(chargeMetricool(post, [VID], { brouillon: false }).instagramData).not.toHaveProperty("collaborators");
    expect(chargeMetricool({ ...post, postFormat: "reel" }, [VID], { brouillon: false }).instagramData).toHaveProperty("collaborators");
  });

  it("un Reel classique : REEL, affiché dans le fil par défaut ; « Sans musique » n'envoie aucun audio", () => {
    const c = chargeMetricool(base({ postFormat: "reel", envoiMetricool: { musique: null }, couvertureUrl: "https://media.naya.test/c.png" }), [VID], { brouillon: true });
    expect(c.instagramData).toEqual({ type: "REEL", showReelOnFeed: true, isAiGenerated: false });
    expect(c.videoThumbnailUrl).toBe("https://media.naya.test/c.png");
    expect(c.draft).toBe(true);
  });

  it("une story Instagram part sans texte", () => {
    const c = chargeMetricool(base({ postFormat: "story" }), [IMG(1)], { brouillon: false });
    expect(c.text).toBe("");
    expect(c.instagramData).toEqual({ type: "STORY", isAiGenerated: false });
  });

  it("LinkedIn en document : les images en PDF, titre du document", () => {
    const c = chargeMetricool(base({ platform: "LinkedIn", postFormat: "carousel", linkedinDocument: true }), [IMG(1), IMG(2)], { brouillon: false });
    expect(c.providers).toEqual([{ network: "linkedin" }]);
    expect(c.linkedinData).toEqual({ type: "post", previewIncluded: true, publishImagesAsPDF: true, documentTitle: "Le titre" });
    expect(c).not.toHaveProperty("instagramData");
  });

  it("un titre de document trop long pour LinkedIn est coupé entre deux mots, jamais refusé", () => {
    const long = "Trois façons de travailler avec l'agence en 2027 : IN SITU, IN SCENA, IN LINEA, avec les prix";
    const titre = (title: string) => chargeMetricool(base({ platform: "linkedin", postFormat: "document", title }), [IMG(1), IMG(2)], { brouillon: false }).linkedinData.documentTitle;
    expect(titre(long)).toBe("Trois façons de travailler avec l'agence en 2027");
    expect(titre("Ce qu'une marque peut garder en interne, et ce qu'elle ne peut pas")).toBe("Ce qu'une marque peut garder en interne, et ce qu'elle ne…");
    expect(titre("a".repeat(70))).toBe(`${"a".repeat(57)}…`);
    expect(titre("b".repeat(58))).toBe("b".repeat(58));
    expect(titre("")).toBe("Document");
  });

  it("TikTok, YouTube Short, Reel Facebook : les données de chaque réseau", () => {
    expect(chargeMetricool(base({ platform: "tiktok", postFormat: "reel" }), [VID], { brouillon: false }).tiktokData)
      .toMatchObject({ privacyOption: "PUBLIC_TO_EVERYONE", disableComment: false, autoAddMusic: false });
    expect(chargeMetricool(base({ platform: "youtube", postFormat: "short" }), [VID], { brouillon: false }).youtubeData)
      .toEqual({ title: "Le titre", type: "short", privacy: "public", madeForKids: false });
    expect(chargeMetricool(base({ platform: "facebook", postFormat: "reel" }), [VID], { brouillon: false }).facebookData).toEqual({ type: "REEL" });
  });
});

describe("chargeMetricool — tous les réseaux (spec § 8)", () => {
  const c = (o: Partial<PostEnvoi>, m: Array<{ url: string; genre: "image" | "video" }>, compte?: any) =>
    chargeMetricool(base(o), m, { brouillon: false, ...(compte ? { compte } : {}) });

  it("Facebook : texte, vidéo avec son titre, story sans texte", () => {
    expect(c({ platform: "facebook", postFormat: "text" }, []).facebookData).toEqual({ type: "POST" });
    expect(c({ platform: "facebook", postFormat: "feed_video", optionsReseau: { titre: "Coulisses" } }, [VID]).facebookData).toEqual({ type: "POST", title: "Coulisses" });
    const story = c({ platform: "facebook", postFormat: "story" }, [IMG(1)]);
    expect(story.facebookData).toEqual({ type: "STORY" });
    expect(story.text).toBe("");
  });

  it("LinkedIn : document PDF avec son titre, sondage avec sa question, ses choix et sa durée", () => {
    expect(c({ platform: "linkedin", postFormat: "document", optionsReseau: { titre: "5 erreurs" } }, [IMG(1), IMG(2)]).linkedinData)
      .toEqual({ type: "post", previewIncluded: true, publishImagesAsPDF: true, documentTitle: "5 erreurs" });
    expect(c({ platform: "linkedin", postFormat: "poll", optionsReseau: { sondage: { question: "Votre outil ?", choix: ["Notion", "Naya"], jours: 3 } } }, []).linkedinData)
      .toEqual({ type: "poll", previewIncluded: true, publishImagesAsPDF: false, poll: { question: "Votre outil ?", options: [{ text: "Notion" }, { text: "Naya" }], settings: { duration: "THREE_DAYS" } } });
  });

  it("TikTok : carrousel de photos (couverture : la première), vidéo", () => {
    const photos = c({ platform: "tiktok", postFormat: "carousel" }, [IMG(1), IMG(2)]);
    expect(photos.tiktokData).toMatchObject({ privacyOption: "PUBLIC_TO_EVERYONE", photoCoverIndex: 0 });
    expect(photos.media).toEqual([IMG(1).url, IMG(2).url]);
    expect(c({ platform: "tiktok", postFormat: "short" }, [VID]).tiktokData).not.toHaveProperty("photoCoverIndex");
  });

  it("YouTube : vidéo avec titre, audience et visibilité choisis ; Short par défaut public, pas pour enfants", () => {
    expect(c({ platform: "youtube", postFormat: "feed_video", optionsReseau: { titre: "Mon tuto", pourEnfants: true, visibilite: "unlisted" } }, [VID]).youtubeData)
      .toEqual({ title: "Mon tuto", type: "video", privacy: "unlisted", madeForKids: true });
    expect(c({ platform: "youtube", postFormat: "short" }, [VID]).youtubeData).toEqual({ title: "Le titre", type: "short", privacy: "public", madeForKids: false });
  });

  it("X : texte, puis sondage avec sa durée en minutes", () => {
    expect(c({ platform: "twitter", postFormat: "text" }, []).twitterData).toEqual({});
    expect(c({ platform: "twitter", postFormat: "poll", optionsReseau: { sondage: { choix: ["Oui", "Non"], jours: 1 } } }, []).twitterData)
      .toEqual({ poll: { options: [{ text: "Oui" }, { text: "Non" }], settings: { durationMinutes: 1440 } } });
    expect(c({ platform: "twitter", postFormat: "text" }, []).providers).toEqual([{ network: "twitter" }]);
  });

  it("Pinterest : tableau, titre et lien ; Google Business : actualité ou photo de la fiche sans texte", () => {
    expect(c({ platform: "pinterest", postFormat: "feed_image", optionsReseau: { tableau: "Idées déco", lien: "https://agencejmd.com" } }, [IMG(1)]).pinterestData)
      .toEqual({ boardId: "Idées déco", pinTitle: "Le titre", pinLink: "https://agencejmd.com" });
    expect(c({ platform: "gmb", postFormat: "text" }, []).gmbData).toEqual({ type: "publication" });
    const photo = c({ platform: "gmb", postFormat: "feed_image" }, [IMG(1)]);
    expect(photo.gmbData).toEqual({ type: "photo" });
    expect(photo.text).toBe("");
  });

  it("Bluesky, Threads : texte et images", () => {
    expect(c({ platform: "bluesky", postFormat: "carousel" }, [IMG(1), IMG(2)])).toMatchObject({ blueskyData: {}, media: [IMG(1).url, IMG(2).url] });
    expect(c({ platform: "threads", postFormat: "text" }, [])).toMatchObject({ threadsData: {}, text: "Le texte du post" });
  });

  it("Instagram : le partenariat rémunéré, avec ses marques", () => {
    expect(c({ postFormat: "feed_image", optionsReseau: { partenariat: { marques: ["marque.un"] } } }, [IMG(1)]).instagramData)
      .toMatchObject({ type: "POST", isPaidPartnership: true, paidPartnershipBrands: ["marque.un"] });
  });

  it("les volumes du Reel partent avec sa musique ; pleins, ou sans musique, rien n'est envoyé", () => {
    const musique = { audioId: "1", titre: "t", artiste: "a" };
    const reel = (envoiMetricool: object) => c({ postFormat: "trial_reel", envoiMetricool }, [VID]);
    expect(reel({ musique, volumes: { musique: 35, video: 100 } }).instagramData.audioConfiguration).toMatchObject({ audioId: "1", audioVolume: 35, videoVolume: 100 });
    // 0 est un vrai choix : la vidéo muette sous la musique.
    expect(reel({ musique, volumes: { musique: 100, video: 0 } }).instagramData.audioConfiguration).toMatchObject({ audioVolume: 100, videoVolume: 0 });
    expect(reel({ musique, volumes: { musique: 100, video: 100 } }).instagramData.audioConfiguration).not.toHaveProperty("audioVolume");
    expect(reel({ musique: null, volumes: { musique: 35, video: 100 } }).instagramData).not.toHaveProperty("audioConfiguration");
    // Changer le volume d'un Reel déjà envoyé le met à jour dans Metricool.
    expect(empreinteEnvoi(reel({ musique, volumes: { musique: 35, video: 100 } }))).not.toBe(empreinteEnvoi(reel({ musique })));
  });

  it("le compte décide : jamais de musique ni de partenariat sur un Instagram seul, jamais de couverture sur un TikTok personnel", () => {
    const reel = c({ postFormat: "reel", optionsReseau: { partenariat: { marques: [] } },
      envoiMetricool: { musique: { audioId: "1", titre: "t", artiste: "a" } } }, [VID], { instagram: "seul" });
    expect(reel.instagramData).not.toHaveProperty("audioConfiguration");
    expect(reel.instagramData).not.toHaveProperty("isPaidPartnership");
    const relie = c({ postFormat: "reel", envoiMetricool: { musique: { audioId: "1", titre: "t", artiste: "a" } } }, [VID], { instagram: "relie" });
    expect(relie.instagramData).toHaveProperty("audioConfiguration");
    expect(c({ platform: "tiktok", postFormat: "short", couvertureOffsetMs: 500 }, [VID], { tiktok: "perso" })).not.toHaveProperty("videoCoverMilliseconds");
    expect(c({ platform: "tiktok", postFormat: "short", couvertureOffsetMs: 500 }, [VID], { tiktok: "pro" }).videoCoverMilliseconds).toBe(500);
  });
});

describe("problemesEnvoi", () => {
  const maintenant = new Date("2026-12-22T12:00:00.000Z");
  it("rien à redire sur un post complet", () => {
    expect(problemesEnvoi(base(), [IMG(1)], maintenant, 5 * 60_000)).toEqual([]);
  });
  it("ce que Metricool refuserait, dit avant l'envoi", () => {
    expect(problemesEnvoi(base({ platform: "myspace" }), [IMG(1)], maintenant, 0)).toEqual(["reseau_non_pris"]);
    expect(problemesEnvoi(base({ postFormat: "reel" }), [IMG(1)], maintenant, 0)).toEqual(["video_requise"]);
    expect(problemesEnvoi(base(), [], maintenant, 0)).toEqual(["media_requis"]);
    expect(problemesEnvoi(base({ platform: "bluesky", postFormat: "text", body: "x".repeat(301) }), [], maintenant, 0)).toEqual(["texte_trop_long"]);
    expect(problemesEnvoi(base({ platform: "youtube", postFormat: "short", title: " " }), [VID], maintenant, 0)).toEqual(["titre_requis"]);
    expect(problemesEnvoi(base({ platform: "linkedin", postFormat: "text", body: " " }), [], maintenant, 0)).toEqual(["texte_requis"]);
    expect(problemesEnvoi(base({ scheduledFor: "2026-12-22T12:04:00.000Z" }), [IMG(1)], maintenant, 5 * 60_000)).toEqual(["date_trop_proche"]);
  });
  it("chaque problème a sa phrase, avec le réseau quand il compte", () => {
    expect(messageProbleme("video_requise")).toMatch(/vidéo/);
    expect(messageProbleme("texte_trop_long", "bluesky")).toBe("Bluesky limite le texte à 300 signes.");
    expect(messageProbleme("trop_de_medias", "bluesky", "carousel")).toBe("4 médias au plus pour ce format sur Bluesky.");
    expect(messageProbleme("format_reseau", "linkedin")).toBe("Ce format n'existe pas sur LinkedIn : choisis-en un autre sur la carte.");
  });

  it("tous les formats de tous les réseaux : médias, texte, options", () => {
    const p = (o: Partial<PostEnvoi>) => problemesEnvoi(base(o), [], maintenant, 0);
    const avec = (o: Partial<PostEnvoi>, m: Array<{ url: string; genre: "image" | "video" }>) => problemesEnvoi(base(o), m, maintenant, 0);
    expect(avec({ platform: "linkedin", postFormat: "story" }, [IMG(1)])).toEqual(["format_reseau"]);
    expect(avec({ platform: "bluesky", postFormat: "carousel" }, [1, 2, 3, 4, 5].map(IMG))).toEqual(["trop_de_medias"]);
    expect(avec({ platform: "linkedin", postFormat: "document" }, [IMG(1), VID])).toEqual(["images_seulement"]);
    expect(avec({ platform: "linkedin", postFormat: "poll", optionsReseau: { sondage: { question: "Q ?", choix: ["a", "b"], jours: 7 } } }, [IMG(1)])).toEqual(["sans_media"]);
    expect(p({ platform: "threads", postFormat: "text", body: "x".repeat(501) })).toEqual(["texte_trop_long"]);
    expect(p({ platform: "linkedin", postFormat: "poll" })).toEqual(["question_requise", "choix_requis"]);
    expect(avec({ platform: "pinterest", postFormat: "feed_image" }, [IMG(1)])).toEqual(["tableau_requis"]);
    expect(avec({ platform: "tiktok", postFormat: "carousel" }, [IMG(1), IMG(2)])).toEqual([]);
    // Google Business : la photo de la fiche n'a pas de texte ; l'actualité en demande un.
    expect(avec({ platform: "gmb", postFormat: "feed_image", body: "" }, [IMG(1)])).toEqual([]);
    expect(p({ platform: "gmb", postFormat: "text", body: " " })).toEqual(["texte_requis"]);
    // Un post sans aucun média là où il en faut : la phrase habituelle.
    expect(p({ platform: "instagram", postFormat: "feed_image" })).toEqual(["media_requis"]);
  });
});

describe("empreinteEnvoi", () => {
  it("stable pour un même envoi, différente dès que le texte, la date ou la musique change", () => {
    const a = chargeMetricool(base(), [IMG(1)], { brouillon: false });
    expect(empreinteEnvoi(a)).toBe(empreinteEnvoi(chargeMetricool(base(), [IMG(1)], { brouillon: false })));
    expect(empreinteEnvoi(a)).not.toBe(empreinteEnvoi(chargeMetricool(base({ body: "Autre" }), [IMG(1)], { brouillon: false })));
    expect(empreinteEnvoi(a)).not.toBe(empreinteEnvoi(chargeMetricool(base({ scheduledFor: "2026-12-22T14:00:00.000Z" }), [IMG(1)], { brouillon: false })));
    expect(empreinteEnvoi(a)).not.toBe(empreinteEnvoi(chargeMetricool(base(), [IMG(2)], { brouillon: false })));
    // Le mode brouillon seul ne change rien : jamais un brouillon ne devient publiable sans geste.
    expect(empreinteEnvoi(a)).toBe(empreinteEnvoi(chargeMetricool(base(), [IMG(1)], { brouillon: true })));
  });
});
