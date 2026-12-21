import { describe, expect, it } from "vitest";
import { creerPostMc, modifierPostMc, supprimerPostMc, relirePostsMc, reseauxDeMarque, reseauxDesMarques, comptesDeMarque, messageEchec } from "./api";
import { urlApiMetricool } from "../client";

const CX = { jeton: "jeton-factice", mcUserId: "42", blogId: "6238443" };
type Appel = { methode: string; url: string; corps: any; jeton: string | null };
/** Un `fetch` simulé : il note chaque appel et rend la réponse prévue. Jamais de réseau. */
function faux(reponses: Array<{ statut: number; corps?: any }>) {
  const appels: Appel[] = [];
  const f = (async (url: string, init: any = {}) => {
    appels.push({ methode: init.method ?? "GET", url, corps: init.body ? JSON.parse(init.body) : null, jeton: init.headers?.["X-Mc-Auth"] ?? null });
    const r = reponses.shift() ?? { statut: 500 };
    return new Response(r.corps === undefined ? null : JSON.stringify(r.corps), { status: r.statut, headers: { "Content-Type": "application/json" } });
  }) as unknown as typeof fetch;
  return { f, appels };
}

describe("creerPostMc", () => {
  it("POST avec le jeton, l'utilisateur et la marque ; rend l'id et l'uuid", async () => {
    const { f, appels } = faux([{ statut: 200, corps: { data: { id: 901, uuid: "u-1" } } }]);
    expect(await creerPostMc(CX, { text: "x" }, f)).toEqual({ ok: true, id: "901", uuid: "u-1" });
    expect(appels).toEqual([{ methode: "POST", url: "https://app.metricool.com/api/v2/scheduler/posts?userId=42&blogId=6238443", corps: { text: "x" }, jeton: "jeton-factice" }]);
  });
  it("un refus de Metricool garde son message ; un jeton refusé se dit autrement", async () => {
    expect(await creerPostMc(CX, {}, faux([{ statut: 400, corps: { message: "VIDEO_THUMBNAIL_NOT_APPLICABLE" } }]).f))
      .toEqual({ ok: false, raison: "rejete", message: "VIDEO_THUMBNAIL_NOT_APPLICABLE" });
    expect(await creerPostMc(CX, {}, faux([{ statut: 401 }]).f)).toEqual({ ok: false, raison: "refuse", message: null });
    expect(await creerPostMc(CX, {}, faux([{ statut: 200, corps: { data: {} } }]).f)).toEqual({ ok: false, raison: "erreur", message: "réponse sans id" });
  });
  it("le réseau coupé n'est jamais une réussite", async () => {
    const f = (async () => { throw new Error("ECONNRESET"); }) as unknown as typeof fetch;
    expect(await creerPostMc(CX, {}, f)).toEqual({ ok: false, raison: "erreur", message: null });
  });
});

describe("modifierPostMc / supprimerPostMc / relirePostsMc", () => {
  it("PUT sur l'id ; rend le nouvel id", async () => {
    const { f, appels } = faux([{ statut: 200, corps: { data: { id: 955, uuid: "u-1" } } }]);
    expect(await modifierPostMc(CX, "901", { text: "y" }, f)).toEqual({ ok: true, id: "955", uuid: "u-1" });
    expect(appels[0]).toMatchObject({ methode: "PUT", url: "https://app.metricool.com/api/v2/scheduler/posts/901?userId=42&blogId=6238443" });
  });
  it("DELETE ; un post déjà absent compte comme retiré", async () => {
    const { f, appels } = faux([{ statut: 200, corps: { data: true } }, { statut: 404 }]);
    expect(await supprimerPostMc(CX, "901", f)).toEqual({ ok: true });
    expect(await supprimerPostMc(CX, "902", f)).toEqual({ ok: true });
    expect(appels.map((a) => a.methode)).toEqual(["DELETE", "DELETE"]);
  });
  it("relit la fenêtre en heure de Paris", async () => {
    const { f, appels } = faux([{ statut: 200, corps: { data: [{ id: 1 }] } }]);
    expect(await relirePostsMc(CX, new Date("2026-12-21T23:00:00Z"), new Date("2026-12-23T23:00:00Z"), f)).toEqual({ ok: true, liste: [{ id: 1 }] });
    expect(appels[0].url).toBe("https://app.metricool.com/api/v2/scheduler/posts?userId=42&blogId=6238443&start=2026-12-22T00%3A00%3A00&end=2026-12-24T00%3A00%3A00&timezone=Europe%2FParis");
  });
});

