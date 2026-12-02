/**
 * Famille d'un objectif et choix de sa méthode (spec §2, étape 2 ; décision 3).
 * L'IA rapide reconnaît la famille ; sa réponse est lue strictement. Inconnue, illisible,
 * IA indisponible ou budget épuisé : null, jamais deviné.
 *  - { famille, methode } : une méthode existe ;
 *  - { famille, methode: null } : famille connue sans méthode (le lot b fera une méthode provisoire) ;
 *  - null : famille non reconnue.
 */
import { isAiBlocked } from "../usage";
import { callClaudeWithContext, CLAUDE_MODELS } from "../claude";
import { FAMILLES, type Famille, type Methode } from "./types";
import { methodesDeLaFamille } from "./bibliotheque";

export interface ObjectifAChoisir { userId: string; projectId: number | null; titre: string; description?: string | null }

export interface DepsChoix {
  iaBloquee: (userId: string) => Promise<boolean>;
  demanderIA: (a: { userId: string; projectId: number | null; consigne: string }) => Promise<string>;
}

const DEFINITIONS: Record<Famille, string> = {
  premier_client: "décrocher un premier client, un premier contrat ou une première vente de service",
  lancer_newsletter: "lancer une newsletter, un Substack ou une lettre régulière",
  audience: "faire grandir une audience (abonnés, lecteurs, communauté)",
  lancer_produit: "lancer un produit, une offre ou une boutique",
};

/** PURE : premier id de famille présent comme mot entier dans la réponse, ou null. */
export function lireFamille(raw: string | null | undefined): Famille | null {
  const s = (raw ?? "").toLowerCase();
  for (const f of FAMILLES) if (new RegExp(`(^|[^a-z_])${f}([^a-z_]|$)`).test(s)) return f;
  return null;
}

export async function familleDeLObjectif(o: ObjectifAChoisir, deps: DepsChoix): Promise<Famille | null> {
  if (await deps.iaBloquee(o.userId)) return null;
  const consigne = [
    "Classe cet objectif dans UNE famille. Réponds uniquement par l'identifiant, ou par « aucune ».",
    ...FAMILLES.map((f) => `- ${f} : ${DEFINITIONS[f]}`),
    "- aucune : aucune de ces familles",
    "", `OBJECTIF : ${o.titre}`,
    ...(o.description ? [`PRÉCISIONS : ${o.description}`] : []),
  ].join("\n");
  try {
    return lireFamille(await deps.demanderIA({ userId: o.userId, projectId: o.projectId, consigne }));
  } catch (e: any) {
    console.warn("[methodes/choisir] classement indisponible :", e?.message);
    return null;
  }
}

export async function choisirMethode(o: ObjectifAChoisir, deps: DepsChoix): Promise<{ famille: Famille; methode: Methode | null } | null> {
  const famille = await familleDeLObjectif(o, deps);
  if (!famille) return null;
  return { famille, methode: methodesDeLaFamille(famille)[0] ?? null };
}

export const depsChoix: DepsChoix = {
  iaBloquee: isAiBlocked,
  demanderIA: ({ userId, projectId, consigne }) => callClaudeWithContext({
    userId, projectId, userMessage: consigne, model: CLAUDE_MODELS.fast, max_tokens: 10, temperature: 0,
  }),
};
