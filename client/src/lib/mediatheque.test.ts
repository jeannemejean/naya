import { afterEach, describe, expect, it, vi } from "vitest";
import { insertMediaLibrarySchema } from "@shared/schema";
import { deposerDansMediatheque } from "./mediatheque";

const fichier = (nom: string, type: string, taille = 3) => new File([new Uint8Array(taille)], nom, { type });

/** Le serveur : une adresse d'envoi, le stockage, puis la médiathèque. */
function serveur(refusApres = Infinity) {
  const appels: Array<{ url: string; methode: string; corps: any }> = [];
  let n = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string, o: any = {}) => {
    const corps = typeof o.body === "string" ? JSON.parse(o.body) : o.body;
    appels.push({ url, methode: o.method ?? "GET", corps });
    if (url === "/api/livrables/upload-url") return new Response(JSON.stringify({ uploadUrl: "https://depot.test/x", url: `https://media.test/${corps.filename}` }));
    if (url === "https://depot.test/x") return new Response(null, { status: ++n > refusApres ? 500 : 200 });
    return new Response(JSON.stringify({ id: 40 + n }));
  }));
  return appels;
}
afterEach(() => vi.unstubAllGlobals());

describe("déposer dans la médiathèque", () => {
  it("envoie le fichier, puis le range sous la forme que le serveur accepte", async () => {
    const appels = serveur();
    const m = await deposerDansMediatheque(fichier("affiche.png", "image/png"));
    expect(m).toEqual({ id: 41, url: "https://media.test/affiche.png", mimeType: "image/png" });
    const range = appels.at(-1)!;
    expect([range.methode, range.url]).toEqual(["POST", "/api/media-library"]);
    // Avant, l'écran envoyait fileName et fileType : le serveur refusait tout.
    expect(insertMediaLibrarySchema.safeParse({ ...range.corps, userId: "u1" }).success).toBe(true);
    expect(range.corps).toMatchObject({ originalName: "affiche.png", mimeType: "image/png", size: 3 });
  });

  it("mesure une vidéo si on le lui demande, et range sa durée", async () => {
    const appels = serveur();
    await deposerDansMediatheque(fichier("film.mp4", "video/mp4"), async () => ({ duration: 12.4, width: 1080, height: 1920 }));
    expect(appels.at(-1)!.corps).toMatchObject({ duration: 12, width: 1080, height: 1920 });
  });

  it("un envoi refusé ne range rien", async () => {
    const appels = serveur(0);
    await expect(deposerDansMediatheque(fichier("a.png", "image/png"))).rejects.toThrow("upload_failed");
    expect(appels.some((a) => a.url === "/api/media-library")).toBe(false);
  });

  it("un type non accepté s'arrête avant tout envoi", async () => {
    const appels = serveur();
    await expect(deposerDansMediatheque(fichier("a.pdf", "application/pdf"))).rejects.toThrow("unsupported_content_type");
    expect(appels).toEqual([]);
  });
});
