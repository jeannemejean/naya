// Glisser-déposer : les actions d'un dépôt, l'une après l'autre. Décidées sur ce qui est affiché, sans
// relire toute la semaine avant (21 déc. 2026 : c'était près d'une seconde d'attente en ligne) : la
// coche d'une tâche vise un état au lieu de basculer, et Naya revérifie tout le reste en validant.
import type { ActionDepot } from "@shared/atelier-board";
import type { ResultatValider } from "../api";

export interface DepsDepot {
  valider(id: number): Promise<ResultatValider>;
  devalider(id: number): Promise<void>;
  cocher(tacheId: number, completed: boolean): Promise<unknown>;
}

export type IssueDepot = { statut: "ok" } | { statut: "manques"; manques: Extract<ResultatValider, { statut: "manques" }>["manques"] };

export async function executerDepot(postId: number, actions: readonly ActionDepot[], deps: DepsDepot): Promise<IssueDepot> {
  for (const a of actions) {
    if (a.type === "valider") {
      try {
        const r = await deps.valider(postId);
        if (r.statut === "manques") return { statut: "manques", manques: r.manques };
      } catch (e: any) {
        // Validé ailleurs entre-temps : c'est ce que le dépôt demandait.
        if (e?.message !== "deja_valide") throw e;
      }
    } else if (a.type === "devalider") await deps.devalider(postId);
    else await deps.cocher(a.tacheId, a.type === "cocher");
  }
  return { statut: "ok" };
}
