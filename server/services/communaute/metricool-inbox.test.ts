import { afterEach, describe, expect, it, vi } from "vitest";
import { IgErreur } from "./instagram";
import { choisirMarque, lecteurMetricool, ecrivainMetricool } from "./metricool-inbox";

const cx = { jeton: "jt", mcUserId: "u9", marques: [] as any[] };
const marque = { blogId: "6238443", nom: "jeanne__md", projectId: 16 };
const SELF = "17841456227643612";
const rep = (corps: unknown, statut = 200) => new Response(JSON.stringify(corps), { status: statut });

const fil = {
  id: "c1", self: SELF, provider: "INSTAGRAM", creationDate: "2026-11-30T11:44:06+0100", lastUpdateTime: "2026-11-30T13:16:22+0100",
  participants: [{ id: "purpleprune", name: "purpleprune" }, { id: SELF, name: "jeanne.mejean" }],
  root: {
    element: { id: "m1", owner: { id: SELF }, link: "https://www.instagram.com/reel/X/", text: "Légende du reel", commentCount: 61 },
    id: "c1", creationDate: "2026-11-30T11:44:06+0100", owner: "purpleprune", text: "Trop bien ce reel !",
    comments: [{ parentId: "c1", id: "c2", creationDate: "2026-11-30T13:16:22+0100", owner: "jeanne.mejean", text: "Merci !" }],
  },
};
const conv = {
  id: "conv1", self: SELF, provider: "INSTAGRAM", lastUpdateTime: "2026-12-04T12:42:03+0100",
  participants: [{ id: "2032", name: "Léa" }, { id: SELF, name: "jeanne.mejean" }],
  messages: [
    { id: "x2", from: "2032", to: SELF, text: "Tu fais des audits ?", publicationDateTime: "2026-12-04T12:42:03+0100" },
    { id: "x1", from: "2032", to: SELF, text: "Hello", publicationDateTime: "2026-12-04T11:00:48+0100" },
  ],
};

describe("lecteurMetricool", () => {
  const f = vi.fn(async (url: string) => {
    if (url.includes("/v2/inbox/post-comments")) return rep({ data: [fil] });
    if (url.includes("/v2/inbox/conversations")) return rep({ data: [conv] });
    return rep({}, 404);
  });
  it("médias = posts des fils, avec légende et lien ; commentaires aplatis avec parentId", async () => {
    const l = lecteurMetricool(cx, marque, f as any);
    const medias = await l.mediasRecents("ignoré", new Date("2026-11-01T00:00:00Z"), "");
    expect(medias).toEqual([{ id: "m1", timestamp: "2026-11-30T12:16:22.000Z", caption: "Légende du reel", permalink: "https://www.instagram.com/reel/X/", thumbnail: null }]);
    expect(await l.commentairesDe("m1", "")).toEqual([
      { id: "c1", texte: "Trop bien ce reel !", recuLe: "2026-11-30T10:44:06.000Z", auteurId: "purpleprune", auteurHandle: "purpleprune", parentId: null },
      { id: "c2", texte: "Merci !", recuLe: "2026-11-30T12:16:22.000Z", auteurId: "jeanne.mejean", auteurHandle: "jeanne.mejean", parentId: "c1" },
    ]);
    const appel = String(f.mock.calls[0][0]);
    expect(appel).toContain("blogId=6238443");
    expect(appel).toContain("userId=u9");
    expect(appel).toContain("provider=INSTAGRAM");
    expect((f.mock.calls[0][1] as any).headers["X-Mc-Auth"]).toBe("jt");
  });
  it("fils plus anciens que depuis : ignorés", async () => {
    const l = lecteurMetricool(cx, marque, f as any);
    expect(await l.mediasRecents("", new Date("2026-12-05T00:00:00Z"), "")).toEqual([]);
  });
  it("conversations et messages : nom du participant, ordre chronologique, compte propre = self", async () => {
    const l = lecteurMetricool(cx, marque, f as any);
    expect(await l.conversationsDepuis(new Date("2026-12-01T00:00:00Z"), "")).toEqual([{ id: "conv1", misAJour: "2026-12-04T11:42:03.000Z" }]);
    const ms = await l.messagesDe("conv1", "");
    expect(ms.map((m) => m.id)).toEqual(["x1", "x2"]);
    expect(ms[0]).toMatchObject({ auteurId: "2032", auteurHandle: "Léa", texte: "Hello" });
    expect(l.selfId()).toBe(SELF);
  });
  it("429 → limite ; 401 → permission ; masquer impossible", async () => {
    await expect(lecteurMetricool(cx, marque, vi.fn(async () => rep({}, 429)) as any).mediasRecents("", new Date(0), "")).rejects.toMatchObject({ kind: "limite" });
    await expect(lecteurMetricool(cx, marque, vi.fn(async () => rep({}, 401)) as any).mediasRecents("", new Date(0), "")).rejects.toBeInstanceOf(IgErreur);
    expect(lecteurMetricool(cx, marque, f as any).capacites.masquer).toBe(false);
  });
});

