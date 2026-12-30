// Fausse base pour les tests des lecteurs de tâches faites : elle applique le filtre sur la source
// tel que SQL le lirait (un `<>` seul écarte aussi les tâches sans source).
import { PgDialect } from "drizzle-orm/pg-core";

export function sansViePerso<T extends { source?: string | null }>(condition: unknown, lignes: T[]): T[] {
  const { sql, params } = new PgDialect().sqlToQuery(condition as any);
  const exclu = sql.match(/"tasks"\."source" <> \$(\d+)/);
  if (!exclu) return lignes;
  const garde = sql.includes('"tasks"."source" is null');
  return lignes.filter((l) => (l.source == null ? garde : l.source !== params[Number(exclu[1]) - 1]));
}

/** Une requête Drizzle factice : chaînable, et attendue comme une promesse. */
export function requete(lire: (table: unknown, condition: unknown) => unknown[]) {
  let table: unknown, condition: unknown;
  const q: any = {
    from: (t: unknown) => { table = t; return q; },
    where: (c: unknown) => { condition = c; return q; },
    orderBy: () => q, limit: () => q, groupBy: () => q, innerJoin: () => q,
    then: (ok: any, ko: any) => Promise.resolve().then(() => lire(table, condition)).then(ok, ko),
  };
  return q;
}
