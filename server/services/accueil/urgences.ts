// Accueil v2 (spec 2026-12-06-accueil-nouveau-look, objectif 3) : ce qui est urgent devient une tâche
// de la journée, placée au premier créneau libre. Un post pas validé qui part avant le prochain jour
// travaillé à midi (le vendredi : ceux du week-end et du lundi matin), une publication échouée. Idempotent : une seule tâche ouverte par post.
import { etatPost, lundiDe, plusJours } from "@shared/atelier";
import { jourHeureParis } from "../atelier/validation";

export type PostUrgence = {
  id: number; title: string | null; scheduledFor: Date | string | null; publishedAt: unknown;
  postStatus: string | null; contentStatus: string | null; autoPost: boolean | null; supprimeLe: unknown;
  projectId: number | null; campaignId: number | null; consigne?: string | null;
};
export type GenreUrgence = "valider" | "republier";
export type NouvelleTacheUrgente = {
  title: string; scheduledDate: string; estimatedDuration: 5; urgent: true; type: "content"; category: "planning";
  source: "accueil_urgence"; contentId: number; projectId: number | null; campaignId: number | null;
  actionData: { lien: string; genre: GenreUrgence };
};
/** Une tâche urgente déjà créée pour un post (ouverte, faite ou archivée). */
export type TacheUrgence = { id: number; contentId: number; genre: GenreUrgence; ouverte: boolean; creeLe: string };
export interface DepsUrgences {
  actif(userId: string): boolean;
  postsEntre(userId: string, debut: Date, fin: Date): Promise<PostUrgence[]>;
  /** Les posts par identifiant, corbeille comprise (pour fermer une urgence devenue fausse). */
  postsParIds(userId: string, ids: number[]): Promise<PostUrgence[]>;
  /** Toutes les tâches urgentes de l'utilisatrice des 8 derniers jours, plus celles encore ouvertes. */
  tachesUrgences(userId: string): Promise<TacheUrgence[]>;
  /** Ce jour s'il est travaillé, sinon le prochain qui l'est (une tâche un dimanche est refusée). */
  jourTravaille(userId: string, jour: string): Promise<string>;
  /** Vrai si la tâche a été créée. */
  creerTache(userId: string, t: NouvelleTacheUrgente): Promise<boolean>;
  archiverTache(userId: string, taskId: number): Promise<void>;
}

export const SOURCE_URGENCE = "accueil_urgence";
const JOUR = 86400000;
/** Après 20 h, plus de création : la tâche du jour serait déjà en retard demain matin. */
const HEURE_LIMITE = "20:00";
const titreCourt = (t: string | null) => { const s = (t ?? "").trim() || "sans titre"; return s.length > 60 ? s.slice(0, 60) : s; };

function genreDu(p: PostUrgence, maintenant: Date, aujourdhui: string, prochain: string): GenreUrgence | null {
  if (p.supprimeLe || !p.scheduledFor) return null;
  const etat = etatPost(p as any);
  if (p.postStatus === "failed" && etat !== "publie" && new Date(p.scheduledFor).getTime() >= maintenant.getTime() - 7 * JOUR) return "republier";
  const quand = jourHeureParis(new Date(p.scheduledFor));
  if ((etat === "a_rediger" || etat === "brouillon") && quand.jour >= aujourdhui && (quand.jour < prochain || (quand.jour === prochain && quand.heure < "12:00"))) return "valider";
  return null;
}

// Un passage à la fois par utilisatrice (deux onglets, le matin et un chargement) : un seul processus sert Naya.
const enCours = new Map<string, Promise<{ aValider: number; echecs: number }>>();

export function passerUrgences(userId: string, maintenant: Date, deps: DepsUrgences): Promise<{ aValider: number; echecs: number }> {
  const deja = enCours.get(userId);
  if (deja) return deja;
  const p = passerUrgencesSeul(userId, maintenant, deps).finally(() => enCours.delete(userId));
  enCours.set(userId, p);
  return p;
}

async function passerUrgencesSeul(userId: string, maintenant: Date, deps: DepsUrgences): Promise<{ aValider: number; echecs: number }> {
  const bilan = { aValider: 0, echecs: 0 };
  if (!deps.actif(userId)) return bilan;
  const { jour: aujourdhui, heure } = jourHeureParis(maintenant);
  // Le vendredi, un post du samedi ne peut plus attendre : son jour n'est pas un jour de travail.
  const prochain = await deps.jourTravaille(userId, plusJours(aujourdhui, 1));
  const urgences = await deps.tachesUrgences(userId);

  // 1. Fermer ce qui n'est plus vrai : post validé, publié, supprimé, republié.
  const ouvertes = urgences.filter((u) => u.ouverte);
  if (ouvertes.length) {
    const lus = new Map((await deps.postsParIds(userId, Array.from(new Set(ouvertes.map((u) => u.contentId))))).map((p) => [p.id, p]));
    for (const u of ouvertes) {
      const p = lus.get(u.contentId);
      const encore = p ? genreDu(p, maintenant, aujourdhui, prochain) === u.genre
        || (u.genre === "valider" && ["a_rediger", "brouillon"].includes(etatPost(p as any)) && !p.supprimeLe) : false;
      if (!encore) await deps.archiverTache(userId, u.id);
    }
  }

  // 2. Créer ce qui manque (jamais le soir).
  if (heure >= HEURE_LIMITE) return bilan;
  const posts = await deps.postsEntre(userId, new Date(maintenant.getTime() - 8 * JOUR), new Date(Date.parse(`${prochain}T23:59:59Z`)));
  for (const p of posts) {
    const genre = genreDu(p, maintenant, aujourdhui, prochain);
    if (!genre) continue;
    // Une urgence déjà créée aujourd'hui (même faite) ne revient pas ; une publication échouée, une seule fois.
    const deja = urgences.some((u) => u.contentId === p.id && u.genre === genre && (u.ouverte || genre === "republier" || u.creeLe === aujourdhui));
    if (deja) continue;
    const quand = jourHeureParis(new Date(p.scheduledFor!));
    const cree = await deps.creerTache(userId, {
      title: genre === "republier" ? `Republier ou corriger « ${titreCourt(p.title)} »` : `Valider le post « ${titreCourt(p.title)} »`,
      scheduledDate: await deps.jourTravaille(userId, aujourdhui), estimatedDuration: 5, urgent: true, type: "content", category: "planning",
      source: SOURCE_URGENCE, contentId: p.id, projectId: p.projectId ?? null, campaignId: p.campaignId ?? null,
      actionData: { lien: `/atelier?semaine=${lundiDe(quand.jour)}&post=${p.id}`, genre },
    });
    if (cree) bilan[genre === "republier" ? "echecs" : "aValider"]++;
  }
  return bilan;
}

/** Le matin : sous interrupteur, les tâches urgentes remplacent le rappel de la veille (pas de doublon). */
export async function rappelOuUrgences(
  userId: string, maintenant: Date,
  deps: { actif(userId: string): boolean; rappel(): Promise<unknown>; urgences(): Promise<unknown> },
): Promise<void> {
  if (deps.actif(userId)) await deps.urgences();
  else await deps.rappel();
}