describe("ecrivainMetricool", () => {
  afterEach(() => { delete process.env.COMMUNAUTE_ENVOI_ESSAI; });
  it("réponse à un commentaire : POST post-comments sur le commentaire racine", async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => rep({ data: "r9" }));
    const e = ecrivainMetricool(cx, marque, f as any);
    expect(await e.repondre({ type: "reponse_commentaire", externalId: "c2", parentExternalId: "c1" } as any, "Merci !")).toEqual({ id: "r9" });
    const [url, init] = f.mock.calls[0];
    expect(url).toContain("/v2/inbox/post-comments?");
    expect(url).toContain("blogId=6238443");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({ provider: "INSTAGRAM", objectId: "c1", text: "Merci !" });
  });
  it("message privé : POST conversations avec la conversation et le destinataire", async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => rep({ data: "mm1" }));
    await ecrivainMetricool(cx, marque, f as any).envoyerPrive({ conversationId: "conv1", auteurId: "2032" } as any, "Oui !");
    expect(JSON.parse(String(f.mock.calls[0][1].body))).toEqual({ provider: "INSTAGRAM", conversationId: "conv1", recipient: "2032", text: "Oui !" });
  });
  it("supprimer une réponse : DELETE avec commentId", async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => rep({ data: "ok" }));
    await ecrivainMetricool(cx, marque, f as any).supprimer("r9");
    expect(f.mock.calls[0][0]).toContain("commentId=r9");
    expect(f.mock.calls[0][1].method).toBe("DELETE");
  });
  it("erreur 400 → IgErreur autre (l'appelant passe en « à vérifier »)", async () => {
    const f = vi.fn(async () => rep({ title: "Bad" }, 400));
    await expect(ecrivainMetricool(cx, marque, f as any).repondre({ type: "commentaire", externalId: "c1" } as any, "x")).rejects.toMatchObject({ kind: "autre" });
  });
});

describe("choisirMarque", () => {
  const marques = [{ blogId: "1", nom: "jeanne__md", projectId: 16 }, { blogId: "2", nom: "Agence JMD", projectId: 15 }, { blogId: "3", nom: "Encore Merci", projectId: 18 }];
  it("par identifiant Instagram d'abord, puis par projet", () => {
    expect(choisirMarque(marques, new Map([["1", "17841456227643612"]]), { accountId: "17841456227643612", projectId: null })?.blogId).toBe("1");
    expect(choisirMarque(marques, new Map(), { accountId: "x", projectId: 18 })?.blogId).toBe("3");
    expect(choisirMarque(marques, new Map(), { accountId: "x", projectId: null })).toBeNull();
  });
  it("une marque déjà prise par un autre identifiant n'est pas choisie par projet", () => {
    expect(choisirMarque(marques, new Map([["3", "autre"]]), { accountId: "x", projectId: 18 })).toBeNull();
  });
});

describe("page LinkedIn (provider LINKEDIN)", () => {
  const filLi = {
    id: "urn:li:ugcPost:1_urn:li:comment:9", self: "urn:li:organization:839", provider: "LINKEDIN", lastUpdateTime: "2026-12-04T15:05:08+0100",
    participants: [{ id: "urn:li:organization:839", name: "Agence JMD" }],
    root: { element: { id: "urn:li:ugcPost:1", link: "https://www.linkedin.com/feed/update/urn:li:ugcPost:1", text: "Le post" }, id: "urn:li:ugcPost:1_urn:li:comment:9", creationDate: "2026-12-04T15:05:08+0100", owner: "Camille Durand", text: "Super analyse", comments: [] },
  };
  it("lit les commentaires LinkedIn ; pas de messages privés, jamais appelés", async () => {
    const f = vi.fn(async (url: string) => rep({ data: url.includes("post-comments") ? [filLi] : [] }));
    const l = lecteurMetricool(cx, marque, f as any, "LINKEDIN");
    expect(l.capacites).toEqual({ commentaires: true, messages: false, masquer: false });
    expect(await l.conversationsDepuis(new Date(0), "")).toEqual([]);
    const medias = await l.mediasRecents("", new Date(0), "");
    expect(medias[0]).toMatchObject({ id: "urn:li:ugcPost:1", caption: "Le post" });
    expect((await l.commentairesDe("urn:li:ugcPost:1", ""))[0]).toMatchObject({ auteurHandle: "Camille Durand", texte: "Super analyse" });
    expect(f.mock.calls.every((c) => String(c[0]).includes("provider=LINKEDIN") && String(c[0]).includes("post-comments"))).toBe(true);
    expect(l.selfId()).toBe("urn:li:organization:839");
  });
  it("répond sur LinkedIn avec le provider LINKEDIN", async () => {
    const f = vi.fn(async (_u: string, _i: RequestInit) => rep({ data: "c-li" }));
    await ecrivainMetricool(cx, marque, f as any, "LINKEDIN").repondre({ type: "commentaire", externalId: "urn:li:ugcPost:1_urn:li:comment:9", parentExternalId: null } as any, "Merci Camille !");
    expect(JSON.parse(String(f.mock.calls[0][1].body))).toEqual({ provider: "LINKEDIN", objectId: "urn:li:ugcPost:1_urn:li:comment:9", text: "Merci Camille !" });
  });
});
