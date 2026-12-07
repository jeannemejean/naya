import { describe, expect, it, vi } from "vitest";
import { metricoolCommunautePour, sourcesMetricool } from "./source";

const SELF_J = "17841456227643612";
const rep = (corps: unknown) => new Response(JSON.stringify(corps), { status: 200 });

describe("source Metricool", () => {
  it("interrupteur : COMMUNAUTE_METRICOOL_USERS ET communauté active", () => {
    const env = { COMMUNAUTE_USERS: "u", FIL_CONDUCTEUR_USERS: "u", COMMUNAUTE_METRICOOL_USERS: "u" };
    expect(metricoolCommunautePour("u", env)).toBe(true);
    expect(metricoolCommunautePour("u", { ...env, COMMUNAUTE_METRICOOL_USERS: "" })).toBe(false);
    expect(metricoolCommunautePour("u", { ...env, COMMUNAUTE_USERS: "" })).toBe(false);
  });

  it("chaque compte Instagram reçoit sa marque (par identifiant, sinon par projet) ; une seule lecture par marque", async () => {
    const f = vi.fn(async (url: string) => {
      const blog = new URL(url).searchParams.get("blogId");
      const self = blog === "1" ? SELF_J : blog === "2" ? "ig-agence" : undefined;
      return rep({ data: self ? [{ id: "x", self, messages: [], participants: [] }] : [] });
    });
    const s = sourcesMetricool({
      lire: async () => ({ jeton: "jt", mcUserId: "9", marques: [
        { blogId: "1", nom: "jeanne__md", projectId: 16 }, { blogId: "2", nom: "Agence JMD", projectId: 15 }, { blogId: "3", nom: "Encore Merci", projectId: 18 },
      ] }),
      f: f as any,
    });
    const compte = (accountId: string, projectId: number | null) => ({ id: 1, userId: "u", projectId, accountId, accountName: "", accessToken: "", permissions: [] });
    expect(await s.lecteurPour(compte(SELF_J, null))).not.toBeNull();
    expect(await s.lecteurPour(compte("ig-encore", 18))).not.toBeNull();
    expect(await s.lecteurPour(compte("inconnu", null))).toBeNull();
    expect(await s.ecrivainPour(compte("ig-agence", 15))).not.toBeNull();
    // 3 marques × 2 lectures (commentaires, conversations), une seule fois.
    expect(f).toHaveBeenCalledTimes(6);
  });

  it("pas de connexion Metricool → aucune source", async () => {
    const s = sourcesMetricool({ lire: async () => null, f: vi.fn() as any });
    expect(await s.lecteurPour({ id: 1, userId: "u", projectId: 15, accountId: "a", accountName: "", accessToken: "", permissions: [] })).toBeNull();
  });

  it("pages LinkedIn : découvertes par marque (organisation seulement), lues et servies en LINKEDIN", async () => {
    const f = vi.fn(async (url: string) => {
      const u = new URL(url);
      const blog = u.searchParams.get("blogId"), prov = u.searchParams.get("provider");
      if (prov === "LINKEDIN") {
        if (blog === "2") return rep({ data: [{ id: "t", self: "urn:li:organization:839", root: { element: { id: "p" }, comments: [] } }] });
        if (blog === "1") return rep({ data: [{ id: "t", self: "urn:li:person:abc", root: { element: { id: "p" }, comments: [] } }] });
        return rep({ data: [] });
      }
      return rep({ data: [] });
    });
    const s = sourcesMetricool({
      lire: async () => ({ jeton: "jt", mcUserId: "9", marques: [{ blogId: "1", nom: "jeanne__md", projectId: 16 }, { blogId: "2", nom: "Agence JMD", projectId: 15 }] }),
      f: f as any,
    });
    expect(await s.pagesLinkedin()).toEqual([{ id: -2, blogId: "2", nom: "Agence JMD", projectId: 15, self: "urn:li:organization:839", nomPage: null }]);
    const page = { id: -2, userId: "u", projectId: 15, accountId: "urn:li:organization:839", accountName: "Agence JMD · LinkedIn", accessToken: "", permissions: [] };
    const l = await s.lecteurPour(page);
    expect(l?.capacites.messages).toBe(false);
    expect(await s.ecrivainPour(page)).not.toBeNull();
    expect(await s.lecteurPour({ ...page, id: -5 })).toBeNull();
  });
});
