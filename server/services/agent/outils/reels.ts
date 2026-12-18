// Outil « à valider » de l'agent : ajouter des Reels à l'atelier d'un projet (18 déc. 2026).
// L'aperçu n'écrit rien ; validée (en tout ou ligne par ligne), la proposition crée les cartes,
// qui restent des idées : rien n'est programmé ni publié avant « Valider » dans l'atelier.
import { storage } from "../../../storage";
import { creerCarteReel } from "../../reels/ajout-deps";
import { REELS_MAX, verifierReels } from "../../reels/ajout";
import { outilAValider, type BilanExecution } from "../propositions";
import { dateLocale, jourCourt } from "./directs";

type Args = { projetId: number; reels: { titre: string; jour: string; script?: string }[]; lignesRetenues?: number[] };

export const OUTIL_AJOUTER_REELS = outilAValider<Args>({
  nom: "ajouter_reels",
  description:
    `Propose d'ajouter des Reels (au plus ${REELS_MAX}) dans l'atelier d'un projet, chacun à son jour. Ce sont des ` +
    "idées : rien n'est programmé ni publié avant qu'elle les valide dans l'atelier. Rien n'est créé avant qu'elle valide la proposition.",
  selectionnable: true,
  schema: {
    type: "object",
    properties: {
      projetId: { type: "integer", description: "Id du projet (donné dans la session)." },
      reels: {
        type: "array",
        items: {
          type: "object",
          properties: {
            titre: { type: "string", description: "L'idée du Reel, en une ligne." },
            jour: { type: "string", description: "Jour de publication prévu, YYYY-MM-DD, aujourd'hui ou après." },
            script: { type: "string", description: "Seulement un script qu'elle a déjà validé." },
          },
          required: ["titre", "jour"],
        },
      },
    },
    required: ["projetId", "reels"],
  },
  async apercu(ctx, args) {
    const projet = await storage.getProject(args.projetId, ctx.userId);
    if (!projet) return { erreur: "projet introuvable" };
    const v = verifierReels(args.reels, dateLocale(ctx));
    if ("erreur" in v) return { erreur: v.erreur };
    const n = v.reels.length;
    return {
      resume: `Ajouter ${n} Reel${n > 1 ? "s" : ""} à l'atelier de « ${projet.name} »`,
      changements: v.reels.map((r) => ({ libelle: `Reel « ${r.titre} »`, avant: null, apres: `${jourCourt(r.jour)}${r.script ? ", script rangé" : ""}` })),
      // Aucune ligne existante n'est touchée : empreinte vide.
      empreinte: [],
    };
  },
  async executer(ctx, args) {
    const bilan: BilanExecution = { reussis: [], echecs: [] };
    const projet = await storage.getProject(args.projetId, ctx.userId);
    if (!projet) { bilan.echecs.push("Projet introuvable : aucun Reel ajouté"); return bilan; }
    const v = verifierReels(args.reels, dateLocale(ctx));
    if ("erreur" in v) { bilan.echecs.push(`${v.erreur} Aucun Reel ajouté`); return bilan; }
    const retenus = args.lignesRetenues ? v.reels.filter((_, i) => args.lignesRetenues!.includes(i)) : v.reels;
    for (const r of retenus) {
      try {
        await creerCarteReel(ctx.userId, projet.id, r, "agent");
        bilan.reussis.push(`Reel « ${r.titre} » ajouté au ${jourCourt(r.jour)}`);
      } catch (e: any) {
        console.error("[agent] ajout d'un Reel :", e?.message ?? e);
        bilan.echecs.push(`Reel « ${r.titre} » : ajout impossible`);
      }
    }
    return bilan;
  },
});
