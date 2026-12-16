// Le serveur télécharge lui-même le média envoyé à LinkedIn ou TikTok. L'adresse vient du post :
// jamais une adresse interne (la machine, le réseau privé de l'hébergeur), même par redirection.
import { describe, it, expect, vi, afterEach } from "vitest";
import { estAdresseExterne, publishPost } from "./social-publishers";

afterEach(() => vi.unstubAllGlobals());

const INTERNES = [
  "http://localhost:3000/api/x", "http://127.0.0.1/x", "http://2130706433/x", "http://[::1]/x", "http://10.0.0.5/x",
  "http://169.254.169.254/latest/meta-data", "http://postgres.railway.internal:5432/", "http://nas.local/x",
  "file:///etc/passwd", "ftp://cdn.exemple/x", "https://u:p@cdn.exemple/x", "pas une adresse",
];

describe("média téléchargé par le serveur", () => {
  it("adresse externe seulement", () => {
    for (const u of INTERNES) expect(estAdresseExterne(u), u).toBe(false);
    expect(estAdresseExterne("https://media.exemple.fr/uploads/u/images/a.png")).toBe(true);
    expect(estAdresseExterne("http://media.exemple.fr/a.png")).toBe(true);
  });

  const credentials = { accessToken: "t", accountId: "p", accountPlatform: "linkedin" } as any;
  const publier = (platform: string, url: string, kind: "image" | "video") =>
    publishPost({ platform, format: kind === "image" ? "feed_image" : "feed_video", caption: "x", media: [{ url, kind }], credentials } as any);
  /** Chaque API répond ; l'adresse du média, elle, est servie par `media`. */
  const stub = (media: (url: string) => Response) => {
    const appels: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      appels.push(String(url));
      if (String(url).includes("action=initializeUpload")) {
        return Response.json({ value: { uploadUrl: "https://upload/x", image: "urn:li:image:1", video: "urn:li:video:1", uploadInstructions: [] } });
      }
      if (String(url) === "https://upload/x") return new Response(null, { status: 201 });
      if (String(url).endsWith("/rest/posts")) return new Response(null, { status: 201, headers: { "x-restli-id": "urn:li:share:1" } });
      return media(String(url));
    }));
    return appels;
  };

  it.each([["linkedin", "image"], ["linkedin", "video"], ["tiktok", "video"]] as const)("%s (%s) : adresse interne refusée, jamais appelée", async (plateforme, kind) => {
    const appels = stub(() => new Response("secret"));
    const r = await publier(plateforme, "http://127.0.0.1:3000/api/x", kind);
    expect(r.state).toBe("failed");
    expect(appels.some((u) => u.includes("127.0.0.1"))).toBe(false);
  });
  it("une redirection vers une adresse interne n'est pas suivie ; une redirection externe l'est", async () => {
    const piege = stub((u) => u.includes("piege") ? new Response(null, { status: 302, headers: { location: "http://169.254.169.254/x" } }) : new Response("secret"));
    expect((await publier("linkedin", "https://piege.exemple/a.png", "image")).state).toBe("failed");
    expect(piege.some((u) => u.includes("169.254"))).toBe(false);
    const bon = stub((u) => u.includes("court") ? new Response(null, { status: 302, headers: { location: "https://cdn.exemple/a.png" } }) : new Response("png"));
    expect((await publier("linkedin", "https://court.exemple/a", "image")).state).toBe("posted");
    expect(bon).toContain("https://cdn.exemple/a.png");
  });
  it("média introuvable (404) : échec, jamais la page d'erreur publiée comme image", async () => {
    const appels = stub(() => new Response("<html>404</html>", { status: 404 }));
    expect((await publier("linkedin", "https://cdn.exemple/a.png", "image")).state).toBe("failed");
    expect(appels.some((u) => u.endsWith("/rest/posts"))).toBe(false);
  });
});
