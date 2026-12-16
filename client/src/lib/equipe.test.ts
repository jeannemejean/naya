import { describe, it, expect } from "vitest";
import { ajouterDemande, type DemandeResultat } from "./equipe";
const d = (tacheId: number): DemandeResultat => ({ tacheId, titre: `t${tacheId}`, question: "Qu'as-tu obtenu ?" });

describe("file des demandes de résultat", () => {
  it("la plus récente d'abord, une seule fois par tâche, cinq au plus", () => {
    expect(ajouterDemande([d(1), d(2)], d(2)).map((x) => x.tacheId)).toEqual([2, 1]);
    expect(ajouterDemande([1, 2, 3, 4, 5].map(d), d(6)).map((x) => x.tacheId)).toEqual([6, 1, 2, 3, 4]);
  });
});
