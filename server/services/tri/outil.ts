// « Trier ce qui traîne » : la proposition que l'utilisatrice valide en une fois (tri.ts).
import { lireTri, type LigneTri } from "@shared/tri-taches";
import type { Changement } from "@shared/agent";
import { outilAValider, type OutilPropose } from "../agent/propositions";
import { filActifPour } from "../fil/interrupteur";
import { JOURS_ENTRE_PROPOSITIONS, executerTri } from "./tri";

type ArgsTri = { lignes: LigneTri[]; lignesRetenues?: number[] };

const changementDe = (l: LigneTri): Changement => ({
  libelle: `« ${l.titre} »`, avant: null,
  apres: l.decision === "ranger" ? "rangée"
    : l.decision === "regrouper" ? `regroupée avec ${l.avec.map((a) => `« ${a.titre} »`).join(", ")}`
    : l.objectif ? `gardée, pour « ${l.objectif.titre} »` : "gardée",
});

export const OUTIL_TRIER_TACHES: OutilPropose = outilAValider<ArgsTri>({
  nom: "trier_taches",
  description: "Propose, en une seule fois, quoi faire des tâches qui traînent depuis plus de deux semaines : les garder, les regrouper ou les ranger.",
  schema: { type: "object", properties: { lignes: { type: "array", items: { type: "object" } } }, required: ["lignes"] },
  dureeMs: JOURS_ENTRE_PROPOSITIONS * 86_400_000,
  selectionnable: true,
  async apercu(ctx, args) {
    if (!filActifPour(ctx.userId)) return { erreur: "fil_inactif" };
    const lignes = lireTri(args);
    if (!lignes) return { erreur: "rien_a_trier" };
    // Pas d'empreinte : les tâches changent d'heure chaque matin, et une seule cochée ne doit pas
    // périmer tout le tri. Chaque tâche est relue à la validation (executerTri).
    return { resume: "Trier les tâches qui traînent", changements: lignes.map(changementDe), empreinte: [] };
  },
  async executer(ctx, args) {
    const { depsTri } = await import("./tri-deps");
    const b = await executerTri(ctx.userId, lireTri(args) ?? [], args.lignesRetenues, ctx.maintenant, depsTri);
    (await import("../fil/cloture")).oublierClotureDe(ctx.userId);
    return {
      reussis: [`${b.rangees} rangée(s), ${b.regroupees} regroupée(s), ${b.gardees} gardée(s)`],
      echecs: b.laissees ? [`${b.laissees} laissée(s) telle(s) quelle(s) : elles avaient changé entre-temps`] : [],
    };
  },
});
