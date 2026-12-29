// Un même post sur plusieurs réseaux (demande de Jeanne, 29 déc. 2026) : reconnaître ses versions,
// et ce que l'une reprend de l'autre. Règles pures, d'après les vrais cas du calendrier.
import { describe, expect, it } from "vitest";
import { adapterTexte, champsReprise, etatVersion, formatPourVersion, memePost, peutReprendre, versionsDe, versionVide } from "./versions-post";

const J = "2026-12-31T";
const base = {
  id: 283, title: "3 façons de travailler avec l'agence", projectId: 15, platform: "linkedin", postFormat: "document",
  contentType: "post", scheduledFor: `${J}07:30:00.000Z`, crossPostGroupId: null as string | null, origine: null as string | null,
  supprimeLe: null as string | null, body: "Trois façons.\n\nLe détail est dans le document.", consigne: null as string | null,
  contentStatus: "ready", postStatus: "pending", autoPost: false, publishedAt: null as string | null, campaignId: null,
  linkedinDocument: true, mediaIds: [1, 2, 3, 4, 5, 6, 7, 8, 9] as number[], langue: null as string | null,
};
type P = typeof base;
const post = (x: Partial<P> = {}): P => ({ ...base, ...x });
const insta = (x: Partial<P> = {}) => post({
  id: 284, platform: "instagram", postFormat: "carousel", scheduledFor: `${J}18:00:00.000Z`, body: "", contentStatus: "idea",
  linkedinDocument: null as any, mediaIds: [], ...x,
});

describe("memePost : deux versions d'un même post", () => {
  it("même titre, même projet, même jour, deux réseaux", () => {
    expect(memePost(post(), insta())).toBe(true);
    expect(memePost(insta(), post())).toBe(true);
  });
  it("le titre se compare sans la casse, les espaces ni la forme des apostrophes", () => {
    expect(memePost(post(), insta({ title: "  3 Façons de travailler  avec l’agence " }))).toBe(true);
  });
  it("jamais le même réseau, un autre titre, un autre projet, ni un titre vide", () => {
    expect(memePost(post(), insta({ platform: "linkedin" }))).toBe(false);
    expect(memePost(post(), insta({ title: "4 façons de travailler avec l'agence" }))).toBe(false);
    expect(memePost(post(), insta({ projectId: 16 }))).toBe(false);
    expect(memePost(post({ title: " " }), insta({ title: " " }))).toBe(false);
  });
  it("un rendez-vous qui revient chaque semaine sous le même titre n'est pas le même post", () => {
    expect(memePost(post(), insta({ scheduledFor: "2027-01-02T18:00:00.000Z" }))).toBe(true);
    expect(memePost(post(), insta({ scheduledFor: "2027-01-07T18:00:00.000Z" }))).toBe(false);
  });
  it("sans date des deux côtés : reconnu ; une seule date : non", () => {
    expect(memePost(post({ scheduledFor: null as any }), insta({ scheduledFor: null as any }))).toBe(true);
    expect(memePost(post(), insta({ scheduledFor: null as any }))).toBe(false);
  });
  it("reliés par Naya : reconnus même avec un autre titre et une autre semaine", () => {
    const g = { crossPostGroupId: "post-1" };
    expect(memePost(post(g), insta({ ...g, title: "Autre", scheduledFor: "2027-02-01T18:00:00.000Z" }))).toBe(true);
  });
  it("reliés chacun à un autre post : deux posts différents", () => {
    expect(memePost(post({ crossPostGroupId: "post-1" }), insta({ crossPostGroupId: "post-2" }))).toBe(false);
  });
  it("jamais un post de la corbeille, écrit hors de Naya, ni un réseau que Naya ne publie pas", () => {
    expect(memePost(post(), insta({ supprimeLe: `${J}10:00:00.000Z` }))).toBe(false);
    expect(memePost(post(), insta({ origine: "metricool" }))).toBe(false);
    expect(memePost(post(), insta({ platform: "email" }))).toBe(false);
  });
  it("une story du même titre accompagne le post, elle n'est pas le même post", () => {
    expect(memePost(post(), insta({ postFormat: "story" }))).toBe(false);
    expect(memePost(post({ platform: "facebook", postFormat: "story" }), insta({ postFormat: "story" }))).toBe(true);
  });
});

