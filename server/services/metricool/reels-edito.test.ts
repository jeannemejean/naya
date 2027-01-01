import { describe, expect, it } from "vitest";
import { sansReelsEdito } from "./client";
import { releveDuProjet } from "./releve";

const posts = [
  { id: "1", reseau: "instagram", prevuLe: "2027-01-04T16:00:00.000Z", publie: true, texte: "Post" },
  { id: "2", reseau: "instagram", prevuLe: "2027-01-04T18:00:00.000Z", publie: true, texte: "Reel" },
  { id: "3", uuid: "u", reseau: "instagram", prevuLe: "2027-01-04T20:00:00.000Z", publie: true, texte: "Reel modifié" },
];
const refs = new Set(["2:instagram", "uuid:u"]);

describe("les Reels de L'édito dans les lectures de Metricool", () => {
  it("retirés par leur référence, ou par leur uuid quand l'id a changé", () => {
    expect(sansReelsEdito(posts, refs).map((p) => p.id)).toEqual(["1"]);
    expect(sansReelsEdito(posts, new Set())).toBe(posts);
  });
  it("le relevé de régularité ne les compte pas", async () => {
    const deps = {
      connexion: async () => ({ jeton: "j", mcUserId: "1", marques: [{ blogId: "1", nom: "A", projectId: 15 }] }),
      posts: async () => ({ ok: true as const, posts }), stats: async () => ({ ok: true as const, posts: [] }),
    };
    const le = new Date("2027-01-05T10:00:00Z");
    const avec = await releveDuProjet("u1", 15, le, { ...deps, reelsEdito: async () => refs } as any, { cache: false });
    const sans = await releveDuProjet("u1", 15, le, deps as any, { cache: false });
    expect([avec!.publiesParSemaine, sans!.publiesParSemaine]).toEqual([0.3, 0.8]);
  });
});
