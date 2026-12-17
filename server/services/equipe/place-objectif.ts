// Une place par jour travaillé pour une tâche qui fait avancer un objectif (spec 2026-12-17). PUR.
//
// Le 17 décembre 2026, sa semaine portait 64 tâches ouvertes, dont 5 reliées à un objectif : les
// journées se remplissaient de ce qui traînait, et ses objectifs passaient en dernier.
import { etapesActives, type CarteFil } from "../fil/carte";
import { comparerRang, contrainteDe } from "../orchestre/contrainte";
import { estRangeable, type TacheRangement } from "../orchestre/rangement";
import { classer } from "../reprise/tri";

/** Une tâche de plus, c'est une tâche courte : au-delà, elle ne tient pas dans la marge du jour. */
export const DUREE_MAX_PLACE = 60;

/**
 * Faut-il réserver une place à un objectif ce jour-là ? Non si une tâche du jour en sert un, ni si
 * la place a déjà été proposée pour ce jour : la ranger ou la déplacer est sa décision.
 */
export function placeARemplir(o: {
  tachesDuJour: Array<{ goalId?: number | null }>;
  generees: Array<{ goalId?: number | null }>;
}): boolean {
  return ![...o.tachesDuJour, ...o.generees].some((t) => t.goalId != null);
}

/**
 * Peut-on écrire une tâche pour cet objectif ? Jamais quand il ne lui reste que des étapes
 * verrouillées (ou aucune : tout est franchi). Sans étape posée, oui. Sans carte lisible, non.
 */
export function objectifTravaillable(objectifId: number, carte: CarteFil | null): boolean {
  if (!carte) return false;
  const etapes = carte.objectifs.find((o) => o.id === objectifId)?.etapes ?? [];
  return etapes.length === 0 || etapesActives(etapes).length > 0;
}

/** L'objectif du jour : le moins servi autour de ce jour, puis l'échéance la plus proche. */
export function choisirObjectif<T extends { id: number; dueDate?: Date | string | null }>(
  objectifs: T[], tachesAutour: Array<{ goalId?: number | null }>,
): T | null {
  const servi = (id: number) => tachesAutour.filter((t) => t.goalId === id).length;
  const echeance = (o: T) => (o.dueDate ? new Date(o.dueDate).getTime() : Number.MAX_SAFE_INTEGER);
  return [...objectifs].sort((a, b) => servi(a.id) - servi(b.id) || echeance(a) - echeance(b) || a.id - b.id)[0] ?? null;
}

type TacheDuJour = TacheRangement & { goalId?: number | null };
const ad = (t: { actionData?: unknown }) =>
  (t.actionData && typeof t.actionData === "object" && !Array.isArray(t.actionData) ? (t.actionData as Record<string, unknown>) : {});

/**
 * Journée pleine : qui laisse sa place ? La tâche souple la moins importante qui suffit, deux au
 * plus, sinon personne (null). Jamais un rituel, un post, une heure fixe ou choisie, une échéance,
 * une tâche critique, liée, posée par l'utilisatrice ou déjà au service d'un objectif ; jamais deux
 * fois la même, sinon elle glisserait de jour en jour.
 */
export function quiCedeSaPlace<T extends TacheDuJour>(o: {
  taches: T[]; aujourdhui: string; plancherAujourdhui?: number; liees: Set<number>;
  /** Vrai si la place est faite une fois ces tâches parties. */
  suffit: (retirees: T[]) => boolean;
}): T[] | null {
  const souples = o.taches
    .filter((t) => estRangeable(t, o.aujourdhui, o.plancherAujourdhui ?? 0)
      && classer(t).genre === "libre" && !t.critique && t.goalId == null && t.source !== "manual"
      && !o.liees.has(t.id) && ad(t).jourChoisi !== t.scheduledDate && !ad(t).cedeLaPlace
      && contrainteDe(t, { aujourdhui: o.aujourdhui }).echeance === null)
    .map((t) => ({ t, contrainte: { echeance: null, durete: null }, priority: t.priority, scheduledDate: t.scheduledDate }))
    .sort((a, b) => -comparerRang(a, b) || b.t.id - a.t.id)
    .map((x) => x.t);
  for (const t of souples) if (o.suffit([t])) return [t];
  for (let i = 0; i < souples.length; i++) {
    for (let j = i + 1; j < souples.length; j++) if (o.suffit([souples[i], souples[j]])) return [souples[i], souples[j]];
  }
  return null;
}
