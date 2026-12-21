import { describe, expect, it } from "vitest";
import type { ActionDepot } from "@shared/atelier-board";
import { executerDepot, type DepsDepot } from "./depot";

const deps = (o: Partial<DepsDepot> = {}) => {
  const appels: string[] = [];
  const d: DepsDepot = {
    valider: async (id) => { appels.push(`valider ${id}`); return { statut: "programme" }; },
    devalider: async (id) => { appels.push(`devalider ${id}`); },
    cocher: async (tacheId, completed) => { appels.push(`tache ${tacheId} → ${completed ? "cochée" : "décochée"}`); },
    ...o,
  };
  return { d, appels };
};

describe("glisser-déposer : les actions d'un dépôt", () => {
  it("cocher et décocher visent un état (une tâche cochée ailleurs n'est jamais décochée)", async () => {
    const { d, appels } = deps();
    const actions: ActionDepot[] = [{ type: "cocher", tacheId: 3 }, { type: "decocher", tacheId: 4 }];
    expect(await executerDepot(9, actions, d)).toEqual({ statut: "ok" });
    expect(appels).toEqual(["tache 3 → cochée", "tache 4 → décochée"]);
  });

  it("valider d'abord, puis les tâches vidéo", async () => {
    const { d, appels } = deps();
    await executerDepot(9, [{ type: "valider" }, { type: "cocher", tacheId: 3 }], d);
    expect(appels).toEqual(["valider 9", "tache 3 → cochée"]);
  });

  it("il manque quelque chose : on s'arrête, aucune tâche ne bouge", async () => {
    const { d, appels } = deps({ valider: async () => ({ statut: "manques", manques: ["visuel"] }) });
    expect(await executerDepot(9, [{ type: "valider" }, { type: "cocher", tacheId: 3 }], d)).toEqual({ statut: "manques", manques: ["visuel"] });
    expect(appels).toEqual([]);
  });

  it("déjà validé ailleurs : c'est ce qu'on voulait, on continue", async () => {
    const { d, appels } = deps({ valider: async () => { throw new Error("deja_valide"); } });
    expect(await executerDepot(9, [{ type: "valider" }, { type: "cocher", tacheId: 3 }], d)).toEqual({ statut: "ok" });
    expect(appels).toEqual(["tache 3 → cochée"]);
  });

  it("une autre erreur remonte", async () => {
    const { d } = deps({ valider: async () => { throw new Error("en_cours"); } });
    await expect(executerDepot(9, [{ type: "valider" }], d)).rejects.toThrow("en_cours");
  });

  it("dévalider", async () => {
    const { d, appels } = deps();
    await executerDepot(9, [{ type: "devalider" }], d);
    expect(appels).toEqual(["devalider 9"]);
  });
});
