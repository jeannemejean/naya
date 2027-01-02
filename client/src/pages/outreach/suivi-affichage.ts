// Affichage du suivi d'un prospect (GET /api/leads/:id/suivi). Les types reprennent ceux du
// serveur (server/services/prospection/suivi.ts) : les garder identiques.

import type { LangueProspect } from "@shared/langue-prospect";
import type { PersonneFil } from "@shared/fil-prospection";

export type CodeEtatSuivi = "hors_sequence" | "a_valider" | "retenu" | "pret" | "invitation_envoyee"
  | "en_cours" | "a_repondu" | "termine" | "ecarte";

export type ActionSuivi =
  | { type: "valider" }
  | { type: "linkedin_a_envoyer"; outreachMessageId: number }
  | { type: "repondre"; conversationId: number }
  | { type: "invitation_acceptee" };

export type Reaction = { genre: "like" | "commentaire" | "abonne"; compte: "perso" | "page" | "instagram" };

export interface ElementFil {
  /** « reaction » : rien n'a été écrit ni reçu, `texte` est l'extrait du post. */
  type: "envoye" | "envoi_en_cours" | "recu" | "sortant" | "a_venir" | "reaction";
  canal: "linkedin" | "email" | "instagram";
  date: string | null;
  dateEstimee: boolean;
  stepId: number | null; stepOrder: number | null; role: string | null;
  texte: string; sujet: string | null;
  sansNote: boolean;
  /** Parti, puis refusé par la messagerie : cette personne ne l'a pas reçu. */
  refuse: boolean;
  accepteeLe: string | null;
  conditionAVenir: "si_acceptee" | "si_non_acceptee" | null;
  edite: boolean; qualite: "ok" | "a_revoir" | null;
  /** Ce que le contrôle qualité a relevé : une vraie faute (« à revoir ») ou une simple remarque. */
  defauts: { code: string; raison: string }[];
  action: ActionSuivi | null;
  reaction?: Reaction;
}

/** Langue de ses messages, ce qui la fait retenir, et les étapes à venir encore dans l'autre. Absente hors campagne. */
export type LangueSuivi = LangueProspect & { autres: number[] };

export interface Suivi { etat: { code: CodeEtatSuivi; phrase: string }; fil: ElementFil[]; action: ActionSuivi | null; langue?: LangueSuivi; /** Sa place dans le fil ; null hors campagne. */ personne?: PersonneFil | null }

export interface Libelle { cle: string; params: Record<string, string>; condition?: string }

const fmt = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" });
const jour = (iso: string) => fmt.format(new Date(iso));

/** Clé i18n et paramètres de la ligne de titre d'un élément du fil. `role` reste une clé de rôle. */
export function libelleElement(e: ElementFil): Libelle {
  const role = e.role ?? "";
  let l: Libelle;
  if (e.type === "reaction") {
    l = { cle: `outreach.suivi.libelles.reaction.${e.reaction?.genre ?? "like"}.${e.reaction?.compte ?? "perso"}`, params: { date: e.date ? jour(e.date) : "" } };
  } else if (e.type === "recu") l = { cle: "outreach.suivi.libelles.recu", params: { date: e.date ? jour(e.date) : "" } };
  else if (e.type === "sortant") l = { cle: "outreach.suivi.libelles.sortant", params: { date: e.date ? jour(e.date) : "" } };
  else if (e.type === "envoi_en_cours") l = { cle: "outreach.suivi.libelles.enCours", params: { role } };
  else if (e.type === "envoye") {
    l = e.accepteeLe
      ? { cle: "outreach.suivi.libelles.envoyeAcceptee", params: { role, date: e.date ? jour(e.date) : "", acceptee: jour(e.accepteeLe) } }
      : { cle: "outreach.suivi.libelles.envoye", params: { role, date: e.date ? jour(e.date) : "" } };
  } else {
    l = e.date
      ? { cle: "outreach.suivi.libelles.aVenirDate", params: { role, date: jour(e.date) } }
      : { cle: "outreach.suivi.libelles.aVenir", params: { role } };
  }
  if (e.conditionAVenir === "si_acceptee") l.condition = "outreach.suivi.libelles.siAcceptee";
  if (e.conditionAVenir === "si_non_acceptee") l.condition = "outreach.suivi.libelles.siNonAcceptee";
  return l;
}

/**
 * Tant que l'invitation n'est ni acceptée ni tranchée, la séquence a deux branches : la branche
 * « si elle n'accepte pas » se range à part (repliée à l'écran) pour que le fil se lise d'un trait.
 */
export function grouperFil(fil: ElementFil[]): { principal: ElementFil[]; nonAcceptee: ElementFil[] } {
  return {
    principal: fil.filter((e) => e.conditionAVenir !== "si_non_acceptee"),
    nonAcceptee: fil.filter((e) => e.conditionAVenir === "si_non_acceptee"),
  };
}

/**
 * Messages à venir pas encore écrits, tant que rien n'est parti (à valider, retenu, prêt) : tout doit
 * être relu avant de valider. En séquence, les suivants s'écrivent au moment de partir.
 */
export function messagesManquants(s: Suivi): number {
  if (!["a_valider", "retenu", "pret"].includes(s.etat.code)) return 0;
  return s.fil.filter((e) => e.type === "a_venir" && !e.texte && !e.sansNote).length;
}

/**
 * Geste enregistré (« Valider », « Je l'ai envoyé »…) mais fiche pas encore relue : la relecture prend
 * ~5 s, et pendant ce temps l'ancien bouton ne doit pas être proposé une deuxième fois. Une relecture
 * ratée compte aussi : ce qui est affiché date d'avant le geste.
 */
export const gesteEnAttenteDeRelecture = (fait: boolean, lecture: { isFetching: boolean; isError: boolean }): boolean =>
  fait && (lecture.isFetching || lecture.isError);
