// Ce qui attend une suite : Naya le règle elle-même, chaque matin, sans liste à trier (décision de
// Jeanne du 21 déc. 2026). Remplace la « réconciliation du lundi » et sa carte « Décider de ce qui
// attend une suite », qui lui laissait le tri de 30 lignes.
//
// Réponses de prospects « à traiter » :
// - tu as déjà répondu (dernier message sortant), sans tâche ouverte : traitée ;
// - sa tâche est cochée : traitée (répondu hors de Naya, ou rien à répondre) ;
// - sa tâche a été supprimée ou archivée : abandonnée, traitée — jamais recréée (comme un mail dont
//   la tâche « Répondre » a disparu) ;
// - jamais eu de tâche : la tâche « Répondre à X » est posée aujourd'hui, comme à l'arrivée de la
//   réponse, si elle a moins de 14 jours ; plus vieille (ou sans date), traitée : rien ne s'empile ;
// - sa tâche est ouverte : rien.
// Posts à valider de J+4 à J+14, de campagne ou non, sans tâche d'atelier ouverte pour leur semaine
// (ni tâche du post) : l'atelier de leur semaine est posé. UNE tâche par semaine, 90 min au plus, et
// une seule création : archivé ou supprimé, il ne revient pas. Ceux des 3 prochains jours sont dans
// « À valider » du matin.
// Mails dont la tâche « Répondre » a été supprimée : abandonnés, plus rien n'est signalé.
//
// Rien n'est envoyé à personne : tout se passe dans Naya. Ce module n'importe ni la base ni le
// stockage : les sources sont injectées (suites-deps.ts).
import { etatPost, lundiDe } from "@shared/atelier";
import { parisTodayString } from "../../utils/timezone";
import { debutJourParis, FENETRE_VALIDATION_JOURS, jourParis } from "./creation";

export const FRAICHEUR_REPONSE_JOURS = 14;
export const FENETRE_POSTS_JOURS = 14;
const JOUR_MS = 24 * 3600_000;

export interface ConversationATraiter {
  id: number;
  taskId: number | null;
  /** La tâche liée si elle existe encore, sinon null. */
  tache: { completed: boolean; archivedAt: Date | null } | null;
  /** Sens du dernier message de la conversation. */
  dernierSens: string | null;
  /** Dernier message de la conversation. */
  derniereActivite: Date | null;
}

export interface PostASuivre {
  id: number; title?: string | null; platform?: string | null; scheduledFor?: Date | string | null;
  publishedAt?: Date | string | null; postStatus?: string | null; contentStatus?: string | null; autoPost?: boolean | null;
  consigne?: string | null; campaignId?: number | null; body?: string | null; tendanceProjetId?: number | null;
}

export interface DepsSuites {
  /** Conversations `a_traiter` de prospects non archivés. */
  conversationsATraiter(userId: string): Promise<ConversationATraiter[]>;
  /** Statut `traitee`, lue ; sa tâche ouverte éventuelle n'est pas concernée (elle n'en a pas). */
  marquerTraitee(userId: string, conversationId: number): Promise<void>;
  /** La tâche « Répondre à X » d'aujourd'hui ; false si une autre l'a posée entre-temps. */
  poserTacheReponse(userId: string, conversationId: number): Promise<boolean>;
  posts(userId: string, debut: Date, fin: Date): Promise<PostASuivre[]>;
  /** Tâches NON faites et NON archivées : d'atelier (ou de validation) de ces semaines, ou liées à ces posts. */
  tachesDeProduction(userId: string, semaines: string[], postIds: number[]): Promise<{ semaine: string | null; contentId: number | null }[]>;
  /** Pose l'atelier de ces semaines (lundis), une fois chacune, pour leurs posts prévus après `apres`. */
  poserAteliers(userId: string, semaines: string[], aujourdhui: string, apres: Date): Promise<{ creees: number }>;
}

export interface BilanSuites { traitees: number; taches: number; ateliers: number }

export type SortConversation = "traitee" | "tache" | null;

