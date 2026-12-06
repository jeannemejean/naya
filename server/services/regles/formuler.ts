// « Je retiens ça pour la suite ? » (spec 2026-12-06, objectif 2a-2b) : d'une remarque sur un post
// (note de l'atelier, refus avec explication), Naya tire au plus une règle, reformulée en une
// phrase, comparée aux règles actives de la marque, puis la propose (agent_propositions).
import { z } from "zod/v4";
import type { PropositionVue } from "@shared/agent";
import { reglesContenuActivesPour } from "../fil/interrupteur";
import { PLAFOND_REGLES, normaliserTexte, type Regle } from "./pur";
import type { ArgsRetenir } from "./outils";

export const SCHEMA_REGLE = z.object({
  retenir: z.boolean(),
  texte: z.string(),
  sens: z.enum(["suivre", "eviter"]),
  remplace: z.number().int().nullable(),
});
export type SortieRegle = z.infer<typeof SCHEMA_REGLE>;

export interface DepsFormuler {
  actif(userId: string): boolean;
  /** Les règles d'une portée exacte (un projet, ou null = toutes les marques). */
  regles(userId: string, projectId: number | null): Promise<Regle[]>;
  generer(system: string, prompt: string, userId: string, projectId: number | null): Promise<SortieRegle | null>;
  proposer(userId: string, args: ArgsRetenir): Promise<PropositionVue | { erreur: string }>;
}

const ligne = (r: Regle) => `- [R${r.id}] ${normaliserTexte(r.texte)} (${r.sens === "eviter" ? "à éviter" : "à suivre"})`;

/** `regles` : la portée exacte (remplaçables, comptées dans le plafond) ; `autres` : toutes les marques (lecture seule). */
export function systemeRegle(regles: Regle[], autres: Regle[] = []): string {
  return [
    "Tu es Naya. L'utilisatrice vient de faire une remarque sur un de ses posts. Décide si elle dit une préférence DURABLE sur le contenu de sa marque (un ton, des sujets, des formats, des plateformes, un rythme), à appliquer aux prochains posts.",
    "retenir : faux pour un fait ponctuel (une date, un post déjà programmé ailleurs, une info à corriger dans ce post), ou si une règle ci-dessous dit déjà la même chose.",
    "texte : la règle en une phrase courte, à la manière d'une consigne (« Ton direct, jamais scolaire »), 200 caractères au plus ; vide si retenir est faux.",
    "sens : suivre (ce qu'elle veut) ou eviter (ce qu'elle ne veut pas).",
    "remplace : l'identifiant de la règle ci-dessous que la remarque contredit, sinon null.",
    regles.length >= PLAFOND_REGLES
      ? `La marque a déjà ${regles.length} règles : si tu retiens, remplace est obligatoire (fusionne avec la plus proche).`
      : "",
    "Règles actives de la marque (remplace ne peut viser que l'une d'elles) :",
    regles.length ? regles.map(ligne).join("\n") : "(aucune)",
    ...(autres.length ? ["Règles de toutes ses marques (déjà appliquées ; si l'une dit la même chose, retenir est faux ; ne les remplace pas) :", ...autres.map(ligne)] : []),
  ].filter(Boolean).join("\n");
}

export async function proposerRegleDepuis(
  deps: DepsFormuler, userId: string, projectId: number | null, remarque: string, source: "note" | "refus", sourceRef: string,
): Promise<PropositionVue | null> {
  const texteRemarque = (remarque ?? "").trim().slice(0, 1000);
  if (!texteRemarque || !deps.actif(userId)) return null;
  try {
    const regles = await deps.regles(userId, projectId);
    const autres = projectId != null ? await deps.regles(userId, null) : [];
    const sortie = await deps.generer(systemeRegle(regles, autres), `La remarque de l'utilisatrice : ${texteRemarque}`, userId, projectId);
    const texte = normaliserTexte(sortie?.texte ?? "");
    if (!sortie?.retenir || !texte) return null;
    const r = await deps.proposer(userId, { projetId: projectId, texte, sens: sortie.sens, remplace: sortie.remplace, source, sourceRef });
    return "erreur" in r ? null : r;
  } catch (e: any) {
    console.error(`[regles] proposer depuis ${source} ${sourceRef} :`, e?.message ?? e);
    return null;
  }
}

export const depsFormuler: DepsFormuler = {
  actif: (u) => reglesContenuActivesPour(u),
  async regles(userId, projectId) {
    const { reglesDuProjet } = await import("./stockage");
    return reglesDuProjet(userId, projectId);
  },
  async generer(system, prompt, userId, projectId) {
    const [{ isAiBlocked }, { genererStructure }, { CLAUDE_MODELS }] = await Promise.all([
      import("../usage"), import("../ai/structure"), import("../claude"),
    ]);
    if (await isAiBlocked(userId)) return null;
    const { valeur } = await genererStructure({
      schema: SCHEMA_REGLE, system, prompt, model: CLAUDE_MODELS.fast, maxTokens: 400,
      taskKind: "classification", etape: "règle de contenu", userId, projectId,
    });
    return valeur;
  },
  async proposer(userId, args) {
    const { proposerHorsConversation } = await import("../agent/propositions");
    return proposerHorsConversation(userId, "retenir_regle", args, new Date());
  },
};
