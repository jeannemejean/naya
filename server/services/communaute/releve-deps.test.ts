import { describe, expect, it, vi } from "vitest";

vi.mock("../../db", () => {
  const ligne = { id: 6, userId: "u", projectId: 15, platform: "instagram", accountId: "ig6", accountName: "agencejmd",
    accessToken: "chiffre:abc", expiresAt: null, isActive: true, permissions: ["instagram_business_manage_comments"] };
  const chaine: any = { from: () => chaine, where: () => Promise.resolve([ligne, { ...ligne, id: 7, accessToken: "illisible" }]) };
  return { db: { select: () => chaine } };
});
vi.mock("../token-crypto", () => ({ decryptToken: (t: string) => { if (t === "illisible") throw new Error("bad decrypt"); return t.replace("chiffre:", "clair:"); } }));

const { comptesInstagram } = await import("./releve-deps");

describe("comptesInstagram", () => {
  it("rend le jeton déchiffré (les jetons sont chiffrés en base)", async () => {
    const comptes = await comptesInstagram("u");
    // Un jeton indéchiffrable écarte ce compte, sans faire tomber les autres.
    expect(comptes.map((x) => x.id)).toEqual([6]);
    const [c] = comptes;
    expect(c.accessToken).toBe("clair:abc");
    expect(c).toMatchObject({ id: 6, accountId: "ig6", permissions: ["instagram_business_manage_comments"] });
  });
});
