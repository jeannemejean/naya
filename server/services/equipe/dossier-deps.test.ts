// « Cuisiner et filmer » ne se lit que dans le dossier de son projet ; les autres moments perso, sans
// projet, dans aucun.
import { describe, it, expect, vi } from "vitest";
import { PgDialect } from "drizzle-orm/pg-core";
import { tasks } from "@shared/schema";
import { requete } from "../vie-perso/fausse-base.test-utils";

const lignes = [
  { id: 1, titre: "Gyoza maison", projectId: 7, le: new Date("2026-12-27T12:00:00Z") },
  { id: 2, titre: "Voir du monde", projectId: null, le: new Date("2026-12-27T18:00:00Z") },
];
const duProjet = (condition: unknown) => {
  const { sql, params } = new PgDialect().sqlToQuery(condition as any);
  const m = sql.match(/"tasks"\."project_id" = \$(\d+)/);
  return m ? lignes.filter((l) => l.projectId === params[Number(m[1]) - 1]) : lignes;
};
vi.mock("../../db", () => ({ db: { select: (c: any) => requete((t, cond) => (t === tasks && c?.le ? duProjet(cond) : [])) } }));
vi.mock("../strategie/garde", () => ({ objectifsPortes: async () => new Set() }));
const { chargerDossier } = await import("./dossier-deps");

const faites = async (projet: number) => (await chargerDossier("u", projet, new Date("2026-12-30T08:00:00Z"))).faites.map((f) => f.titre);

describe("le dossier du projet et la vie perso", () => {
  it("le projet de cuisine voit sa recette faite, un autre projet non", async () => {
    expect(await faites(7)).toEqual(["Gyoza maison"]);
    expect(await faites(8)).toEqual([]);
  });
});
