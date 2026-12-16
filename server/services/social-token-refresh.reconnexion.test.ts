// L'alerte « Reconnecter … » : une seule à la fois, une par semaine au plus, mais elle revient tant
// que le compte est mort. Base simulée : on lit le SQL généré, aucune connexion.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({
  wheres: [] as any[], lignes: [] as any[],
  storage: { getActiveUserIds: vi.fn(async () => ["u"]), getSocialAccounts: vi.fn(), createTask: vi.fn(async () => ({})), updateSocialAccount: vi.fn() },
}));
vi.mock("../db", () => ({ db: { select: () => ({ from: () => ({ where: async (w: any) => { h.wheres.push(w); return h.lignes; } }) }) }, pool: {} }));
vi.mock("../storage", () => ({ storage: h.storage }));
const { rafraichirJetonsSociaux } = await import("./social-token-refresh");

const MAINTENANT = new Date("2026-12-16T09:00:00Z");
beforeEach(() => {
  vi.clearAllMocks(); h.wheres = []; h.lignes = [];
  h.storage.getSocialAccounts.mockResolvedValue([{ id: 1, platform: "linkedin", accessToken: "t", refreshToken: null, isActive: true, expiresAt: new Date("2026-12-01T00:00:00Z") }]);
});

describe("alerte de reconnexion", () => {
  it("une alerte ouverte la retient ; une alerte rangée sans être faite ne la fait pas taire pour toujours", async () => {
    await rafraichirJetonsSociaux(MAINTENANT);
    const { sql, params } = new PgDialect().sqlToQuery(h.wheres[0]);
    expect(sql).toContain('("tasks"."completed" = $3 and "tasks"."archived_at" is null)');
    expect(sql).toContain('or "tasks"."created_at" >= $4');
    expect(new Date(params[3] as any).toISOString()).toBe("2026-12-09T09:00:00.000Z");
    expect(h.storage.createTask).toHaveBeenCalledWith(expect.objectContaining({ title: "Reconnecter LinkedIn dans Naya", scheduledDate: "2026-12-16" }));
  });
  it("déjà alertée : pas de deuxième tâche", async () => {
    h.lignes = [{ id: 9 }];
    await rafraichirJetonsSociaux(MAINTENANT);
    expect(h.storage.createTask).not.toHaveBeenCalled();
  });
});
