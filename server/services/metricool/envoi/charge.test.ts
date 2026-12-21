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
      postFormat: "reel", couvertureOffsetMs: 1500, nomAudio: "son original",
      envoiMetricool: { essai: true, musique: { audioId: "2111814179306968", titre: "silly cat", artiste: "Carpe, sakuracloud", rang: 3 } },
    }), [VID], { brouillon: false });
    expect(c.instagramData).toEqual({
      type: "TRIAL_REEL", shareTrialAutomatically: false, isAiGenerated: false, audioName: "son original",
      audioConfiguration: { audioId: "2111814179306968", audioType: "music", title: "silly cat", displayArtist: "Carpe, sakuracloud" },
    });
    expect(c.videoCoverMilliseconds).toBe(1500);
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

  it("TikTok, YouTube Short, Reel Facebook : les données de chaque réseau", () => {
    expect(chargeMetricool(base({ platform: "tiktok", postFormat: "reel" }), [VID], { brouillon: false }).tiktokData)
      .toMatchObject({ privacyOption: "PUBLIC_TO_EVERYONE", disableComment: false, autoAddMusic: false });
    expect(chargeMetricool(base({ platform: "youtube", postFormat: "short" }), [VID], { brouillon: false }).youtubeData)
      .toEqual({ title: "Le titre", type: "short", privacy: "public", madeForKids: false });
    expect(chargeMetricool(base({ platform: "facebook", postFormat: "reel" }), [VID], { brouillon: false }).facebookData).toEqual({ type: "REEL" });
  });
});

describe("problemesEnvoi", () => {
  const maintenant = new Date("2026-12-22T12:00:00.000Z");
  it("rien à redire sur un post complet", () => {
    expect(problemesEnvoi(base(), [IMG(1)], maintenant, 5 * 60_000)).toEqual([]);
  });
  it("ce que Metricool refuserait, dit avant l'envoi", () => {
    expect(problemesEnvoi(base({ platform: "pinterest" }), [IMG(1)], maintenant, 0)).toEqual(["reseau_non_pris"]);
    expect(problemesEnvoi(base({ postFormat: "reel" }), [IMG(1)], maintenant, 0)).toEqual(["video_requise"]);
    expect(problemesEnvoi(base(), [], maintenant, 0)).toEqual(["media_requis"]);
    expect(problemesEnvoi(base({ platform: "bluesky", body: "x".repeat(301) }), [], maintenant, 0)).toEqual(["bluesky_300"]);
    expect(problemesEnvoi(base({ platform: "youtube", postFormat: "short", title: " " }), [VID], maintenant, 0)).toEqual(["titre_youtube"]);
    expect(problemesEnvoi(base({ platform: "linkedin", postFormat: "text", body: " " }), [], maintenant, 0)).toEqual(["texte_requis"]);
    expect(problemesEnvoi(base({ scheduledFor: "2026-12-22T12:04:00.000Z" }), [IMG(1)], maintenant, 5 * 60_000)).toEqual(["date_trop_proche"]);
  });
  it("chaque problème a sa phrase", () => {
    expect(messageProbleme("video_requise")).toMatch(/vidéo/);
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
