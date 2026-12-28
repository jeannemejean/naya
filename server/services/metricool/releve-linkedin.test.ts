import { describe, expect, it, vi } from "vitest";
import { linkedinDuProjet, type DepsLinkedin } from "./releve-linkedin";

const T = new Date("2026-12-28T10:00:00Z");
const apres = (min: number) => new Date(T.getTime() + min * 60_000);
const stat = { id: "a", publieLe: "2026-12-09T08:00:00.000Z", texte: "x", url: null, vues: 268, personnes: 202, reactions: null, commentaires: null, partages: null };
const cx = { jeton: "j", mcUserId: "1", marques: [{ blogId: "7", nom: "JMD", projectId: 15 }, { blogId: "8", nom: "Autre", projectId: 15 }, { blogId: "9", nom: "Jeanne", projectId: 16 }] };
const deps = (o: Partial<DepsLinkedin> = {}): DepsLinkedin => ({
  connexion: vi.fn(async () => cx), stats: vi.fn(async () => ({ ok: true as const, posts: [stat] })), ...o,
});
const lire = (d: DepsLinkedin, projet = 16) => linkedinDuProjet("u", projet, T, d, { cache: false });

describe("linkedinDuProjet", () => {
  it("les 180 derniers jours de la marque reliée au projet", async () => {
    const d = deps();
    expect(await lire(d)).toEqual([{ blogId: "9", nom: "Jeanne", statut: "ok", posts: [stat] }]);
    expect(d.stats).toHaveBeenCalledWith({ jeton: "j", mcUserId: "1", blogId: "9" }, new Date("2026-07-01T10:00:00Z"), T);
  });
  it("sans connexion ou sans marque reliée : null", async () => {
    expect(await lire(deps({ connexion: vi.fn(async () => null) }))).toBeNull();
    expect(await lire(deps(), 99)).toBeNull();
  });
  it("refusé ou indisponible : pas de LinkedIn pour ce compte ; en panne : illisible, sans cacher l'autre compte", async () => {
    const d = deps({ stats: vi.fn(async (c) => (c.blogId === "7" ? { ok: false as const, raison: "erreur" as const } : { ok: true as const, posts: [stat] })) });
    expect((await lire(d, 15))!.map((c) => c.statut)).toEqual(["illisible", "ok"]);
    expect((await lire(deps({ stats: vi.fn(async () => ({ ok: false as const, raison: "refuse" as const })) })))![0]).toMatchObject({ statut: "absent", posts: [] });
    expect((await lire(deps({ stats: vi.fn(async () => ({ ok: false as const, raison: "indisponible" as const })) })))![0].statut).toBe("absent");
    expect((await lire(deps({ stats: vi.fn(async () => { throw new Error("x"); }) })))![0].statut).toBe("illisible");
  });
  it("cache : 20 minutes quand tout est lu, 2 minutes après une panne", async () => {
    const panne = deps({ stats: vi.fn(async () => ({ ok: false as const, raison: "erreur" as const })) });
    await linkedinDuProjet("cache", 16, T, panne);
    const bon = deps();
    expect((await linkedinDuProjet("cache", 16, apres(1), bon))![0].statut).toBe("illisible");
    expect((await linkedinDuProjet("cache", 16, apres(3), bon))![0].statut).toBe("ok");
    await linkedinDuProjet("cache", 16, apres(22), bon);
    expect(bon.stats).toHaveBeenCalledTimes(1);
    await linkedinDuProjet("cache", 16, apres(24), bon);
    expect(bon.stats).toHaveBeenCalledTimes(2);
  });
});
