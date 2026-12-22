import { describe, expect, it, vi } from "vitest";
import { chargerImage, hoteAutorise } from "./images";

const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40)]);
const rep = (corps: Buffer, o: { status?: number; type?: string } = {}) =>
  new Response(new Uint8Array(corps), { status: o.status ?? 200, headers: { "content-type": o.type ?? "image/jpeg" } });
const URL_OK = "https://metricool-download.s3.eu-west-1.amazonaws.com/a.jpeg";

describe("hoteAutorise", () => {
  it("Metricool et Instagram, en https seulement", () => {
    expect(hoteAutorise(URL_OK)).toBe(true);
    expect(hoteAutorise("https://scontent-cdg4-1.cdninstagram.com/v/x.jpg")).toBe(true);
    expect(hoteAutorise("https://static.metricool.com/x.png")).toBe(true);
    for (const u of ["http://static.metricool.com/x.png", "https://autre.s3.eu-west-1.amazonaws.com/a.jpeg", "https://metricool.com.pirate.net/a.png",
      "https://pirate-metricool.com/a.png", "https://localhost/a.png", "https://169.254.169.254/a", "file:///etc/passwd", "https://moi@static.metricool.com:8443/a.png", "pas une adresse"]) {
      expect(hoteAutorise(u), u).toBe(false);
    }
  });
});

describe("chargerImage", () => {
  it("rend l'image, son vrai type lu dans les octets", async () => {
    const f = vi.fn(async () => rep(JPEG, { type: "application/octet-stream" }));
    const i = await chargerImage(URL_OK, "Story publiée n° 1", f as any);
    expect(i).toEqual({ mediaType: "image/jpeg", base64: JPEG.toString("base64"), legende: "Story publiée n° 1" });
    expect((f.mock.calls[0] as any)[1].redirect).toBe("error");
  });
  it("adresse refusée : aucun appel ; panne, erreur, faux fichier ou trop lourde : null", async () => {
    const f = vi.fn(async () => rep(JPEG));
    expect(await chargerImage("https://localhost/a.png", "x", f as any)).toBeNull();
    expect(f).not.toHaveBeenCalled();
    expect(await chargerImage(URL_OK, "x", (async () => { throw new Error("réseau"); }) as any)).toBeNull();
    expect(await chargerImage(URL_OK, "x", (async () => rep(JPEG, { status: 403 })) as any)).toBeNull();
    expect(await chargerImage(URL_OK, "x", (async () => rep(Buffer.from("<html>"))) as any)).toBeNull();
    expect(await chargerImage(URL_OK, "x", (async () => rep(Buffer.concat([JPEG, Buffer.alloc(4_000_000)]))) as any)).toBeNull();
  });
});
