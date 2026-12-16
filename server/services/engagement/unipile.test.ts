import { describe, expect, it, vi } from "vitest";
import { BudgetEpuise, LecteurUnipile, lireAbonnes, lireCommentaires, lirePosts, lireReactions } from "./unipile";

const reactions = {
  object: "PostReactionList",
  items: [
    { value: "LIKE", author: { id: "P1", type: "INDIVIDUAL", name: "Ana", headline: "Fondatrice", profile_url: "https://linkedin.com/in/ana", network_distance: "FIRST_DEGREE" } },
    { value: "LIKE", author: { id: "C1", type: "COMPANY", name: "Maison", headline: null, profile_url: null, network_distance: "OUT_OF_NETWORK" } },
  ],
  paging: { cursor: "abc", start: 0, page_count: 2, total_count: 4 },
};

const json = (corps: unknown, status = 200) => Promise.resolve(new Response(JSON.stringify(corps), { status }));

describe("lecteurs purs", () => {
  it("réaction : nom, titre, profil, entreprise, 1er degré", () => {
    const { personnes } = lireReactions(reactions);
    expect(personnes[0]).toEqual({ providerId: "P1", nom: "Ana", titre: "Fondatrice", profilUrl: "https://linkedin.com/in/ana", entreprise: false, relationDirecte: true });
    expect(personnes[1].entreprise).toBe(true);
    expect(personnes[1].relationDirecte).toBe(false);
  });
  it("curseur de pagination lu", () => {
    expect(lireReactions(reactions).curseur).toBe("abc");
    expect(lireAbonnes({ items: [], cursor: "z" }).curseur).toBe("z");
    expect(lireReactions({ items: [], paging: { cursor: null } }).curseur).toBeNull();
  });
  it("commentaire : l'auteur est un nom, le détail porte l'identité", () => {
    const { personnes } = lireCommentaires({ items: [{ author: "Bea", author_details: { id: "P2", is_company: false, headline: "CEO", profile_url: "u", network_distance: "SECOND_DEGREE" }, text: "x" }], cursor: null });
    expect(personnes).toEqual([{ providerId: "P2", nom: "Bea", titre: "CEO", profilUrl: "u", entreprise: false, relationDirecte: false }]);
  });
  it("abonné : jamais une relation directe connue", () => {
    const { personnes } = lireAbonnes({ items: [{ id: "P3", name: "Cleo", headline: "DA", profile_url: "v" }], cursor: null });
    expect(personnes[0]).toMatchObject({ providerId: "P3", nom: "Cleo", relationDirecte: false, entreprise: false });
  });
  it("posts : social_id, texte, date", () => {
    expect(lirePosts({ items: [{ social_id: "urn:li:activity:1", text: "Bonjour", parsed_datetime: "2026-12-01T10:00:00.000Z" }, { text: "sans id" }] }))
      .toEqual([{ socialId: "urn:li:activity:1", texte: "Bonjour", publieLe: "2026-12-01T10:00:00.000Z" }]);
  });
});

describe("LecteurUnipile", () => {
  const base = (f: any, budget = 10) => {
    const dormir = vi.fn(async () => {});
    return { lecteur: new LecteurUnipile({ accountId: "A", budget, pauseMs: 1500, f, dormir, dsn: "https://x", headers: () => ({}) }), dormir };
  };
  it("le budget s'épuise : BudgetEpuise et aucune requête de plus", async () => {
    const f = vi.fn(() => json({ items: [], paging: {} }));
    const { lecteur } = base(f, 2);
    await lecteur.reactions("s1");
    await lecteur.reactions("s2");
    await expect(lecteur.reactions("s3")).rejects.toBeInstanceOf(BudgetEpuise);
    expect(f).toHaveBeenCalledTimes(2);
    expect(lecteur.lectures).toBe(2);
  });
  it("pause entre deux requêtes", async () => {
    const { lecteur, dormir } = base(vi.fn(() => json({ items: [] })));
    await lecteur.abonnes();
    expect(dormir).not.toHaveBeenCalled();
    await lecteur.reactions("s");
    expect(dormir).toHaveBeenCalledWith(1500);
  });
  it("429 : l'erreur porte le statut", async () => {
    const { lecteur } = base(vi.fn(() => json({ type: "errors/too_many_requests" }, 429)));
    await expect(lecteur.reactions("s")).rejects.toMatchObject({ status: 429 });
  });
  it("pagination : suit le curseur, au plus 3 pages", async () => {
    const f = vi.fn(() => json({ items: [{ id: "P", name: "n" }], cursor: "c" }));
    const { lecteur } = base(f);
    const r = await lecteur.abonnes();
    expect(f).toHaveBeenCalledTimes(3);
    expect(r).toHaveLength(3);
  });
  // Les lectures ont été vérifiées par pages de 10 (8 déc.) ; le relevé en demandait 100, jamais
  // essayé, et un 400 arrêtait tout, chaque matin.
  it("page de 100 refusée (400) : relue par pages de 10, une seule fois par type de lecture", async () => {
    const limites: string[] = [];
    const f = vi.fn((url: string) => {
      const l = new URL(url).searchParams.get("limit")!;
      limites.push(l);
      return l === "100" ? json({ type: "errors/invalid_parameters" }, 400) : json({ items: [{ id: "P", name: "n" }], cursor: null });
    });
    const { lecteur } = base(f);
    expect(await lecteur.abonnes()).toHaveLength(1);
    await lecteur.reactions("s1");
    await lecteur.reactions("s2");
    expect(limites).toEqual(["100", "10", "100", "10", "10"]);
  });
  it("page suivante refusée (400) : ce qui est déjà lu est gardé", async () => {
    const f = vi.fn((url: string) => (new URL(url).searchParams.get("cursor") ? json({ type: "errors/invalid_parameters" }, 400) : json({ items: [{ id: "P", name: "n" }], cursor: "c" })));
    const { lecteur } = base(f);
    expect(await lecteur.abonnes()).toHaveLength(1);
    expect(f).toHaveBeenCalledTimes(2);
  });
  it("400 qui persiste, ou signal de restriction : l'erreur remonte, sans insister", async () => {
    const f = vi.fn(() => json({ type: "errors/invalid_parameters" }, 400));
    await expect(base(f).lecteur.abonnes()).rejects.toMatchObject({ status: 400 });
    expect(f).toHaveBeenCalledTimes(2);
    const g = vi.fn(() => json({ type: "errors/checkpoint" }, 400));
    await expect(base(g).lecteur.abonnes()).rejects.toMatchObject({ status: 400 });
    expect(g).toHaveBeenCalledTimes(1);
  });
  it("posts : s'arrête aux posts plus anciens que la limite", async () => {
    const f = vi.fn(() => json({ items: [{ social_id: "a", text: "", parsed_datetime: "2026-12-07T00:00:00Z" }, { social_id: "b", text: "", parsed_datetime: "2026-11-01T00:00:00Z" }], cursor: "c" }));
    const { lecteur } = base(f);
    const r = await lecteur.posts("me", new Date("2026-11-24T00:00:00Z"));
    expect(r.map((p) => p.socialId)).toEqual(["a"]);
    expect(f).toHaveBeenCalledTimes(1);
  });
  it("URN d'un post de page → social_id", async () => {
    const { lecteur } = base(vi.fn(() => json({ social_id: "urn:li:ugcPost:9" })));
    expect(await lecteur.socialIdDe("urn:li:ugcPost:9")).toBe("urn:li:ugcPost:9");
  });
});
