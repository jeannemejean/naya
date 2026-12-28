import { describe, it, expect } from "vitest";
import { deplacer, estVideo, formatApresDepot, formatNouveauPost, mediasDuPost, regleFenetre } from "./content-calendar-medias";

const mediatheque = [
  { id: 11, url: "https://r2/a.png", mimeType: "image/png" },
  { id: 12, url: "https://r2/b.png", mimeType: "image/png" },
  { id: 13, url: "https://r2/c.mp4", mimeType: "video/mp4" },
];

describe("mediasDuPost", () => {
  it("rend les visuels déposés sur les tâches, dans l'ordre du post", () => {
    expect(mediasDuPost({ mediaIds: [13, 11] }, mediatheque).map((m) => m.url)).toEqual(["https://r2/c.mp4", "https://r2/a.png"]);
  });

  it("ignore un média supprimé de la médiathèque et les doublons", () => {
    expect(mediasDuPost({ mediaIds: [11, 99, 11] }, mediatheque).map((m) => m.id)).toEqual([11]);
  });

  it("retombe sur l'ancien média unique seulement sans visuel rattaché", () => {
    expect(mediasDuPost({ mediaIds: [], mediaUrl: "https://x/old.jpg" }, mediatheque)).toEqual([{ id: 0, url: "https://x/old.jpg", mimeType: "image/*" }]);
    expect(mediasDuPost({ mediaIds: [12], mediaUrl: "https://x/old.jpg" }, mediatheque).map((m) => m.id)).toEqual([12]);
    expect(mediasDuPost({ mediaIds: null }, mediatheque)).toEqual([]);
  });

  it("l'ancien média unique peut être une vidéo", () => {
    const [m] = mediasDuPost({ mediaIds: [], mediaUrl: "https://r2/uploads/u1/videos/x.mp4" }, mediatheque);
    expect(estVideo(m)).toBe(true);
  });
});

describe("ce que la fenêtre du calendrier accepte", () => {
  it("un texte ou une photo prend tout, jusqu'à dix : le format suivra", () => {
    for (const f of ["text", "feed_image", null]) expect(regleFenetre("linkedin", f)).toBeNull();
    expect(regleFenetre("blog", null)).toBeNull();
  });
  it("un format choisi garde sa règle", () => {
    expect(regleFenetre("linkedin", "document")).toMatchObject({ medias: "images", max: 20 });
    expect(regleFenetre("instagram", "reel")).toMatchObject({ medias: "videos", max: 1 });
    expect(regleFenetre("instagram", "story")).toMatchObject({ max: 1 });
  });
});

describe("le format après un dépôt", () => {
  it("suit les visuels quand l'ancien ne les prend plus", () => {
    expect(formatApresDepot("linkedin", "text", ["image"])).toBe("feed_image");
    expect(formatApresDepot("linkedin", "feed_image", ["image", "image"])).toBe("carousel");
    expect(formatApresDepot("linkedin", "feed_image", ["video"])).toBe("feed_video");
  });
  it("ne change pas un format qui les prend, ni un format qu'elle a choisi", () => {
    expect(formatApresDepot("linkedin", "feed_image", ["image"])).toBeNull();
    expect(formatApresDepot("linkedin", "document", ["image"])).toBeNull();
    expect(formatApresDepot("instagram", "carousel", ["image"])).toBeNull();
  });
  it("sans format enregistré, ou sans visuel, il ne touche à rien", () => {
    expect(formatApresDepot("linkedin", null, ["image", "image"])).toBeNull();
    expect(formatApresDepot("linkedin", "text", [])).toBeNull();
  });
});

describe("le format d'un nouveau post", () => {
  it("vient de ses visuels ; une story reste une story", () => {
    expect(formatNouveauPost("instagram", "post", ["image", "image"])).toBe("carousel");
    expect(formatNouveauPost("instagram", "post", ["video"])).toBe("reel");
    expect(formatNouveauPost("instagram", "story", ["image"])).toBe("story");
  });
  it("sans visuel, avec une seule photo ou hors réseau : celui de Naya par défaut", () => {
    expect(formatNouveauPost("linkedin", "post", [])).toBeUndefined();
    expect(formatNouveauPost("linkedin", "post", ["image"])).toBeUndefined();
    expect(formatNouveauPost("linkedin", "story", ["image"])).toBeUndefined();
    expect(formatNouveauPost("blog", "article", ["image", "image"])).toBeUndefined();
  });
});

describe("deplacer", () => {
  it("déplace un visuel vers l'avant ou l'arrière", () => {
    expect(deplacer([1, 2, 3, 4], 3, 0)).toEqual([4, 1, 2, 3]);
    expect(deplacer([1, 2, 3, 4], 0, 2)).toEqual([2, 3, 1, 4]);
  });
  it("ne change rien hors limites ou sur place", () => {
    const l = [1, 2];
    expect(deplacer(l, 1, 1)).toBe(l);
    expect(deplacer(l, 0, 5)).toBe(l);
  });
});