export function sortDeLaConversation(c: ConversationATraiter, maintenant: Date): SortConversation {
  const ouverte = c.tache != null && !c.tache.completed && !c.tache.archivedAt;
  if (ouverte) return null;
  if (c.dernierSens === "sortant") return "traitee";
  if (c.tache?.completed) return "traitee";
  if (c.taskId != null) return "traitee"; // supprimée ou archivée : abandonnée
  const recente = c.derniereActivite != null
    && maintenant.getTime() - new Date(c.derniereActivite).getTime() <= FRAICHEUR_REPONSE_JOURS * JOUR_MS;
  return recente ? "tache" : "traitee";
}

/** L'instant à partir duquel un post à valider n'est plus dans « À valider » du matin. */
const finDesPostsDuMatin = (maintenant: Date) => new Date(maintenant.getTime() + FENETRE_VALIDATION_JOURS * JOUR_MS);

/** Les semaines (lundis) des posts à valider de J+4 à J+14 sans atelier ouvert ni tâche propre. */
export async function semainesSansAtelier(userId: string, maintenant: Date, d: Pick<DepsSuites, "posts" | "tachesDeProduction">): Promise<string[]> {
  const debut = debutJourParis(maintenant);
  const fin = new Date(maintenant.getTime() + FENETRE_POSTS_JOURS * JOUR_MS);
  const apres = finDesPostsDuMatin(maintenant);
  const aValider = (await d.posts(userId, debut, fin))
    .map((p) => ({ p, s: p.scheduledFor ? new Date(p.scheduledFor) : null }))
    .filter((x): x is { p: PostASuivre; s: Date } => x.s != null && x.s.getTime() >= debut.getTime() && x.s.getTime() <= fin.getTime())
    .map((x) => ({ ...x, semaine: lundiDe(jourParis(x.s)) }))
    .filter((x) => { const e = etatPost(x.p); return e === "brouillon" || e === "a_rediger"; })
    // Prévu dans les 3 jours : déjà dans « À valider » du même matin.
    .filter((x) => x.s.getTime() > apres.getTime());
  if (aValider.length === 0) return [];
  const semaines = [...new Set(aValider.map((x) => x.semaine))].sort();
  const ouvertes = await d.tachesDeProduction(userId, semaines, aValider.map((x) => x.p.id).sort((a, b) => a - b));
  const semainesCouvertes = new Set(ouvertes.map((t) => t.semaine).filter(Boolean));
  const postsCouverts = new Set(ouvertes.map((t) => t.contentId).filter((x) => x != null));
  const aCouvrir = aValider.filter((x) => !semainesCouvertes.has(x.semaine) && !postsCouverts.has(x.p.id));
  return [...new Set(aCouvrir.map((x) => x.semaine))].sort();
}

/** Chaque sujet est réglé à part : une panne n'empêche pas le reste, et rien ne remonte. */
export async function reglerLesSuites(userId: string, maintenant: Date, deps?: DepsSuites): Promise<BilanSuites> {
  const d = deps ?? (await import("./suites-deps")).depsSuites;
  const bilan: BilanSuites = { traitees: 0, taches: 0, ateliers: 0 };

  try {
    for (const c of await d.conversationsATraiter(userId)) {
      const sort = sortDeLaConversation(c, maintenant);
      if (!sort) continue;
      try {
        if (sort === "traitee") { await d.marquerTraitee(userId, c.id); bilan.traitees++; }
        else if (await d.poserTacheReponse(userId, c.id)) bilan.taches++;
      } catch (e: any) {
        console.error(`[suites] conversation ${c.id} laissée telle quelle user=${userId} :`, e?.message ?? e);
      }
    }
  } catch (e: any) {
    console.error(`[suites] réponses illisibles user=${userId} :`, e?.message ?? e);
  }

  try {
    const semaines = await semainesSansAtelier(userId, maintenant, d);
    if (semaines.length > 0) {
      bilan.ateliers = (await d.poserAteliers(userId, semaines, parisTodayString(maintenant), finDesPostsDuMatin(maintenant))).creees;
    }
  } catch (e: any) {
    console.error(`[suites] ateliers des posts non posés user=${userId} :`, e?.message ?? e);
  }

  if (bilan.traitees || bilan.taches || bilan.ateliers) console.log(`[suites] user=${userId} → ${JSON.stringify(bilan)}`);
  return bilan;
}
