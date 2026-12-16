import { describe, it, expect, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";

const h = vi.hoisted(() => ({ inserts: [] as any[], lignes: [] as any[][] }));
vi.mock("../db", () => {
  const suite = (a: any): any => ({
    values: (v: any) => { a.values = v; return suite(a); }, set: (v: any) => { a.set = v; return suite(a); },
    onConflictDoUpdate: (c: any) => { a.conflit = c; return suite(a); },
    from: () => suite(a), where: () => suite(a), returning: () => suite(a),
    then: (ok: any, ko: any) => Promise.resolve(h.lignes.shift() ?? []).then(ok, ko),
  });
  const neuf = (genre: string) => { const a: any = { genre }; h.inserts.push(a); return suite(a); };
  return { db: { insert: () => neuf("insert"), select: () => neuf("select"), update: () => neuf("update") } };
});

const { conditionReprise, depsPassage, passageUnique, BAIL_MS } = await import("./passage-unique");
import type { DepsPassage } from "./passage-unique";

/** Une « base » partagée par deux serveurs, avec la même règle que conditionReprise. */
function basePartagee(): DepsPassage {
  const l = new Map<string, { debut: Date; succes?: Date; erreur?: Date }>();
  return {
    async reserver(nom, moment, maintenant, bail) {
      const e = l.get(nom);
      if (e) {
        if (moment && e.succes && e.succes >= moment) return "deja_fait";
        const libre = e.debut.getTime() < maintenant.getTime() - bail || (e.succes && e.succes >= e.debut) || (e.erreur && e.erreur >= e.debut);
        if (!libre) return "en_cours";
      }
      l.set(nom, { ...e, debut: maintenant });
      return null;
    },
    async reussir(nom, t) { l.get(nom)!.succes = t; },
    async echouer(nom, t) { l.get(nom)!.erreur = t; },
  };
}
const A_17H = new Date("2026-12-14T17:00:00Z");

describe("passageUnique", () => {
  it("deux serveurs au même moment : un seul passage a lieu", async () => {
    const deps = basePartagee();
    let finir!: () => void;
    const fn = vi.fn(() => new Promise<void>((r) => { finir = r; }));
    const horloge = () => new Date("2026-12-14T17:00:00Z");
    const premier = passageUnique("reprise_soir:u1", A_17H, fn, { deps, horloge });
    await Promise.resolve();
    const second = await passageUnique("reprise_soir:u1", A_17H, fn, { deps, horloge: () => new Date("2026-12-14T17:00:13Z") });
    finir();
    expect((await premier).etat).toBe("fait");
    expect(second.etat).toBe("en_cours");
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("redémarrage le soir après un passage réussi : pas de second passage, mais celui du lendemain a lieu", async () => {
    const deps = basePartagee();
    const fn = vi.fn(async () => {});
    await passageUnique("n", A_17H, fn, { deps, horloge: () => new Date("2026-12-14T17:00:00Z") });
    expect((await passageUnique("n", A_17H, fn, { deps, horloge: () => new Date("2026-12-14T19:44:00Z") })).etat).toBe("deja_fait");
    expect((await passageUnique("n", new Date("2026-12-15T17:00:00Z"), fn, { deps, horloge: () => new Date("2026-12-15T17:00:00Z") })).etat).toBe("fait");
    expect(fn).toHaveBeenCalledTimes(2);
  });

  it("passage en échec : l'erreur remonte, et le passage peut être retenté aussitôt", async () => {
    const deps = basePartagee();
    const horloge = () => new Date("2026-12-14T17:00:05Z");
    await expect(passageUnique("n", A_17H, async () => { throw new Error("base coupée"); }, { deps, horloge })).rejects.toThrow("base coupée");
    expect((await passageUnique("n", A_17H, async () => 3, { deps, horloge }))).toEqual({ etat: "fait", valeur: 3 });
  });

  it("serveur tué en plein passage : refusé pendant le bail, repris après", async () => {
    const deps = basePartagee();
    void passageUnique("n", A_17H, () => new Promise(() => {}), { deps, horloge: () => A_17H });
    await Promise.resolve();
    const fn = vi.fn(async () => {});
    expect((await passageUnique("n", A_17H, fn, { deps, horloge: () => new Date(A_17H.getTime() + 60_000) })).etat).toBe("en_cours");
    expect((await passageUnique("n", A_17H, fn, { deps, horloge: () => new Date(A_17H.getTime() + BAIL_MS + 1) })).etat).toBe("fait");
  });
});

describe("depsPassage : la réservation est atomique en base", () => {
  it("une seule requête INSERT … ON CONFLICT DO UPDATE … WHERE", async () => {
    h.inserts = []; h.lignes = [[{ nom: "n" }]];
    expect(await depsPassage.reserver("n", A_17H, A_17H, BAIL_MS)).toBeNull();
    expect(h.inserts).toHaveLength(1);
    expect(h.inserts[0].values).toEqual({ nom: "n", dernierDebut: A_17H });
    const { sql } = new PgDialect().sqlToQuery(h.inserts[0].conflit.setWhere);
    expect(sql).toBe('(("etat_taches_fond"."dernier_succes" is null or "etat_taches_fond"."dernier_succes" < $1) and '
      + '("etat_taches_fond"."dernier_debut" is null or "etat_taches_fond"."dernier_debut" < $2 or '
      + '"etat_taches_fond"."dernier_succes" >= "etat_taches_fond"."dernier_debut" or '
      + '"etat_taches_fond"."derniere_erreur_at" >= "etat_taches_fond"."dernier_debut"))');
  });

  it("refusée : « déjà fait » si un succès date de ce moment, sinon « en cours »", async () => {
    h.lignes = [[], [{ succes: new Date("2026-12-14T17:02:00Z") }]];
    expect(await depsPassage.reserver("n", A_17H, A_17H, BAIL_MS)).toBe("deja_fait");
    h.lignes = [[], [{ succes: new Date("2026-12-13T17:02:00Z") }]];
    expect(await depsPassage.reserver("n", A_17H, A_17H, BAIL_MS)).toBe("en_cours");
  });

  it("sans moment : seulement « pas deux à la fois »", () => {
    const { sql } = new PgDialect().sqlToQuery(conditionReprise(null, A_17H, BAIL_MS)!);
    expect(sql.startsWith('("etat_taches_fond"."dernier_debut" is null')).toBe(true);
  });
});
