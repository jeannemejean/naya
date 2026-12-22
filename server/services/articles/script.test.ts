import { describe, expect, it, vi } from "vitest";
import { SCRIPT_MAX, enregistrerScript, peutAvoirScript } from "./script";

const deps = (post: any) => ({ lirePost: vi.fn(async () => post), majScript: vi.fn(async () => {}) });

describe("script du Reel", () => {
  it("seuls les formats vidéo ont un script", () => {
    for (const f of ["reel", "trial_reel", "short", "feed_video"]) expect(peutAvoirScript(f)).toBe(true);
    for (const f of ["carousel", "feed_image", "text", "story", "article", null]) expect(peutAvoirScript(f)).toBe(false);
  });
  it("le script se colle même sur un Reel publié", async () => {
    const d = deps({ id: 1, postFormat: "reel", contentStatus: "published", publishedAt: new Date() });
    expect(await enregistrerScript("u", 1, "Mon script", d)).toEqual({ ok: true });
    expect(d.majScript).toHaveBeenCalledWith("u", 1, "Mon script");
  });
  it("texte vide → script effacé", async () => {
    const d = deps({ id: 1, postFormat: "reel" });
    await enregistrerScript("u", 1, "   ", d);
    expect(d.majScript).toHaveBeenCalledWith("u", 1, null);
  });
  it("trop long → refusé", async () => {
    const d = deps({ id: 1, postFormat: "reel" });
    expect(await enregistrerScript("u", 1, "x".repeat(SCRIPT_MAX + 1), d)).toEqual({ erreur: "trop_long" });
    expect(d.majScript).not.toHaveBeenCalled();
  });
  it("un carrousel n'a pas de script", async () => {
    expect(await enregistrerScript("u", 1, "x", deps({ id: 1, postFormat: "carousel" }))).toEqual({ erreur: "format" });
  });
  it("post d'une autre utilisatrice → introuvable", async () => {
    expect(await enregistrerScript("u", 1, "x", deps(undefined))).toEqual({ erreur: "introuvable" });
  });
});
