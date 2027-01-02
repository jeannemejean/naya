// Glisser-déposer : les actions d'un dépôt, l'une après l'autre. Décidées sur ce qui est affiché, sans
// relire toute la semaine avant (21 déc. 2026 : c'était près d'une seconde d'attente en ligne) : la
// coche d'une tâche vise un état au lieu de basculer, et Naya revérifie tout le reste en validant.
import type { ActionDepot } from "@shared/atelier-board";
import type { ResultatValider } from "../api";

export interface DepsDepot {
  valider(id: number): Promise<ResultatValider>;
  /** Rend un message quand le post est dévalidé mais que Metricool a refusé de le retirer. */
  devalider(id: number): Promise<string | null | void>;
  cocher(tacheId: number, completed: boolean): Promise<unknown>;
}

export type IssueDepot =
  | { statut: "ok"; avertissement?: string }
  /** Metricool refuse le post : rien n'est validé, la raison est dite. */
  | { statut: "refus"; message: string }
  /** Metricool vient de le publier : il ne bouge plus. */
  | { statut: "publie" }
  | { statut: "manques"; manques: Extract<ResultatValider, { statut: "manques" }>["manques"] };

export async function executerDepot(postId: number, actions: readonly ActionDepot[], deps: DepsDepot): Promise<IssueDepot> {
  try {
    return await enchainer(postId, actions, deps);
  } catch (e: any) {
    if (e?.message === "publiee_par_metricool") return { statut: "publie" };
    throw e;
  }
}

async function enchainer(postId: number, actions: readonly ActionDepot[], deps: DepsDepot): Promise<IssueDepot> {
  let avertissement: string | null = null;
  for (const a of actions) {
    if (a.type === "valider") {
      try {
        const r = await deps.valider(postId);
        if (r.statut === "manques") return { statut: "manques", manques: r.manques };
        if (r.statut === "refus_metricool") return { statut: "refus", message: r.message };
        // Validé, mais pas (bien) parti dans Metricool : la carte le montre, l'écran le dit aussi.
        if (r.statut === "metricool" && (r.envoi === "echec" || r.envoi === "incomplet") && r.message) avertissement = r.message;
      } catch (e: any) {
        // Validé ailleurs entre-temps : c'est ce que le dépôt demandait.
        if (e?.message !== "deja_valide") throw e;
      }
    } else if (a.type === "devalider") avertissement = (await deps.devalider(postId)) || null;
    else await deps.cocher(a.tacheId, a.type === "cocher");
  }
  return avertissement ? { statut: "ok", avertissement } : { statut: "ok" };
}