describe("versionsDe : une version par réseau", () => {
  it("garde la plus proche quand deux posts du même réseau conviennent", () => {
    const loin = insta({ id: 300, scheduledFor: "2027-01-02T18:00:00.000Z" });
    const facebook = insta({ id: 301, platform: "facebook" });
    expect(versionsDe(post(), [loin, insta(), facebook, post(), post({ id: 9, title: "Autre" })]).map((v) => v.id)).toEqual([284, 301]);
  });
  it("une version reliée passe avant une simple ressemblance", () => {
    const g = { crossPostGroupId: "post-1" };
    const reliee = insta({ id: 300, ...g, scheduledFor: "2027-02-01T18:00:00.000Z" });
    expect(versionsDe(post(g), [insta(), reliee]).map((v) => v.id)).toEqual([300]);
  });
});

describe("versionVide et peutReprendre", () => {
  it("vide : sans texte, ou encore la consigne à rédiger", () => {
    expect(versionVide(insta())).toBe(true);
    expect(versionVide(insta({ consigne: "Une idée" }))).toBe(true);
    expect(versionVide(insta({ campaignId: 4 as any, body: "La consigne du plan" }))).toBe(true);
    expect(versionVide(insta({ body: "Un vrai texte", contentStatus: "draft" }))).toBe(false);
  });
  it("une story est vide tant qu'elle n'a pas de visuel", () => {
    expect(versionVide(insta({ postFormat: "story" }))).toBe(true);
    expect(versionVide(insta({ postFormat: "story", mediaIds: [4] }))).toBe(false);
  });
  it("on remplit une version vide ; un texte écrit demande son accord ; validée ou publiée, jamais", () => {
    expect(peutReprendre(post(), insta())).toBe("oui");
    expect(peutReprendre(post(), insta({ body: "Un vrai texte", contentStatus: "draft" }))).toBe("remplacer");
    expect(peutReprendre(post(), insta({ body: "Un vrai texte", contentStatus: "ready" }))).toBe("non");
    expect(peutReprendre(post(), insta({ publishedAt: `${J}10:00:00.000Z` }))).toBe("non");
    expect(peutReprendre(post(), insta({ postStatus: "uploading" }))).toBe("non");
  });
  it("rien à reprendre d'une version encore vide", () => {
    expect(peutReprendre(insta(), post({ body: "", contentStatus: "idea", mediaIds: [] }))).toBe("non");
  });
});

describe("adapterTexte : seulement ce qui nomme le support", () => {
  const li = { reseau: "linkedin", format: "document" };
  const ig = { reseau: "instagram", format: "carousel" };
  it("« dans le document » devient « dans le carrousel », et l'inverse", () => {
    expect(adapterTexte("Trois façons.\n\nLe détail est dans le document.", li, ig)).toEqual({
      texte: "Trois façons.\n\nLe détail est dans le carrousel.", changements: [{ avant: "dans le document", apres: "dans le carrousel" }],
    });
    expect(adapterTexte("Tout est dans ce carrousel.", ig, li).texte).toBe("Tout est dans ce document.");
  });
  it("garde la majuscule et le PDF devient aussi le carrousel", () => {
    expect(adapterTexte("Ce document t'explique tout. Dans le PDF, page 3.", li, ig).texte).toBe("Ce carrousel t'explique tout. Dans le carrousel, page 3.");
  });
  it("en anglais aussi", () => {
    expect(adapterTexte("Details in the document.", li, ig)).toEqual({
      texte: "Details in the carousel.", changements: [{ avant: "in the document", apres: "in the carousel" }],
    });
  });
  it("un vrai document (un devis, un contrat) ne change pas", () => {
    const t = "Demande le document à ton comptable. Les documents sont prêts. Un document de travail.";
    expect(adapterTexte(t, li, ig)).toEqual({ texte: t, changements: [] });
  });
  it("un Reel devient un TikTok", () => {
    const reel = { reseau: "instagram", format: "reel" };
    expect(adapterTexte("Dans ce Reel, je te montre.", reel, { reseau: "tiktok", format: "short" }).texte).toBe("Dans ce TikTok, je te montre.");
    expect(adapterTexte("Dans ce Reel, je te montre.", reel, { reseau: "linkedin", format: "feed_video" }).texte).toBe("Dans ce post, je te montre.");
    expect(adapterTexte("Dans ce Reel, je te montre.", reel, { reseau: "facebook", format: "reel" }).changements).toEqual([]);
  });
  it("le même changement n'est annoncé qu'une fois", () => {
    expect(adapterTexte("Dans le document. Oui, dans le document.", li, ig).changements).toHaveLength(2);
    expect(adapterTexte("C'est dans le document. Oui, dans le document.", li, ig).changements).toHaveLength(1);
  });
});

