import { describe, expect, it } from "vitest";
import { trierPourRegenerer, postTravaille, type PostLu } from "./regenerer";

const piece = (angle: string, o: Record<string, unknown> = {}) => ({ angle, copyDirections: `consigne ${angle}`, platform: "instagram", format: "Carousel", pillar: "métier", goal: `but ${angle}`, ...o });
const brut = (id: number, angle: string, o: Partial<PostLu> = {}): PostLu => ({
  id, title: angle, body: `consigne ${angle}`, platform: "instagram", postFormat: "carousel", pillar: "métier", goal: `but ${angle}`,
  contentStatus: "idea", postStatus: "pending", publishedAt: null, scheduledFor: new Date("2026-12-20T10:00:00Z"), autoPost: false,
  mediaUrl: null, mediaIds: [], couvertureUrl: null, premierCommentaire: null, script: null, consigne: null, origine: null, sourceTaskId: null, sourceId: null, ...o,
});
const trier = (plan: any[], posts: PostLu[], touches: number[] = []) =>
  trierPourRegenerer({ plan, posts, touches: new Set(touches), aujourdhui: new Date("2026-12-16T23:00:00Z") });

describe("régénérer le calendrier : ce qui est replacé, ce qui reste", () => {
  it("une idée brute identique au plan est replacée ; son sujet reste à créer", () => {
    const t = trier([piece("a"), piece("b")], [brut(1, "a")]);
    expect(t.remplaces).toEqual([1]);
    expect(t.gardes).toEqual([]);
    expect(t.portees.size).toBe(0);
  });

  it("tout signe de travail garde le post, et son sujet n'est pas recréé", () => {
    const signes: Array<[string, Partial<PostLu>]> = [
      ["texte rédigé", { contentStatus: "draft" }], ["validé", { contentStatus: "ready" }], ["programmé", { autoPost: true }],
      ["visuel", { mediaUrl: "https://x/y.png" }], ["visuels", { mediaIds: [4] }], ["couverture", { couvertureUrl: "https://x/c.png" }],
      ["script", { script: "Bonjour" }], ["premier commentaire", { premierCommentaire: "le lien" }], ["en cours de rédaction", { consigne: "x" }],
      ["proposé par Naya hors plan", { origine: "presence" }], ["issu d'une tâche", { sourceTaskId: 3 }],
      ["publié", { publishedAt: new Date(), contentStatus: "published" }], ["en train de partir", { postStatus: "posting" }],
    ];
    for (const [nom, o] of signes) {
      const t = trier([piece("a")], [brut(1, "a", o)]);
      expect(t.remplaces, nom).toEqual([]);
      expect([...t.portees.keys()], nom).toEqual([0]);
    }
    // L'historique ou une étape faite suffisent (date déplacée, note…).
    expect(trier([piece("a")], [brut(1, "a")], [1])).toMatchObject({ remplaces: [], gardes: [1] });
  });

  it("un texte retouché sans autre trace n'est jamais replacé : il n'est plus identique au plan", () => {
    const t = trier([piece("a")], [brut(1, "a", { body: "MON TEXTE" })]);
    expect(t).toMatchObject({ remplaces: [], perimes: [], gardes: [1] });
    expect([...t.portees.keys()]).toEqual([0]);
  });

  it("titre réécrit : le sujet est reconnu par ses autres traits, sans prendre celui d'une idée brute", () => {
    const t = trier([piece("a"), piece("b")], [brut(2, "b"), brut(1, "Mon titre à moi", { body: "x", contentStatus: "draft", goal: "but a" })]);
    expect(t.remplaces).toEqual([2]);
    expect([...t.portees.keys()]).toEqual([0]);
  });

  it("une idée brute sortie du plan va à la corbeille si son jour est passé, sinon elle reste", () => {
    const t = trier([], [brut(1, "vieux", { scheduledFor: new Date("2026-12-01T10:00:00Z") }), brut(2, "à venir")]);
    expect(t).toMatchObject({ remplaces: [], perimes: [1], gardes: [2] });
  });

  it("déclinaisons : elles suivent leur source ; une déclinaison travaillée retient sa source", () => {
    const plan = [piece("a"), piece("b")];
    const t = trier(plan, [brut(1, "a"), brut(11, "a", { sourceId: 1, platform: "linkedin" }), brut(2, "b"), brut(12, "b", { sourceId: 2, platform: "linkedin", contentStatus: "draft" })]);
    expect(t.remplaces).toEqual([1, 11]);
    expect(t.gardes).toEqual([2, 12]);
    expect([...t.portees.keys()]).toEqual([1]);
  });

  it("une idée posée par Naya n'est pas « travaillée »", () => expect(postTravaille(brut(1, "a"), new Set())).toBe(false));
});
