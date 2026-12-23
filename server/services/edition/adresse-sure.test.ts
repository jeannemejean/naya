import { describe, it, expect, vi } from "vitest";
import { Readable } from "node:stream";
import { gzipSync } from "node:zlib";
import { AdresseRefusee, adressePublique, telecharger, telechargerTexte, type DepsTelechargement, type ReponseBrute } from "./adresse-sure";

const rep = (statut: number, corps: Buffer | string = "", entetes: ReponseBrute["entetes"] = {}): ReponseBrute => ({ statut, entetes, corps: Readable.from([Buffer.from(corps)]) });
const deps = (o: { ips?: Record<string, string[]>; pages: Record<string, () => ReponseBrute> }) => {
  const demander = vi.fn(async (u: URL, _ip: string) => o.pages[u.toString()]());
  return { resoudre: async (h: string) => o.ips?.[h] ?? ["93.184.216.34"], demander } satisfies DepsTelechargement;
};

describe("adressePublique", () => {
  it.each(["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fd00:ec2::254", "::ffff:10.0.0.1",
    "::ffff:127.0.0.1", "64:ff9b::a00:1", "2002:a00:1::", "2001:db8::1", "pas une ip", ""])("%s : non", (ip) => expect(adressePublique(ip)).toBe(false));
  it.each(["93.184.216.34", "8.8.8.8", "2606:4700::1111", "2a00:1450:4007:80e::200e"])("%s : oui", (ip) => expect(adressePublique(ip)).toBe(true));
});

describe("telecharger", () => {
  it.each(["http://m.fr/", "https://127.0.0.1/", "https://[::1]/", "https://2130706433/", "https://interne.fr/", "https://m.fr:8443/", "https://u:p@m.fr/", "https://mixte.fr/", "file:///etc/passwd"])("%s : refusée sans rien demander", async (u) => {
    const d = deps({ ips: { "interne.fr": ["10.0.0.5"], "mixte.fr": ["93.184.216.34", "10.0.0.5"] }, pages: {} });
    await expect(telecharger(u, d)).rejects.toBeInstanceOf(AdresseRefusee);
    expect(d.demander).not.toHaveBeenCalled();
  });
  it("suit une redirection publique, refuse une redirection interne", async () => {
    const d = deps({ ips: { "meta.interne": ["169.254.169.254"] }, pages: {
      "https://m.fr/": () => rep(301, "", { location: "/flux" }), "https://m.fr/flux": () => rep(200, "ok"),
      "https://x.fr/": () => rep(302, "", { location: "https://meta.interne/latest" }), "https://y.fr/": () => rep(302, "", { location: "http://m.fr/" }),
    } });
    expect((await telecharger("https://m.fr/", d)).url).toBe("https://m.fr/flux");
    await expect(telecharger("https://x.fr/", d)).rejects.toBeInstanceOf(AdresseRefusee);
    await expect(telecharger("https://y.fr/", d)).rejects.toBeInstanceOf(AdresseRefusee);
  });
  it("se connecte à l'adresse vérifiée", async () => {
    const d = deps({ ips: { "m.fr": ["8.8.8.8"] }, pages: { "https://m.fr/": () => rep(200, "ok") } });
    await telecharger("https://m.fr/", d);
    expect(d.demander.mock.calls[0][1]).toBe("8.8.8.8");
  });
  it.each([403, 429, 500])("réponse %i : une erreur, un seul essai", async (s) => {
    const d = deps({ pages: { "https://m.fr/": () => rep(s) } });
    await expect(telecharger("https://m.fr/", d)).rejects.toThrow(`réponse ${s}`);
    expect(d.demander).toHaveBeenCalledTimes(1);
  });
  it("boucle de redirections et contenu trop lourd (même compressé) : refusés", async () => {
    const d = deps({ pages: { "https://b.fr/": () => rep(302, "", { location: "https://b.fr/" }), "https://g.fr/": () => rep(200, gzipSync(Buffer.alloc(5_000_000)), { "content-encoding": "gzip" }) } });
    await expect(telecharger("https://b.fr/", d)).rejects.toThrow("redirections");
    await expect(telecharger("https://g.fr/", d)).rejects.toThrow("trop lourd");
  });
  it("décompresse et respecte l'encodage annoncé", async () => {
    const latin = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><t>été</t>', "latin1");
    const d = deps({ pages: { "https://m.fr/": () => rep(200, gzipSync(latin), { "content-encoding": "gzip", "content-type": "text/xml" }), "https://n.fr/": () => rep(200, "été", { "content-type": "text/html; charset=inconnu" }) } });
    expect(await telechargerTexte("https://m.fr/", d)).toContain("été");
    expect(await telechargerTexte("https://n.fr/", d)).toBe("été");
  });
});