describe("formatPourVersion", () => {
  const images = (n: number) => Array.from({ length: n }, () => "image" as const);
  it("le format de la version reste s'il convient aux visuels", () => {
    expect(formatPourVersion(post(), "instagram", images(9), "carousel")).toBe("carousel");
    expect(formatPourVersion(post({ platform: "instagram", postFormat: "reel" }), "tiktok", ["video"], "short")).toBe("short");
  });
  it("sinon l'équivalent : document et carrousel, Reel et vidéo courte", () => {
    expect(formatPourVersion(post(), "instagram", images(9), "feed_image")).toBe("carousel");
    expect(formatPourVersion(post({ platform: "instagram", postFormat: "carousel" }), "linkedin", images(9), null)).toBe("document");
    expect(formatPourVersion(post({ platform: "instagram", postFormat: "carousel" }), "facebook", images(9), null)).toBe("carousel");
    expect(formatPourVersion(post({ platform: "instagram", postFormat: "reel" }), "youtube", ["video"], null)).toBe("short");
    expect(formatPourVersion(post({ platform: "tiktok", postFormat: "short" }), "instagram", ["video"], null)).toBe("reel");
  });
  it("un texte seul prend une photo là où le réseau en demande une", () => {
    expect(formatPourVersion(post({ postFormat: "text" }), "facebook", [], null)).toBe("text");
    expect(formatPourVersion(post({ postFormat: "text" }), "instagram", [], null)).toBe("feed_image");
  });
  it("trop de visuels pour le réseau : le format reste un carrousel", () => {
    expect(formatPourVersion(post(), "instagram", images(12), "carousel")).toBe("carousel");
    expect(formatPourVersion(post(), "instagram", images(12), null)).toBe("carousel");
  });
  it("une story reste une story, ou n'existe pas sur ce réseau", () => {
    expect(formatPourVersion(post({ platform: "instagram", postFormat: "story" }), "facebook", ["image"], null)).toBe("story");
    expect(formatPourVersion(post({ platform: "instagram", postFormat: "story" }), "linkedin", ["image"], null)).toBeNull();
  });
});

