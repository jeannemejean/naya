// Propositions des règles de contenu (spec 2026-12-06) : retenir une règle (note, refus,
// conversation) et reprendre une fois ce que l'utilisatrice a déjà dit. Une proposition en attente
// EST la règle proposée : la carte de conversation et l'encadré de l'atelier pointent la même
// ligne d'agent_propositions, qui expire au bout de 14 jours.
import { storage } from "../../storage";
import { outilAValider, type BilanExecution } from "../agent/propositions";
import { reglesContenuActivesPour } from "../fil/interrupteur";
import { creerRegle, reglesDuProjet, retirerRegle } from "./stockage";
import { DUREE_PROPOSITION_REGLE_MS, estDoublon, estSens, normaliserTexte, PLAFOND_REGLES, type Sens } from "./pur";

export type SourceRegle = "note" | "refus" | "conversation";
export type ArgsRetenir = {
  projetId?: number | null; texte: string; sens: Sens; remplace?: number | null;
  source?: SourceRegle; sourceRef?: string;
};
export type ArgsReprise = { regles: { projetId?: number | null; texte: string; sens: Sens }[] };

const erreur = (message: string) => ({ erreur: message });
const TOUTES = "Toutes mes marques";

export const OUTIL_RETENIR_REGLE = outilAValider<ArgsRetenir>({
  nom: "retenir_regle",
  description: "Propose de retenir une règle de contenu d'une marque (ou de toutes ses marques), en une phrase courte : un ton, un sujet, un format, une plateforme, un rythme. Elle s'appliquera à chaque post et chaque campagne écrits ensuite.",
  schema: {
    type: "object",
    properties: {
      projetId: { type: "integer", description: "Id du projet (la marque) ; absent pour toutes ses marques." },
      texte: { type: "string", description: "La règle, en une phrase courte (200 caractères au plus)." },
      sens: { type: "string", enum: ["suivre", "eviter"], description: "suivre : ce qu'elle veut ; eviter : ce qu'elle ne veut pas." },
      remplace: { type: "integer", description: "Id de la règle existante que celle-ci remplace (contradiction ou fusion)." },
      source: { type: "string", enum: ["note", "refus", "conversation"] },
      sourceRef: { type: "string" },
    },
    required: ["texte", "sens"],
  },
  dureeMs: DUREE_PROPOSITION_REGLE_MS,
  async apercu(ctx, args) {
    if (!reglesContenuActivesPour(ctx.userId)) return erreur("fil_inactif");
    const projetId = args.projetId ?? null;
    let nom = "toutes tes marques";
    if (projetId != null) {
      const projet = typeof projetId === "number" ? await storage.getProject(projetId, ctx.userId) : undefined;
      if (!projet) return erreur("introuvable");
      nom = projet.name;
    }
    const texte = normaliserTexte(typeof args.texte === "string" ? args.texte : "");
    if (!texte) return erreur("texte_vide");
    if (!estSens(args.sens)) return erreur("sens_invalide");
    const actives = await reglesDuProjet(ctx.userId, projetId);
    if (estDoublon(texte, actives)) return erreur("deja_retenue");
    const remplacee = args.remplace != null ? actives.find((r) => r.id === args.remplace) : undefined;
    if (args.remplace != null && !remplacee) return erreur("remplace_inconnue");
    if (!remplacee && actives.length >= PLAFOND_REGLES) return erreur("plafond_atteint");
    return {
      resume: `Retenir pour ${nom} : « ${texte} »`,
      changements: [{ libelle: "Règle", avant: remplacee?.texte ?? null, apres: texte }],
      empreinte: [],
    };
  },
  async executer(ctx, args) {
    const bilan: BilanExecution = { reussis: [], echecs: [] };
    try {
      const r = await creerRegle(ctx.userId, {
        projectId: args.projetId ?? null, texte: args.texte, sens: args.sens,
        source: args.source ?? "conversation", sourceRef: args.sourceRef ?? null,
      });
      if (args.remplace != null) await retirerRegle(ctx.userId, args.remplace);
      bilan.reussis.push(`Retenu : « ${r.texte} »`);
    } catch (e: any) {
      console.error("[regles] retenir :", e?.message ?? e);
      bilan.echecs.push("La règle n'a pas pu être retenue : erreur imprévue");
    }
    return bilan;
  },
});

export const OUTIL_REPRENDRE_REGLES = outilAValider<ArgsReprise>({
  nom: "reprendre_regles",
  description: "Reprise unique : propose comme règles ce que l'utilisatrice a déjà dit sur son contenu.",
  schema: {
    type: "object",
    properties: {
      regles: {
        type: "array",
        items: {
          type: "object",
          properties: { projetId: { type: "integer" }, texte: { type: "string" }, sens: { type: "string", enum: ["suivre", "eviter"] } },
          required: ["texte", "sens"],
        },
      },
    },
    required: ["regles"],
  },
  dureeMs: DUREE_PROPOSITION_REGLE_MS,
  selectionnable: true,
  async apercu(ctx, args) {
    if (!reglesContenuActivesPour(ctx.userId)) return erreur("fil_inactif");
    const regles = (Array.isArray(args.regles) ? args.regles : []).filter((r) => normaliserTexte(r?.texte ?? "") && estSens(r?.sens));
    if (regles.length === 0) return erreur("rien_a_reprendre");
    const noms = new Map((await storage.getProjects(ctx.userId)).map((p) => [p.id, p.name] as const));
    if (regles.some((r) => r.projetId != null && !noms.has(r.projetId))) return erreur("introuvable");
    return {
      resume: `J'ai retrouvé ${regles.length} chose${regles.length > 1 ? "s" : ""} que tu m'as dites sur ton contenu. Lesquelles je garde ?`,
      changements: regles.map((r) => ({ libelle: r.projetId != null ? noms.get(r.projetId)! : TOUTES, avant: null, apres: normaliserTexte(r.texte) })),
      empreinte: [],
    };
  },
  async executer(ctx, args) {
    const bilan: BilanExecution = { reussis: [], echecs: [] };
    const toutes = Array.isArray(args.regles) ? args.regles : [];
    const retenues = (args as ArgsReprise & { lignesRetenues?: number[] }).lignesRetenues;
    const choisies = retenues ? retenues.map((i) => toutes[i]).filter(Boolean) : toutes;
    for (const r of choisies) {
      try {
        if (estDoublon(r.texte, await reglesDuProjet(ctx.userId, r.projetId ?? null))) continue;
        const cree = await creerRegle(ctx.userId, { projectId: r.projetId ?? null, texte: r.texte, sens: r.sens, source: "reprise" });
        bilan.reussis.push(`Retenu : « ${cree.texte} »`);
      } catch (e: any) {
        console.error("[regles] reprise :", e?.message ?? e);
        bilan.echecs.push(`« ${normaliserTexte(r.texte)} » : erreur imprévue`);
      }
    }
    return bilan;
  },
});
