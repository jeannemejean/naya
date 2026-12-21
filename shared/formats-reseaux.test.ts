import { describe, expect, it } from "vitest";
import {
  RESEAUX, FORMATS_POST, formatsDu, formatPermis, formatParDefaut, nomReseau, problemesFormat, reseauDe, texteMaxReseau,
} from "./formats-reseaux";

describe("la table réseaux × formats", () => {
  it("connaît tous les réseaux que Metricool publie, plus Substack", () => {
    expect([...RESEAUX].sort()).toEqual(
      ["bluesky", "facebook", "gmb", "instagram", "linkedin", "pinterest", "substack", "threads", "tiktok", "twitter", "youtube"],
    );
  });

  it("donne à chaque réseau ses formats", () => {
    expect(formatsDu("instagram")).toEqual(["feed_image", "carousel", "story", "reel", "trial_reel"]);
    expect(formatsDu("facebook")).toEqual(["text", "feed_image", "carousel", "feed_video", "reel", "story"]);
    expect(formatsDu("linkedin")).toEqual(["text", "feed_image", "carousel", "document", "feed_video", "poll"]);
    expect(formatsDu("tiktok")).toEqual(["short", "carousel"]);
    expect(formatsDu("youtube")).toEqual(["short", "feed_video"]);
    expect(formatsDu("bluesky")).toEqual(["text", "feed_image", "carousel"]);
    expect(formatsDu("threads")).toEqual(["text", "feed_image", "feed_video", "carousel"]);
    expect(formatsDu("twitter")).toEqual(["text", "feed_image", "carousel", "feed_video", "poll"]);
    expect(formatsDu("pinterest")).toEqual(["feed_image", "feed_video"]);
    expect(formatsDu("gmb")).toEqual(["text", "feed_image", "feed_video"]);
    expect(formatsDu("substack")).toEqual(["article"]);
  });

  it("chaque format d'un réseau est un format connu de Naya", () => {
    for (const r of RESEAUX) for (const f of formatsDu(r)) expect(FORMATS_POST).toContain(f);
  });

  it("dit si un format existe sur un réseau, quelle que soit la casse du réseau", () => {
    expect(formatPermis("Instagram", "trial_reel")).toBe(true);
    expect(formatPermis("linkedin", "story")).toBe(false);
    expect(formatPermis("tiktok", "carousel")).toBe(true);
    expect(formatPermis("myspace", "text")).toBe(false);
  });

  it("accepte sans les proposer les formats anciens des cartes existantes", () => {
    expect(formatPermis("instagram", "feed_video")).toBe(true);
    expect(formatPermis("tiktok", "reel")).toBe(true);
    expect(formatPermis("tiktok", "feed_video")).toBe(true);
    expect(formatPermis("youtube", "reel")).toBe(true);
    expect(formatsDu("instagram")).not.toContain("feed_video");
  });

  it("lit les autres noms d'un réseau", () => {
    expect(reseauDe("X")).toBe("twitter");
    expect(reseauDe(" Twitter ")).toBe("twitter");
    expect(reseauDe("google_business")).toBe("gmb");
    expect(reseauDe("myspace")).toBeNull();
    expect(nomReseau("twitter")).toBe("X");
    expect(nomReseau("gmb")).toBe("Google Business Profile");
    expect(nomReseau("inconnu")).toBe("inconnu");
  });

  it("donne la longueur de texte de chaque réseau (aucune limite imposée sur X)", () => {
    expect(texteMaxReseau("bluesky")).toBe(300);
    expect(texteMaxReseau("threads")).toBe(500);
    expect(texteMaxReseau("gmb")).toBe(1500);
    expect(texteMaxReseau("twitter")).toBeNull();
  });
});

describe("le format par défaut", () => {
  it("suit les médias joints", () => {
    expect(formatParDefaut("instagram", ["video"])).toBe("reel");
    expect(formatParDefaut("instagram", ["image", "image"])).toBe("carousel");
    expect(formatParDefaut("instagram", ["image"])).toBe("feed_image");
    expect(formatParDefaut("linkedin", [])).toBe("text");
    expect(formatParDefaut("linkedin", ["video"])).toBe("feed_video");
    expect(formatParDefaut("tiktok", ["image", "image"])).toBe("carousel");
    expect(formatParDefaut("tiktok", [])).toBe("short");
    expect(formatParDefaut("youtube", ["video"])).toBe("short");
    expect(formatParDefaut("pinterest", ["video"])).toBe("feed_video");
    expect(formatParDefaut("gmb", ["image"])).toBe("text");
    expect(formatParDefaut("substack", [])).toBe("article");
  });

  it("ne propose jamais un format que le réseau n'a pas", () => {
    for (const r of RESEAUX) {
      for (const m of [[], ["image"], ["video"], ["image", "image"], ["image", "video"]] as const) {
        expect(formatsDu(r)).toContain(formatParDefaut(r, [...m]));
      }
    }
  });
});

describe("ce qu'un format refuse", () => {
  it("un format que le réseau n'a pas", () => {
    expect(problemesFormat({ reseau: "linkedin", format: "story", medias: ["image"], texte: "x" })).toEqual(["format_reseau"]);
  });

  it("trop de médias, ou pas assez", () => {
    expect(problemesFormat({ reseau: "bluesky", format: "carousel", medias: Array(5).fill("image"), texte: "x" })).toEqual(["trop_de_medias"]);
    expect(problemesFormat({ reseau: "instagram", format: "carousel", medias: Array(11).fill("image"), texte: "" })).toEqual(["trop_de_medias"]);
    expect(problemesFormat({ reseau: "tiktok", format: "carousel", medias: Array(35).fill("image"), texte: "x" })).toEqual([]);
    expect(problemesFormat({ reseau: "linkedin", format: "document", medias: ["image"], texte: "x" })).toEqual(["pas_assez_de_medias"]);
  });

  it("une vidéo là où le format ne prend que des images", () => {
    expect(problemesFormat({ reseau: "linkedin", format: "document", medias: ["image", "video"], texte: "x" })).toEqual(["images_seulement"]);
    expect(problemesFormat({ reseau: "tiktok", format: "carousel", medias: ["image", "video"], texte: "x" })).toEqual(["images_seulement"]);
    expect(problemesFormat({ reseau: "instagram", format: "carousel", medias: ["image", "video"], texte: "x" })).toEqual([]);
  });

  it("une image là où il faut une vidéo", () => {
    expect(problemesFormat({ reseau: "instagram", format: "trial_reel", medias: ["image"], texte: "x" })).toEqual(["video_requise"]);
    expect(problemesFormat({ reseau: "youtube", format: "short", medias: [], texte: "x" })).toEqual(["video_requise"]);
  });

  it("un média sur un format sans média", () => {
    expect(problemesFormat({ reseau: "linkedin", format: "poll", medias: ["image"], texte: "x" })).toEqual(["sans_media"]);
    expect(problemesFormat({ reseau: "gmb", format: "text", medias: ["image"], texte: "x" })).toEqual([]);
  });

  it("un texte plus long que le réseau ne l'accepte, en signes", () => {
    expect(problemesFormat({ reseau: "bluesky", format: "text", medias: [], texte: "é".repeat(300) })).toEqual([]);
    expect(problemesFormat({ reseau: "bluesky", format: "text", medias: [], texte: "é".repeat(301) })).toEqual(["texte_trop_long"]);
    expect(problemesFormat({ reseau: "twitter", format: "text", medias: [], texte: "a".repeat(5000) })).toEqual([]);
  });
});
