// Ranger au lieu de supprimer (16 déc. 2026). « Mettre en pause » une campagne effaçait ses posts à
// venir, « Redémarrer » effaçait les tâches à venir : les deux les mettent de côté, et tout peut
// revenir. Chaque rangement est une ligne de `agent_actions` ; posts et tâches portent son instant
// (`supprime_le`, `archived_at`), ce qui les distingue de ce qu'elle a jeté elle-même. PUR.
import { TYPE_ATELIER, TYPE_VALIDATION, lundiDe } from "@shared/atelier";
import { SOURCE_VIE_PERSO } from "@shared/vie-perso";
import { localWallClock, parisTodayString, wallClockToInstant } from "../../utils/timezone";

export const OUTIL_PAUSE = "pause_campagne";
export const OUTIL_REDEMARRAGE = "redemarrer_planning";

/** Ce que garde `agent_actions.lignes` pour un rangement. */
export interface Rangement {
  /** L'instant posé sur chaque post et chaque tâche rangés. */
  le: string;
  taches: number[];
  campagneId?: number;
  posts?: number[];
  /** Posts qui allaient partir tout seuls : à valider de nouveau au retour. */
  programmes?: number[];
  /** Rendu, ou sans objet (plan repensé, ligne fermée) : il ne sert plus. */
  closLe?: string;
}

/**
 * Les tâches que Naya pose une seule fois pour un fait précis (une réponse, une échéance, un mail…)
 * et retrouve par leur origine : rangées, elle les croirait traitées et ne les reposerait jamais.
 */
const SUIVIES = new Set([
  SOURCE_VIE_PERSO, "plan_rebours", "relance_envoi", "relance_prospect", "reponse_prospect", "proposition_prospect", "prospection",
  "accueil_client", "accueil_urgence", "publication_echec", "reconnexion_compte", "premier_commentaire", "fil_mail", "fil_cloture",
  "appel_offres", "veille_ao", "engagement", "communaute", "relais", "milestone_trigger",
]);

export interface TacheRangeable {
  source?: string | null; type?: string | null; taskType?: string | null; schedulingMode?: string | null;
  completed?: boolean | null; archivedAt?: unknown;
  ritualId?: number | null; contentId?: number | null; leadId?: number | null;
}

/** « Redémarrer » range le plan proposé et les tâches libres ; ce qui tient à un fait ou à une heure reste. */
export function rangeEnRedemarrant(t: TacheRangeable): boolean {
  if (t.completed || t.archivedAt) return false;
  if (t.ritualId != null || t.contentId != null || t.leadId != null) return false;
  if (t.type === "milestone" || t.schedulingMode === "fixed") return false;
  if (t.taskType === TYPE_ATELIER || t.taskType === TYPE_VALIDATION) return false;
  return !SUIVIES.has(t.source ?? "");
}

const JOUR = 86_400_000;
const SEMAINE = 7 * JOUR;
const plusJours = (j: string, n: number) => new Date(Date.parse(`${j}T00:00:00Z`) + n * JOUR).toISOString().slice(0, 10);

const hhmm = (d: Date) => {
  const m = localWallClock("Europe/Paris", d).minuteOfDay;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Le même jour de la semaine, à la même heure de Paris, `semaines` plus tard. */
export function memeHeurePlusSemaines(d: Date, semaines: number): Date {
  return semaines === 0 ? d : wallClockToInstant("Europe/Paris", plusJours(parisTodayString(d), 7 * semaines), hhmm(d));
}

/**
 * De combien de semaines entières la campagne glisse à la reprise. Aucun post n'a vu sa date passer :
 * zéro, tout reste où c'était. Sinon le minimum qui remet le premier à venir : l'ordre, les jours et
 * les heures sont gardés. Sans post rangé, le plan reprend là où il s'était arrêté.
 */
export function decalageAuRetour({ posts, le, maintenant, auMoins = 0 }: { posts: Date[]; le: Date; maintenant: Date; auMoins?: number }): number {
  if (posts.length === 0) {
    const lundi = (d: Date) => Date.parse(`${lundiDe(parisTodayString(d))}T00:00:00Z`);
    return Math.max(auMoins, Math.round((lundi(maintenant) - lundi(le)) / SEMAINE));
  }
  const premier = new Date(Math.min(...posts.map((p) => p.getTime())));
  let n = Math.max(auMoins, Math.floor((maintenant.getTime() - premier.getTime()) / SEMAINE));
  while (memeHeurePlusSemaines(premier, n) <= maintenant) n++;
  return n;
}

const NOMBRES: Record<string, number> = { un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8 };

/**
 * « Décaler de 2 semaines », seule consigne de la note : le nombre de semaines, appliqué aux posts et
 * au plan. Toute autre note (« décale LinkedIn de 2 semaines, garde le reste ») rend 0 : elle ne vaut
 * pas pour toute la campagne.
 */
export function semainesDemandees(note: string | null | undefined): number {
  const m = (note ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/’/g, "'").toLowerCase().trim()
    .match(/^(?:decale[rz]?|repousse[rz]?|reporte[rz]?)(?: tout| la campagne| le plan| les posts| les taches)?(?: de | d')(\d{1,2}|[a-z]+) semaines?\s*[.!]?$/);
  if (!m) return 0;
  const n = NOMBRES[m[1]] ?? Number(m[1]);
  return n >= 1 && n <= 26 ? n : 0;
}

/** Le jour de chaque tâche au retour : décalé d'autant, jamais dans le passé (elle perd alors son heure). */
export function calendrierAuRetour(
  taches: Array<{ id: number; scheduledDate: string | null }>, semaines: number, aujourdhui: string,
): Array<{ id: number; jour: string | null; garderHeure: boolean }> {
  return taches.map(({ id, scheduledDate }) => {
    if (!scheduledDate) return { id, jour: null, garderHeure: true };
    const jour = plusJours(scheduledDate, 7 * semaines);
    return jour < aujourdhui ? { id, jour: aujourdhui, garderHeure: false } : { id, jour, garderHeure: true };
  });
}
