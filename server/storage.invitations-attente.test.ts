// Invitations LinkedIn en attente : qui relire en premier. Base simulée : on lit le SQL généré.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ appels: [] as any[] }));
vi.mock("./db", () => {
  const chaine = () => {
    const appel: any = { orderBy: [] };
    h.appels.push(appel);
    const suite: any = {
      from: () => suite,
      innerJoin: () => suite,
      where: (w: any) => { appel.where = w; return suite; },
      orderBy: (...o: any[]) => { appel.orderBy = o; return suite; },
      limit: (n: number) => { appel.limit = n; return suite; },
      then: (ok: any, ko: any) => Promise.resolve([]).then(ok, ko),
    };
    return suite;
  };
  return { db: { select: () => chaine() }, pool: { query: vi.fn(), on: vi.fn() } };
});

const { storage } = await import("./storage");
const q = (w: any) => new PgDialect().sqlToQuery(w);
beforeEach(() => { h.appels = []; });

describe("storage.getLeadsAwaitingInvite", () => {
  // 14 déc. 2026 : sans ordre ni mémoire, la base rendait toujours le même prospect en tête ;
  // il était relu tous les quarts d'heure et les autres ne l'étaient jamais.
  it("le prospect consulté il y a le plus longtemps passe en premier", async () => {
    await storage.getLeadsAwaitingInvite(200, new Date("2026-12-14T09:00:00Z"));
    expect(h.appels[0].orderBy).toHaveLength(1);
    const { sql } = q(h.appels[0].orderBy[0]);
    expect(sql).toMatch(/max\("linkedin_send_attempts"\."attempted_at"\)/);
    expect(sql).toMatch(/"linkedin_send_attempts"\."lead_id" = "leads"\."id"/);
    expect(h.appels[0].limit).toBe(200);
  });

  it("un prospect consulté ou contacté depuis l'instant donné n'est pas rendu", async () => {
    await storage.getLeadsAwaitingInvite(200, new Date("2026-12-14T09:00:00Z"));
    const { sql, params } = q(h.appels[0].where);
    expect(sql).toMatch(/coalesce\(\(select max\("linkedin_send_attempts"\."attempted_at"\).*\), "lead_sequence_state"\."last_step_sent_at"\) < \$\d+/s);
    expect(params).toContain("2026-12-14T09:00:00.000Z");
  });
});
