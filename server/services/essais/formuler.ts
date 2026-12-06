// « Tes envies » : Naya reformule une envie (« J'essaierais bien… ») en essai de 3 semaines,
// 1 contenu par semaine. Un seul appel à l'IA ; l'essai reste « proposé » jusqu'au clic « Lancer ».
import { z } from "zod/v4";
import { budgetProductionActifPour } from "../fil/interrupteur";
import type { Essai, InsertEssai } from "@shared/schema";
import { budgetValide } from "../campagne/budget/budget";
import { reseauDeLEssai } from "./pur";

export const SCHEMA_ESSAI = z.object({
  titre: z.string().min(1).max(80),
  format: z.enum(["carrousel", "reel", "image", "texte"]),
  pilier: z.string().nullable(),
  consigne: z.string().min(1).max(600),
  reseau: z.string().nullable(),
});
export type SortieEssai = z.infer<typeof SCHEMA_ESSAI>;

export interface DepsEssai {
  budgetActif(userId: string): boolean;
  projet(userId: string, projectId: number): Promise<{ id: number; nom: string; budget: unknown } | null>;
  piliers(projectId: number): Promise<string[]>;
  reseaux(userId: string, projectId: number): Promise<string[]>;
  generer(system: string, prompt: string, userId: string, projectId: number): Promise<SortieEssai | null>;
  creer(e: InsertEssai): Promise<Essai>;
}

export function systemeEssai(nom: string, piliers: string[], reseaux: string[]): string {
  return [
    `Tu es Naya. L'utilisatrice veut essayer un nouveau genre de contenu pour la marque « ${nom} ». Transforme son envie en essai : 3 semaines, 1 contenu par semaine.`,
    "titre : le genre de contenu en quelques mots (« Carrousels de décryptage de campagne »), 80 caractères au plus.",
    "format : carrousel, reel, image ou texte.",
    `pilier : l'un de ces piliers, recopié tel quel, ou null si aucun ne convient : ${piliers.length ? piliers.map((p) => `« ${p} »`).join(", ") : "(aucun)"}.`,
    "consigne : comment écrire chaque contenu de l'essai (angle, structure, ton), pour qu'une rédactrice puisse le faire sans autre information ; 600 caractères au plus.",
    `reseau : le réseau le plus adapté parmi ${reseaux.length ? reseaux.join(", ") : "instagram"}, ou null.`,
  ].join("\n");
}

export async function proposerEssai(
  userId: string, projectId: number, envie: string, deps: DepsEssai,
): Promise<{ essai: Essai; mesurable: boolean } | { erreur: "projet" | "budget_inactif" | "ia" }> {
  if (!deps.budgetActif(userId)) return { erreur: "budget_inactif" };
  const projet = await deps.projet(userId, projectId);
  if (!projet || !budgetValide(projet.budget)) return { erreur: "projet" };
  const [piliers, reseaux] = await Promise.all([deps.piliers(projectId), deps.reseaux(userId, projectId)]);
  const sortie = await deps.generer(systemeEssai(projet.nom, piliers, reseaux), `Son envie : « ${envie.trim()} »`, userId, projectId);
  if (!sortie) return { erreur: "ia" };
  const choix = reseauDeLEssai(reseaux, sortie.reseau)
    ?? { reseau: (sortie.reseau ?? "instagram").toLowerCase(), mesurable: ["instagram", "tiktok"].includes((sortie.reseau ?? "instagram").toLowerCase()) };
  const essai = await deps.creer({
    userId, projectId, envie: envie.trim(), titre: sortie.titre.trim(), format: sortie.format,
    reseau: choix.reseau, pilier: sortie.pilier && piliers.includes(sortie.pilier) ? sortie.pilier : null,
    consigne: sortie.consigne.trim(), statut: "propose",
  });
  return { essai, mesurable: choix.mesurable };
}

export const depsEssai: DepsEssai = {
  budgetActif: (u) => budgetProductionActifPour(u),
  projet: async (u, p) => (await import("./stockage")).projetDe(u, p),
  piliers: async (p) => (await import("./stockage")).piliersDe(p),
  reseaux: async (u, p) => (await import("./stockage")).reseauxDe(u, p),
  async generer(system, prompt, userId, projectId) {
    const [{ isAiBlocked }, { genererStructure }, { CLAUDE_MODELS }] = await Promise.all([
      import("../usage"), import("../ai/structure"), import("../claude"),
    ]);
    if (await isAiBlocked(userId)) return null;
    const { valeur } = await genererStructure({
      schema: SCHEMA_ESSAI, system, prompt, model: CLAUDE_MODELS.fast, maxTokens: 600,
      taskKind: "classification", etape: "envie en essai", userId, projectId,
    });
    return valeur;
  },
  creer: async (e) => (await import("./stockage")).creerEssai(e),
};
