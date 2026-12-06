import { afterEach, describe, expect, it, vi } from "vitest";
import {
  IgErreur, commentairesDe, ecritureIg, envoyerMessagePrive, masquerCommentaire, mediasRecents, messagesDe,
  repondreCommentaire, supprimerCommentaire, usageDe,
} from "./instagram";

const rep = (corps: unknown, statut = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(corps), { status: statut, headers });

describe("lecture", () => {
  it("mediasRecents : pagination arrêtée au premier média plus ancien que depuis", async () => {
    const appels: string[] = [];
    const f = vi.fn(async (url: string) => {
      appels.push(url);
      if (appels.length === 1) return rep({
        data: [
          { id: "m1", timestamp: "2026-12-05T10:00:00+0000", caption: "Hello", permalink: "p1", thumbnail_url: null, media_url: "u1" },
          { id: "m2", timestamp: "2026-12-01T10:00:00+0000", caption: null, permalink: "p2" },
        ],
        paging: { next: "https://graph.instagram.com/v23.0/next1" },
      });
      return rep({ data: [{ id: "m3", timestamp: "2026-10-01T10:00:00+0000", permalink: "p3" }], paging: { next: "https://graph.instagram.com/v23.0/next2" } });
    });
    const medias = await mediasRecents("ig1", new Date("2026-11-06T00:00:00Z"), "tok", f as any);
    expect(medias.map((m) => m.id)).toEqual(["m1", "m2"]);
    expect(medias[0]).toMatchObject({ caption: "Hello", permalink: "p1", thumbnail: "u1" });
    expect(appels).toHaveLength(2);
    expect(appels[0]).toContain("https://graph.instagram.com/v23.0/ig1/media?");
    expect(appels[0]).toContain("access_token=tok");
  });

  it("commentairesDe : réponses aplaties avec parentId", async () => {
    const f = vi.fn(async () => rep({
      data: [{
        id: "c1", text: "Bravo", timestamp: "2026-12-05T10:00:00+0000", from: { id: "u9", username: "lea" },
        replies: { data: [{ id: "c2", text: "Merci !", timestamp: "2026-12-05T11:00:00+0000", from: { id: "own", username: "agencejmd" } }] },
      }],
    }));
    const c = await commentairesDe("m1", "tok", f as any);
    expect(c).toEqual([
      { id: "c1", texte: "Bravo", recuLe: "2026-12-05T10:00:00+0000", auteurId: "u9", auteurHandle: "lea", parentId: null },
      { id: "c2", texte: "Merci !", recuLe: "2026-12-05T11:00:00+0000", auteurId: "own", auteurHandle: "agencejmd", parentId: "c1" },
    ]);
  });

  it("messagesDe : messages d'une conversation", async () => {
    const f = vi.fn(async () => rep({ messages: { data: [{ id: "x1", message: "Salut", created_time: "2026-12-05T10:00:00+0000", from: { id: "u9", username: "lea" } }] } }));
    expect(await messagesDe("conv1", "tok", f as any)).toEqual([
      { id: "x1", texte: "Salut", recuLe: "2026-12-05T10:00:00+0000", auteurId: "u9", auteurHandle: "lea", auteurNom: null },
    ]);
  });
});

describe("erreurs et usage", () => {
  it("usageDe lit le max des pourcentages", () => {
    const h = new Headers({ "X-Business-Use-Case-Usage": JSON.stringify({ "123": [{ call_count: 85, total_time: 10, total_cputime: 3 }] }) });
    expect(usageDe(h)).toBe(85);
    expect(usageDe(new Headers({ "X-App-Usage": JSON.stringify({ call_count: 12, total_time: 40 }) }))).toBe(40);
    expect(usageDe(new Headers())).toBe(0);
  });
  it("code 4 → limite ; 190 → permission ; hors fenêtre → fenetre", async () => {
    const f4 = vi.fn(async () => rep({ error: { code: 4, message: "too many" } }, 400));
    await expect(commentairesDe("m1", "tok", f4 as any)).rejects.toMatchObject({ kind: "limite" });
    const f190 = vi.fn(async () => rep({ error: { code: 190, message: "expired" } }, 400));
    await expect(commentairesDe("m1", "tok", f190 as any)).rejects.toBeInstanceOf(IgErreur);
    await expect(commentairesDe("m1", "tok", f190 as any)).rejects.toMatchObject({ kind: "permission" });
    const ff = vi.fn(async () => rep({ error: { code: 10, error_subcode: 2018278, message: "outside of allowed window" } }, 400));
    await expect(envoyerMessagePrive("ig1", "u9", "hey", "tok", ff as any)).rejects.toMatchObject({ kind: "fenetre" });
  });
});

describe("écriture", () => {
  afterEach(() => { delete process.env.COMMUNAUTE_ENVOI_ESSAI; });
  it("repondreCommentaire : POST …/c1/replies avec message", async () => {
    const f = vi.fn(async (_url: string, _init: RequestInit) => rep({ id: "r1" }));
    expect(await repondreCommentaire("c1", "Merci !", "tok", f as any)).toEqual({ id: "r1" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://graph.instagram.com/v23.0/c1/replies");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toMatchObject({ message: "Merci !", access_token: "tok" });
  });
  it("envoyerMessagePrive : recipient et message.text", async () => {
    const f = vi.fn(async (_url: string, _init: RequestInit) => rep({ message_id: "mm1" }));
    expect(await envoyerMessagePrive("ig1", "u9", "Coucou", "tok", f as any)).toEqual({ id: "mm1" });
    expect(f.mock.calls[0][0]).toBe("https://graph.instagram.com/v23.0/ig1/messages");
    expect(JSON.parse(String(f.mock.calls[0][1].body))).toMatchObject({ recipient: { id: "u9" }, message: { text: "Coucou" } });
  });
  it("masquer et supprimer", async () => {
    const f = vi.fn(async (_url: string, _init: RequestInit) => rep({ success: true }));
    await masquerCommentaire("c1", true, "tok", f as any);
    expect(JSON.parse(String(f.mock.calls[0][1].body))).toMatchObject({ hide: true });
    await supprimerCommentaire("c1", "tok", f as any);
    expect(f.mock.calls[1][1].method).toBe("DELETE");
    expect(f.mock.calls[1][0]).toContain("/c1?access_token=tok");
  });
  it("ecritureIg sous COMMUNAUTE_ENVOI_ESSAI=1 n'appelle pas f", async () => {
    process.env.COMMUNAUTE_ENVOI_ESSAI = "1";
    const f = vi.fn(async () => ({ id: "vrai" }));
    expect(await ecritureIg(f, { id: "essai" })).toEqual({ id: "essai" });
    expect(f).not.toHaveBeenCalled();
    delete process.env.COMMUNAUTE_ENVOI_ESSAI;
    expect(await ecritureIg(f, { id: "essai" })).toEqual({ id: "vrai" });
  });
});
