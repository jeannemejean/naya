// Propositions des règles de contenu (spec 2026-12-06) : retenir une règle (note, refus,
// conversation) et reprendre une fois ce que l'utilisatrice a déjà dit. Une proposition en attente
// EST la règle proposée : la carte de conversation et l'encadré de l'atelier pointent la même
// ligne d'agent_propositions, qui expire au bout de 14 jours.
import { storage } from "../../storage";
import { outilAValider, type BilanExecution } from "../agent/propositions";
import { communauteActivePour, reglesContenuActivesPour } from "../fil/interrupteur";
import { creerRegle, reglesDuProjet, retirerRegle, type PorteeRegle } from "./stockage";
import { DUREE_PROPOSITION_REGLE_MS, estDoublon, estSens, normaliserTexte, PLAFOND_REGLES, type Regle, type Sens } from "./pur";
import { regleEquivalente } from "./meme-regle";
import { depot } from "../agent/depot";

export type SourceRegle = "note" | "refus" | "conversation" | "metricool";
export type ArgsRetenir = {
  projetId?: number | null; texte: string; sens: Sens; remplace?: number | null;
  source?: SourceRegle; sourceRef?: string;
  /** contenu (défaut) | communaute : règle de réponse aux commentaires et messages (chantier 4). */
  portee?: PorteeRegle;
};
export type ArgsReprise = { regles: { projetId?: number | null; texte: string; sens: Sens }[] };

const erreur = (message: string) => ({ erreur: message });
const TOUTES = "Toutes mes marques";

const porteeDe = (args: ArgsRetenir): PorteeRegle => (args.portee === "communaute" ? "communaute" : "contenu");
const actifPour = (userId: string, p: PorteeRegle) => (p === "communaute" ? communauteActivePour(userId) : reglesContenuActivesPour(userId));

async function refusALaValidation(userId: string, args: ArgsRetenir): Promise<string | null> {
  if (!actifPour(userId, porteeDe(args))) return "Les règles de contenu ne sont pas actives : rien n'a été retenu.";
  const actives = await reglesDuProjet(userId, args.projetId ?? null, porteeDe(args));
  if (estDoublon(args.texte, actives)) return "Une règle dit déjà la même chose : rien n'a été ajouté.";
  // Reformulée : la même consigne retenue entre-temps (deux propositions jumelles validées l'une après l'autre).
  const comparables = actives.filter((r) => r.id !== args.remplace);
  if (await regleEquivalente(userId, args.projetId ?? null, args.texte, comparables.map((r) => r.texte)) != null) {
    return "Une règle dit déjà la même chose : rien n'a été ajouté.";
  }
  if (args.remplace != null && !actives.some((r) => r.id === args.remplace)) return "La règle à remplacer a déjà changé : rien n'a été retenu.";
  if (args.remplace == null && actives.length >= PLAFOND_REGLES) return `Cette marque a déjà ${PLAFOND_REGLES} règles : retire-en une pour en ajouter.`;
  return null;
}

/** Les règles proposées et pas encore tranchées pour cette marque (même portée), comme des règles. */
async function reglesEnAttente(userId: string, projetId: number | null, portee: PorteeRegle, maintenant: Date): Promise<Regle[]> {
  const liste = await depot.propositionsEnAttente(userId, ["retenir_regle"], maintenant);
  return liste
    .map((p) => p.arguments as ArgsRetenir)
    .filter((a) => (a?.projetId ?? null) === projetId && porteeDe(a) === portee && typeof a?.texte === "string")
    .map((a, k) => ({ id: -1 - k, projectId: projetId, texte: a.texte, sens: a.sens, source: "proposition" }));
}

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
      source: { type: "string", enum: ["note", "refus", "conversation", "metricool"] },
      sourceRef: { type: "string" },
      portee: { type: "string", enum: ["contenu", "communaute"], description: "communaute : règle des réponses aux commentaires et messages (défaut : contenu)." },
    },
    required: ["texte", "sens"],
  },
  dureeMs: DUREE_PROPOSITION_REGLE_MS,
  async apercu(ctx, args) {
    const portee = porteeDe(args);
    if (!actifPour(ctx.userId, portee)) return erreur("fil_inactif");
    const projetId = args.projetId ?? null;
    // Une règle de réponse est toujours attachée à un projet.
    if (portee === "communaute" && projetId == null) return erreur("introuvable");
    let nom = "toutes tes marques";
    if (projetId != null) {
      const projet = typeof projetId === "number" ? await storage.getProject(projetId, ctx.userId) : undefined;
      if (!projet) return erreur("introuvable");
      nom = projet.name;
    }
    const texte = normaliserTexte(typeof args.texte === "string" ? args.texte : "");
    if (!texte) return erreur("texte_vide");
    if (!estSens(args.sens)) return erreur("sens_invalide");
    const actives = await reglesDuProjet(ctx.userId, projetId, portee);
    if (estDoublon(texte, actives)) return erreur("deja_retenue");
    const remplacee = args.remplace != null ? actives.find((r) => r.id === args.remplace) : undefined;
    if (args.remplace != null && !remplacee) return erreur("remplace_inconnue");
    if (!remplacee && actives.length >= PLAFOND_REGLES) return erreur("plafond_atteint");
    // Déjà proposée (en attente pour la même marque), ou la même consigne avec d'autres mots.
    const attente = await reglesEnAttente(ctx.userId, projetId, portee, ctx.maintenant);
    if (estDoublon(texte, attente)) return erreur("deja_proposee");
    const comparables = actives.filter((r) => r.id !== remplacee?.id);
    const i = await regleEquivalente(ctx.userId, projetId, texte, [...comparables, ...attente].map((r) => r.texte));
    if (i != null) return erreur(i < comparables.length ? "deja_retenue" : "deja_proposee");
    return {
      resume: `Retenir pour ${portee === "communaute" ? "les réponses de " : ""}${nom} : « ${texte} »`,
      changements: [{ libelle: "Règle", avant: remplacee?.texte ?? null, apres: texte }],
      empreinte: [],
    };
  },
  async executer(ctx, args) {
    const bilan: BilanExecution = { reussis: [], echecs: [] };
    try {
      // Relu à la validation : d'autres règles ont pu être retenues entre l'aperçu et le « Oui ».
      const refus = await refusALaValidation(ctx.userId, args);
      if (refus) { bilan.echecs.push(refus); return bilan; }
      const r = await creerRegle(ctx.userId, {
        projectId: args.projetId ?? null, texte: args.texte, sens: args.sens,
        source: args.source ?? "conversation", sourceRef: args.sourceRef ?? null, portee: porteeDe(args),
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
    if (!reglesContenuActivesPour(ctx.userId)) { bilan.echecs.push("Les règles de contenu ne sont pas actives : rien n'a été retenu."); return bilan; }
    for (const r of choisies) {
      try {
        const actives = await reglesDuProjet(ctx.userId, r.projetId ?? null);
        if (estDoublon(r.texte, actives)) continue;
        if (actives.length >= PLAFOND_REGLES) { bilan.echecs.push(`« ${normaliserTexte(r.texte)} » : déjà ${PLAFOND_REGLES} règles pour cette marque`); continue; }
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
