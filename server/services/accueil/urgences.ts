// Accueil v2 (spec 2026-12-06-accueil-nouveau-look, objectif 3) : ce qui est urgent devient une tâche
// de la journée, placée au premier créneau libre. Un post du jour (ou de demain avant midi) pas validé,
// une publication échouée. Idempotent : une seule tâche ouverte par post.
import { etatPost, lundiDe, plusJours } from "@shared/atelier";
import { jourHeureParis } from "../atelier/validation";

export type PostUrgence = {
  id: number; title: string | null; scheduledFor: Date | string | null; publishedAt: unknown;
  postStatus: string | null; contentStatus: string | null; autoPost: boolean | null; supprimeLe: unknown;
  projectId: number | null; campaignId: number | null; consigne?: string | null;
};
export type NouvelleTacheUrgente = {
  title: string; scheduledDate: string; estimatedDuration: 5; urgent: true; type: "content"; category: "planning";
  source: "accueil_urgence"; contentId: number; projectId: number | null; campaignId: number | null; actionData: { lien: string };
};
export interface DepsUrgences {
  actif(userId: string): boolean;
  postsEntre(userId: string, debut: Date, fin: Date): Promise<PostUrgence[]>;
  tachesOuvertesDesPosts(userId: string, contentIds: number[]): Promise<{ contentId: number; source: string | null }[]>;
  /** Vrai si la tâche a été créée (refusée un jour non travaillé, par exemple). */
  creerTache(userId: string, t: NouvelleTacheUrgente): Promise<boolean>;
}

export const SOURCE_URGENCE = "accueil_urgence";
const JOUR = 86400000;
const titreCourt = (t: string | null) => { const s = (t ?? "").trim() || "sans titre"; return s.length > 60 ? s.slice(0, 60) : s; };

export async function passerUrgences(userId: string, maintenant: Date, deps: DepsUrgences): Promise<{ aValider: number; echecs: number }> {
  const bilan = { aValider: 0, echecs: 0 };
  if (!deps.actif(userId)) return bilan;
  const aujourdhui = jourHeureParis(maintenant).jour;
  const demain = plusJours(aujourdhui, 1);
  const posts = (await deps.postsEntre(userId, new Date(maintenant.getTime() - 8 * JOUR), new Date(maintenant.getTime() + 2 * JOUR)))
    .filter((p) => p.scheduledFor && !p.supprimeLe);
  if (posts.length === 0) return bilan;
  const dejaOuvertes = new Set((await deps.tachesOuvertesDesPosts(userId, posts.map((p) => p.id)))
    .filter((t) => t.source === SOURCE_URGENCE).map((t) => t.contentId));
  for (const p of posts) {
    if (dejaOuvertes.has(p.id)) continue;
    const quand = jourHeureParis(new Date(p.scheduledFor!));
    const etat = etatPost(p as any);
    let titre: string | null = null;
    let genre: "echecs" | "aValider" = "aValider";
    if (p.postStatus === "failed" && etat !== "publie" && new Date(p.scheduledFor!).getTime() >= maintenant.getTime() - 7 * JOUR) {
      titre = `Republier ou corriger « ${titreCourt(p.title)} »`;
      genre = "echecs";
    } else if ((etat === "a_rediger" || etat === "brouillon")
      && (quand.jour === aujourdhui || (quand.jour === demain && quand.heure < "12:00"))) {
      titre = `Valider le post « ${titreCourt(p.title)} »`;
    }
    if (!titre) continue;
    const cree = await deps.creerTache(userId, {
      title: titre, scheduledDate: aujourdhui, estimatedDuration: 5, urgent: true, type: "content", category: "planning",
      source: SOURCE_URGENCE, contentId: p.id, projectId: p.projectId ?? null, campaignId: p.campaignId ?? null,
      actionData: { lien: `/atelier?semaine=${lundiDe(quand.jour)}&post=${p.id}` },
    });
    if (cree) bilan[genre]++;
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
