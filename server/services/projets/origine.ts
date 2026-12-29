// Qui a voulu cette tâche : la personne (ou un fait qui l'attend), ou Naya.
/**
 * Ce que la personne a écrit ou demandé reste, comme ce qu'un fait attend d'elle (quelqu'un lui a
 * répondu, un envoi a échoué) : la pause range le travail que Naya avait prévu, pas les gens.
 */
const RESTENT = new Set([
  "manual", "manuel", "note", "capture", "companion", "claude", "conversation", "notion_import", "import", "vie_perso",
  "reponse_prospect", "proposition_prospect", "fil_mail", "accueil_client", "accueil_urgence", "publication_echec", "reconnexion_compte", "premier_commentaire",
]);
/** D'où vient une tâche : découpée la nuit, une partie garde l'origine de la tâche entière. */
const origineDe = (t: { source?: string | null; actionData?: unknown }) => (t.actionData as { origine?: string } | null)?.origine ?? t.source ?? "manual";
export const rangeeParLaPause = (t: { source?: string | null; actionData?: unknown }) => !RESTENT.has(origineDe(t));
/** À noter sur les parties d'une tâche découpée, quand la personne l'avait écrite ou demandée. */
export const marqueDOrigine = (t: { source?: string | null; actionData?: unknown }) => (rangeeParLaPause(t) ? undefined : { origine: origineDe(t) });
/**
 * Le travail de toute la semaine ou de tous les projets (atelier, clôture du vendredi, revue des
 * réactions, messages d'un compte) : sans projet à lui, il est posé sur celui par défaut.
 */
const TYPES_TRANSVERSES = new Set(["atelier_contenu", "atelier_validation"]);
const SOURCES_TRANSVERSES = new Set(["fil_cloture", "engagement", "communaute"]);
/** Ce que « ce projet se fait le week-end » range : comme la pause, sauf le travail d'un post et celui de tous les projets. */
export const rangeeParLeWeekend = (t: { source?: string | null; taskType?: string | null; contentId?: number | null; actionData?: unknown }) =>
  t.contentId == null && !TYPES_TRANSVERSES.has(t.taskType ?? "") && !SOURCES_TRANSVERSES.has(origineDe(t)) && rangeeParLaPause(t);