describe("urlApiMetricool", () => {
  it("un faux serveur local seulement : jamais une autre adresse", () => {
    expect(urlApiMetricool({})).toBe("https://app.metricool.com/api");
    expect(urlApiMetricool({ METRICOOL_API_URL: "http://127.0.0.1:5997/api/" })).toBe("http://127.0.0.1:5997/api");
    expect(urlApiMetricool({ METRICOOL_API_URL: "https://ailleurs.example/api" })).toBe("https://app.metricool.com/api");
    expect(urlApiMetricool({ METRICOOL_API_URL: "http://127.0.0.1.ailleurs.example/api" })).toBe("https://app.metricool.com/api");
  });
});

describe("reseauxDeMarque", () => {
  it("les réseaux connectés d'une marque, dans les noms de Metricool", () => {
    expect(reseauxDeMarque({ id: 1, instagram: "jeanne__md", facebook: "Jeanne", inUserId: "abc", tiktok: "jeanne", youtube: null, bluesky: "" }))
      .toEqual(["instagram", "facebook", "linkedin", "tiktok"]);
    expect(reseauxDeMarque({ id: 2, linkedinCompany: "123", blueskyHandle: "imetik.bsky.social", youtube: "UC1" })).toEqual(["linkedin", "youtube", "bluesky"]);
  });
  it("X, Pinterest et Google Business Profile aussi", () => {
    expect(reseauxDeMarque({ id: 3, twitter: "agencejmd", pinterest: "jmd", gmb: "accounts/1/locations/2" })).toEqual(["twitter", "pinterest", "gmb"]);
  });
});

describe("comptesDeMarque (spec § 8)", () => {
  it("lit le type de chaque compte : Instagram relié ou seul, TikTok pro ou perso, LinkedIn page ou profil", () => {
    expect(comptesDeMarque({ instagram: "a", instagramConnectionType: "FACEBOOK_LOGIN", tiktok: "b", tiktokAccountType: "PERSONAL", linkedinCompany: "urn:li:organization:83981714" }))
      .toEqual({ instagram: "relie", tiktok: "perso", linkedin: "page" });
    expect(comptesDeMarque({ instagram: "a", instagramConnectionType: "BUSINESS", tiktok: "b", tiktokAccountType: "BUSINESS", inUserId: "urn:li:person:j82cbI29wt" }))
      .toEqual({ instagram: "seul", tiktok: "pro", linkedin: "profil" });
  });
  it("ne devine jamais : un champ absent ou inconnu ne dit rien", () => {
    expect(comptesDeMarque({ instagram: "a", linkedinCompany: "123" })).toEqual({});
    expect(comptesDeMarque({ instagramConnectionType: "AUTRE" })).toEqual({});
  });
  it("reseauxDesMarques rend aussi les comptes de chaque marque", async () => {
    const { f } = faux([{ statut: 200, corps: [{ id: 6238443, instagram: "jeanne", instagramConnectionType: "BUSINESS" }] }]);
    const r = await reseauxDesMarques("jeton-factice", "42", f);
    expect(r.ok && r.comptes.get("6238443")).toEqual({ instagram: "seul" });
  });
});

describe("messageEchec", () => {
  it("dit en clair pourquoi l'envoi n'a pas abouti", () => {
    expect(messageEchec({ ok: false, raison: "refuse", message: null })).toBe("Metricool refuse la connexion : reconnecte Metricool dans les réglages.");
    expect(messageEchec({ ok: false, raison: "rejete", message: "Too long" })).toBe("Metricool a refusé le post : Too long");
    expect(messageEchec({ ok: false, raison: "erreur", message: null })).toBe("Metricool n'a pas répondu.");
  });
});
