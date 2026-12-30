// Le tri ne voit jamais les moments perso, faits ou non.
import { describe, it, expect, vi } from "vitest";
import { requete, sansViePerso } from "../vie-perso/fausse-base.test-utils";

const lignes = [
  { id: 1, title: "Gyoza maison", titre: "Gyoza maison", source: "vie_perso" },
  { id: 2, title: "Envoyer le devis", titre: "Envoyer le devis", source: "manual" },
  { id: 3, title: "Sans source", titre: "Sans source", source: null },
];
vi.mock("../../db", () => ({ db: { select: () => requete((_t, c) => sansViePerso(c, lignes)) } }));
vi.mock("../../storage", () => ({ storage: {} }));
const { depsTri } = await import("./tri-deps");

describe("depsTri et la vie perso", () => {
  it("les tâches à trier les ignorent, et gardent celles sans source", async () => {
    expect((await depsTri.taches("u")).map((t) => t.id)).toEqual([2, 3]);
    expect((await depsTri.taches("u", [1, 2, 3])).map((t) => t.id)).toEqual([2, 3]);
  });
  it("les tâches faites données au modèle aussi", async () => {
    expect(await depsTri.faites("u")).toEqual(["Envoyer le devis", "Sans source"]);
  });
});
