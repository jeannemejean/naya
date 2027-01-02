// L'équipe de chefs de projet (16 déc. 2026) : ce que chaque tâche doit rapporter, et où Naya le range.
// Jeanne exécute ; ses réponses servent ensuite partout. Types partagés serveur et client.

/** Les informations dont Naya a besoin pour bien piloter un projet. Une clé = un seul endroit de rangement. */
export const CLES_INFORMATION = [
  "offre", "tarifs", "cible", "douleur", "positionnement", "parcours", "succes", "preuve",
  "contraintes", "revenu", "objectif_cible", "objectif_actuel", "objectif_echeance", "situation",
] as const;
export type CleInformation = typeof CLES_INFORMATION[number];

export const estCleInformation = (v: unknown): v is CleInformation =>
  typeof v === "string" && (CLES_INFORMATION as readonly string[]).includes(v);

/** Ce qu'une tâche doit rapporter : UNE question, et l'endroit où la réponse se range (null : mémoire). */
export type ResultatAttendu = { question: string; cle: CleInformation | null };

export const QUESTION_MAX = 200;
export const REPONSE_MAX = 4000;

function questionPropre(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const q = v.replace(/\s+/g, " ").trim();
  return q.length >= 8 && q.length <= QUESTION_MAX ? q : null;
}

/** Lit un résultat attendu (sortie de l'IA ou `actionData.resultat`). Illisible : null, jamais d'erreur. */
export function lireResultat(brut: unknown): ResultatAttendu | null {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return null;
  const { question, cle } = brut as Record<string, unknown>;
  const q = questionPropre(question);
  return q ? { question: q, cle: estCleInformation(cle) ? cle : null } : null;
}

/** Ce que cette tâche doit rapporter, ou null. */
export const resultatAttendu = (tache: { actionData?: unknown } | null | undefined): ResultatAttendu | null =>
  lireResultat((tache?.actionData as any)?.resultat);

export type SaisieInformation = "texte" | "nombre" | "date";
/** La question du jour, telle que l'accueil la montre. */
export type QuestionNaya = {
  cle: CleInformation; projetId: number; objectifId: number | null;
  question: string; sert: string; saisie: SaisieInformation;
  /** L'objectif dont parle la question, pour dire qu'il a changé. */
  objectif?: { titre: string; echeance: string | null };
};
