import { describe, it, expect } from "vitest";
import { compteDuPost, formatDePublication, formatPublieParNaya, problemesProgrammation, pastillePublication } from "./programmation";

const maintenant = new Date("2026-10-09T16:00:00Z");
const ig = { id: 4, platform: "instagram", accountName: "jeanne", isActive: true, expiresAt: "2026-12-01T00:00:00Z" };
const post = { body: "Texte", platform: "Instagram", scheduledFor: "2026-10-14T07:00:00Z", postStatus: "pending" };

describe("formatDePublication", () => {
  it("déduit le format des visuels", () => {
    expect(formatDePublication("feed_image", ["image", "image", "image"])).toBe("carousel");
    expect(formatDePublication("feed_image", ["video"])).toBe("feed_video");
    expect(formatDePublication(null, ["image"])).toBe("feed_image");
    expect(formatDePublication("feed_image", [])).toBe("text");
  });
  it("respecte un format explicite (story, reel)", () => {
    expect(formatDePublication("reel", ["video"])).toBe("reel");
    expect(formatDePublication("story", ["image", "image"])).toBe("story");
  });
  it("respecte le Reel d'essai et le sondage ; un document part en carrousel", () => {
    expect(formatDePublication("trial_reel", ["video"])).toBe("trial_reel");
    expect(formatDePublication("poll", [])).toBe("poll");
    expect(formatDePublication("document", ["image", "image"])).toBe("carousel");
  });
});

describe("compteDuPost", () => {
  it("prend le compte lié, sinon le compte actif de la plateforme (casse ignorée)", () => {
    const li = { id: 3, platform: "linkedin", isActive: true };
    expect(compteDuPost({ platform: "Instagram" }, [li, ig])?.id).toBe(4);
    expect(compteDuPost({ platform: "instagram", socialAccountId: 3 }, [li, ig])?.id).toBe(3);
    expect(compteDuPost({ platform: "tiktok" }, [li, ig])).toBeNull();
  });
  it("ne remplace jamais un compte lié introuvable par un autre", () => {
    expect(compteDuPost({ platform: "instagram", socialAccountId: 99 }, [ig])).toBeNull();
  });
});

describe("problemesProgrammation", () => {
  it("une story du jour dont l'heure est passée n'a pas de « date passée »", () => {
    // 9 oct. 2026, 18 h à Paris. Story prévue à 9 h (7 h UTC) le même jour.
    const story = { ...post, postFormat: "story", scheduledFor: "2026-10-09T07:00:00Z" };
    expect(problemesProgrammation({ post: story, medias: ["image"], compte: ig, maintenant })).toEqual([]);
    expect(problemesProgrammation({ post: { ...story, scheduledFor: "2026-10-08T07:00:00Z" }, medias: ["image"], compte: ig, maintenant })).toEqual(["date_passee"]);
    expect(problemesProgrammation({ post: { ...story, postFormat: "feed_image" }, medias: ["image"], compte: ig, maintenant })).toEqual(["date_passee"]);
  });
  it("rien ne bloque un post prêt", () => {
    expect(problemesProgrammation({ post, medias: ["image"], compte: ig, maintenant })).toEqual([]);
  });
  it("signale le compte expiré, le visuel manquant, la date passée, le texte vide", () => {
    expect(problemesProgrammation({
      post: { ...post, body: " ", scheduledFor: "2026-10-09T16:01:00Z" },
      medias: [], compte: { ...ig, expiresAt: "2026-08-22T18:17:40Z" }, maintenant,
    })).toEqual(["texte_vide", "date_passee", "compte_expire", "visuel_requis"]);
  });
  it("une story sans texte peut partir", () => {
    expect(problemesProgrammation({ post: { ...post, postFormat: "story", body: "" }, medias: ["image"], compte: ig, maintenant })).toEqual([]);
  });
  it("Naya ne publie seule ni un Reel d'essai, ni un sondage, ni un article, ni TikTok", () => {
    expect(formatPublieParNaya("instagram", "reel")).toBe(true);
    for (const [r, f] of [["instagram", "trial_reel"], ["linkedin", "poll"], ["linkedin", "article"], ["tiktok", "short"]]) expect(formatPublieParNaya(r, f)).toBe(false);
  });
  it("LinkedIn accepte un post sans visuel ; une plateforme non publiable bloque", () => {
    expect(problemesProgrammation({ post: { ...post, platform: "linkedin" }, medias: [], compte: { id: 3, platform: "linkedin" }, maintenant })).toEqual([]);
    expect(problemesProgrammation({ post: { ...post, platform: "TikTok" }, medias: ["video"], compte: null, maintenant })).toEqual(["plateforme_non_supportee"]);
  });
  it("un format que l'ancien publicateur ne sait pas publier part à la main", () => {
    expect(problemesProgrammation({ post: { ...post, postFormat: "trial_reel" }, medias: ["video"], compte: ig, maintenant })).toEqual(["format_non_supporte"]);
    expect(problemesProgrammation({ post: { ...post, platform: "linkedin", postFormat: "poll" }, medias: [], compte: { id: 3, platform: "linkedin" }, maintenant }))
      .toEqual(["format_non_supporte"]);
    expect(problemesProgrammation({ post: { ...post, platform: "linkedin", postFormat: "document" }, medias: ["image", "image"], compte: { id: 3, platform: "linkedin" }, maintenant }))
      .toEqual([]);
  });
  it("un post publié ne se programme plus ; pas plus de 10 visuels", () => {
    expect(problemesProgrammation({ post: { ...post, postStatus: "posted" }, medias: ["image"], compte: ig, maintenant })).toEqual(["deja_publie"]);
    expect(problemesProgrammation({ post, medias: Array(11).fill("image"), compte: ig, maintenant })).toEqual(["trop_de_visuels"]);
    // LinkedIn en prend 20 (document PDF ou plusieurs images) : la même limite que la fenêtre annonce.
    const li = { ...ig, platform: "linkedin" };
    expect(problemesProgrammation({ post: { ...post, platform: "linkedin", postFormat: "document" }, medias: Array(20).fill("image"), compte: li, maintenant })).toEqual([]);
    expect(problemesProgrammation({ post: { ...post, platform: "linkedin", postFormat: "document" }, medias: Array(21).fill("image"), compte: li, maintenant })).toEqual(["trop_de_visuels"]);
  });
});

describe("pastillePublication : l'étiquette d'un post dans le calendrier", () => {
  const LE = "2027-01-02T09:00:00.000Z";
  it("en échec et pas publié : l'échec se voit", () => {
    expect(pastillePublication({ postStatus: "failed", publishedAt: null })).toBe("echec");
  });
  it("en échec, puis publié à la main : plus d'échec", () => {
    expect(pastillePublication({ postStatus: "failed", publishedAt: LE })).toBeNull();
  });
  it("les autres états ne changent pas", () => {
    expect(pastillePublication({ postStatus: "posted", publishedAt: LE })).toBe("publie");
    expect(pastillePublication({ postStatus: "uploading" })).toBe("enCours");
    expect(pastillePublication({ postStatus: "pending", autoPost: true })).toBe("programme");
    expect(pastillePublication({ postStatus: "pending", autoPost: false })).toBeNull();
  });
});