describe("champsReprise : ce que la version reçoit", () => {
  const neuf = Array.from({ length: 9 }, () => "image" as const);
  it("le cas réel : texte adapté, 9 visuels, carrousel, sans toucher à la date", () => {
    const r = champsReprise({ source: post(), medias: neuf, cible: insta(), mediasCible: [] })!;
    expect(r.patch).toMatchObject({ body: "Trois façons.\n\nLe détail est dans le carrousel.", mediaIds: [1, 2, 3, 4, 5, 6, 7, 8, 9], postFormat: "carousel", linkedinDocument: null });
    expect(r.patch).not.toHaveProperty("scheduledFor");
    expect(r.patch).not.toHaveProperty("contentStatus");
    expect(r).toMatchObject({ visuels: 9, changements: [{ avant: "dans le document", apres: "dans le carrousel" }], aRevoir: [] });
  });
  it("vers LinkedIn, un carrousel part en document PDF", () => {
    const r = champsReprise({ source: post({ platform: "instagram", postFormat: "carousel" }), medias: neuf, cible: insta({ platform: "linkedin", postFormat: "feed_image" }), mediasCible: [] })!;
    expect(r.patch).toMatchObject({ postFormat: "document", linkedinDocument: true });
  });
  it("une version qui a déjà ses visuels les garde", () => {
    const r = champsReprise({ source: post(), medias: neuf, cible: insta({ mediaIds: [40, 41] }), mediasCible: ["image", "image"] })!;
    expect(r.patch).not.toHaveProperty("mediaIds");
    expect(r.visuels).toBe(0);
  });
  it("remplacer : ses visuels aussi", () => {
    const r = champsReprise({ source: post(), medias: neuf, cible: insta({ mediaIds: [40, 41], body: "Ancien", contentStatus: "draft" }), mediasCible: ["image", "image"], remplacer: true })!;
    expect(r.patch).toMatchObject({ mediaIds: base.mediaIds });
  });
  it("trop de visuels ou un texte trop long : tout est repris, et dit", () => {
    const douze = Array.from({ length: 12 }, () => "image" as const);
    const r = champsReprise({ source: post({ mediaIds: douze.map((_, i) => i + 1), body: "a".repeat(2500) }), medias: douze, cible: insta(), mediasCible: [] })!;
    expect((r.patch.mediaIds as number[]).length).toBe(12);
    expect(r.aRevoir).toEqual(["trop_de_medias", "texte_trop_long"]);
  });
  it("un post sans visuel vers Instagram : le dit", () => {
    const r = champsReprise({ source: post({ postFormat: "text", mediaIds: [] }), medias: [], cible: insta({ postFormat: "feed_image" }), mediasCible: [] })!;
    expect(r.aRevoir).toEqual(["pas_assez_de_medias"]);
  });
  it("la vidéo reprend sa couverture", () => {
    const r = champsReprise({
      source: { ...post({ platform: "instagram", postFormat: "reel", mediaIds: [7] }), couvertureOffsetMs: 1200, videoMeta: { durationSec: 9 } },
      medias: ["video"], cible: insta({ platform: "tiktok", postFormat: "short" }), mediasCible: [],
    })!;
    expect(r.patch).toMatchObject({ postFormat: "short", couvertureOffsetMs: 1200, couvertureUrl: null, videoMeta: { durationSec: 9 } });
  });
  it("le premier commentaire suit si le réseau en a un et que la version n'en a pas", () => {
    const source = { ...post(), premierCommentaire: "Le lien : exemple.fr" };
    expect(champsReprise({ source, medias: neuf, cible: insta(), mediasCible: [] })).toMatchObject({ commentaire: true, patch: { premierCommentaire: "Le lien : exemple.fr" } });
    expect(champsReprise({ source, medias: neuf, cible: { ...insta(), premierCommentaire: "Le mien" }, mediasCible: [] })!.patch).not.toHaveProperty("premierCommentaire");
    expect(champsReprise({ source, medias: neuf, cible: insta({ platform: "tiktok" }), mediasCible: [] })).toMatchObject({ commentaire: false });
  });
  it("un format que le réseau n'a pas : rien", () => {
    expect(champsReprise({ source: post({ platform: "instagram", postFormat: "story" }), medias: ["image"], cible: insta({ platform: "linkedin", postFormat: "story" }), mediasCible: [] })).toBeNull();
  });
});

describe("etatVersion : ce que la ligne dit", () => {
  it("vide, à relire, publié", () => {
    expect(etatVersion(insta(), false)).toBe("vide");
    expect(etatVersion(insta({ body: "Texte", contentStatus: "draft" }), false)).toBe("a_relire");
    expect(etatVersion(insta({ body: "Texte", publishedAt: `${J}18:00:00.000Z` }), false)).toBe("publie");
  });
  it("validé : programmé par Naya, par Metricool, en brouillon dans Metricool, en échec, ou à publier soi-même", () => {
    expect(etatVersion(post({ autoPost: true }), false)).toBe("programme");
    expect(etatVersion(post(), false)).toBe("a_publier");
    expect(etatVersion({ ...post(), metricoolRef: "491", envoiMetricool: {} }, true)).toBe("programme");
    expect(etatVersion({ ...post(), metricoolRef: "491", envoiMetricool: { brouillon: true } }, true)).toBe("brouillon_metricool");
    expect(etatVersion({ ...post({ postStatus: "failed" }), metricoolRef: "491" }, true)).toBe("echec");
    expect(etatVersion(post(), true)).toBe("valide");
    expect(etatVersion({ ...post(), envoiMetricool: { aLaMain: true } }, true)).toBe("a_publier");
  });
});
