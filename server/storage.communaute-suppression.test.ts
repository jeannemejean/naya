// Suppression d'un compte social : ses messages et réglages Communauté partent avec lui (plus de
// clé étrangère depuis 0067). Base simulée : on lit les tables visées, aucune connexion.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { getTableName } from "drizzle-orm";

const h = vi.hoisted(() => ({ supprimees: [] as string[], selects: [] as any[][] }));
vi.mock("./db", () => {
  const ex: any = {
    update: () => ({ set: () => ({ where: async () => ({}) }) }),
    delete: (t: any) => ({ where: async () => { h.supprimees.push(getTableName(t)); return { rowCount: 1 }; } }),
    select: () => {
      const suite: any = { from: () => suite, where: () => Promise.resolve(h.selects.shift() ?? []) };
      return suite;
    },
  };
  return { db: { ...ex, transaction: async (fn: any) => fn(ex) }, pool: { query: vi.fn(), on: vi.fn() } };
});

const { storage } = await import("./storage");
beforeEach(() => { h.supprimees = []; h.selects = []; });

describe("suppression d'un compte social et Communauté", () => {
  it("deleteSocialAccount : messages et réglages Communauté supprimés avec le compte", async () => {
    h.selects.push([{ id: 6 }]);
    await storage.deleteSocialAccount(6, "u1");
    expect(h.supprimees).toEqual(expect.arrayContaining(["messages_communaute", "reglages_communaute", "social_accounts"]));
  });
  it("compte d'une autre utilisatrice : rien de la Communauté n'est touché", async () => {
    h.selects.push([]);
    await storage.deleteSocialAccount(6, "autre");
    expect(h.supprimees).not.toContain("messages_communaute");
  });
  it("demande de suppression Meta (platformUserId) : idem pour chaque compte visé", async () => {
    h.selects.push([{ id: 6 }, { id: 7 }]);
    await storage.deleteSocialAccountsByPlatformUserId("ig-123");
    expect(h.supprimees).toEqual(expect.arrayContaining(["messages_communaute", "reglages_communaute", "social_accounts"]));
  });
});
