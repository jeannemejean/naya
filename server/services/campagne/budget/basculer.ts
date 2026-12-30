/**
 * Bascule des campagnes en cours vers le budget de production (spec 2026-12-04, objectif 8 et
 * précision 6). Une proposition à valider, une seule fois : retirer les posts déjà prévus qui
 * n'ont pas commencé ; leurs sujets restent dans le fil et seront réécrits dans le budget.
 * Chaque retrait est le geste de la reprise (`post_retire`), donc annulable dans « Ce que j'ai repris ».
 */
import { estPublieOuEnCours } from "../../refus-post/pur";
import { parisTodayString } from "../../../utils/timezone";
import { lundiDe } from "./budget";
import { outilAValider, type BilanExecution, type OutilPropose } from "../../agent/propositions";
import { budgetProductionActifPour } from "../../fil/interrupteur";

export type PostBascule = {
  id: number; title: string | null; campaignId: number | null; projectId: number | null; platform: string | null;
  sourceId: number | null; scheduledFor: Date | string | null; publishedAt: unknown; postStatus: string | null;
  mediaUrl: string | null; mediaIds: unknown;
};
export type ArgsBascule = { postIds: number[]; n: number; jusquau: string };

export const RAISON_BASCULE = "Au-delà de ton budget de production : son sujet reste dans le fil de la campagne.";

const aUnMedia = (p: PostBascule) => !!p.mediaUrl || (Array.isArray(p.mediaIds) && p.mediaIds.length > 0);

/** PURE. Posts de campagne à venir, non publiés, sources, sans média ni étape faite, hors messages privés. */
export function postsRetirables(
  posts: PostBascule[], taches: { contentId: number | null; completed: boolean | null }[], maintenant: Date,
  /** `${campaignId}|${titre}` des sujets que le budget a écrits : leurs posts restent. */
  ecrits: Set<string> = new Set(),
): PostBascule[] {
  const commences = new Set(taches.filter((t) => t.completed && t.contentId != null).map((t) => t.contentId));
  return posts.filter((p) => p.campaignId != null && p.sourceId == null
    && !ecrits.has(`${p.campaignId}|${p.title ?? ""}`)
    && p.scheduledFor != null && new Date(p.scheduledFor) > maintenant
    && (p.platform ?? "").toLowerCase() !== "instagram-dm"
    && !estPublieOuEnCours(p as any) && !aUnMedia(p) && !commences.has(p.id));
}

export interface DepsBascule {
  /** Posts de campagne à venir des projets qui ont un budget. */
  postsAVenir(userId: string, maintenant: Date): Promise<PostBascule[]>;
  tachesDe(userId: string, contentIds: number[]): Promise<{ id: number; contentId: number | null; completed: boolean | null; archivedAt: unknown }[]>;
  dejaProposee(userId: string): Promise<boolean>;
  proposer(userId: string, args: ArgsBascule, maintenant: Date): Promise<unknown>;
  retirer(contentId: number): Promise<void>;
  archiverTache(taskId: number): Promise<void>;
  journaliser(lignes: Record<string, unknown>[]): Promise<void>;
  /** Les projets dont des posts viennent d'être retirés : leurs sujets se réécrivent dans le budget. */
  ecrire(userId: string, projets: number[]): Promise<unknown>;
  /** Les ateliers des semaines touchées suivent (atelier/reajuster.ts). */
  reajusterAteliers(userId: string, lundis: string[]): Promise<void>;
  /** `${campaignId}|${angle}` des pièces du fil marquées écrites par le budget. */
  sujetsEcrits(userId: string): Promise<Set<string>>;
}

export async function proposerBascule(userId: string, maintenant: Date, deps: DepsBascule): Promise<{ proposee: boolean }> {
  if (await deps.dejaProposee(userId)) return { proposee: false };
  const posts = await deps.postsAVenir(userId, maintenant);
  if (posts.length === 0) return { proposee: false };
  const retirables = postsRetirables(posts, await deps.tachesDe(userId, posts.map((p) => p.id)), maintenant, await deps.sujetsEcrits(userId));
  if (retirables.length === 0) return { proposee: false };
  const jusquau = retirables.map((p) => parisTodayString(new Date(p.scheduledFor!))).sort().at(-1)!;
  await deps.proposer(userId, { postIds: retirables.map((p) => p.id), n: retirables.length, jusquau }, maintenant);
  return { proposee: true };
}

export async function executerBascule(
  userId: string, postIds: number[], maintenant: Date, deps: DepsBascule,
): Promise<{ retires: number }> {
  const voulus = new Set(postIds);
  const posts = (await deps.postsAVenir(userId, maintenant)).filter((p) => voulus.has(p.id));
  const taches = await deps.tachesDe(userId, posts.map((p) => p.id));
  // Relu à la validation : un post commencé entre-temps reste.
  const retirables = postsRetirables(posts, taches, maintenant, await deps.sujetsEcrits(userId));
  const lot = `bascule-${maintenant.toISOString()}`;
  const lignes: Record<string, unknown>[] = [];
  for (const p of retirables) {
    const quand = new Date(p.scheduledFor!);
    await deps.retirer(p.id);
    const archivees: number[] = [];
    for (const t of taches) {
      if (t.contentId === p.id && !t.completed && !t.archivedAt) { await deps.archiverTache(t.id); archivees.push(t.id); }
    }
    lignes.push({
      userId, lot, contentId: p.id, action: "post_retire", raison: RAISON_BASCULE,
      avant: { title: p.title, scheduledFor: quand.toISOString(), scheduledDate: parisTodayString(quand) },
      apres: { title: p.title, scheduledFor: null, archive: true, tachesArchivees: archivees },
    });
  }
  if (lignes.length) await deps.journaliser(lignes);
  const lundis = Array.from(new Set(retirables.map((p) => lundiDe(parisTodayString(new Date(p.scheduledFor!)))))).sort();
  if (lundis.length) await deps.reajusterAteliers(userId, lundis);
  const projets = Array.from(new Set(retirables.map((p) => p.projectId).filter((x): x is number => x != null)));
  if (projets.length) await deps.ecrire(userId, projets);
  return { retires: retirables.length };
}

// ─── Outil à valider et branchement réel ────────────────────────────────────


const SEPT_JOURS = 7 * 24 * 3600_000;

export const OUTIL_BASCULER_CAMPAGNES: OutilPropose = outilAValider<ArgsBascule>({
  nom: "basculer_campagnes",
  description: "Propose de retirer les posts de campagne déjà prévus et pas commencés, au-delà du budget de production ; leurs sujets restent dans le fil.",
  schema: {
    type: "object",
    properties: {
      postIds: { type: "array", items: { type: "integer" } },
      n: { type: "integer" },
      jusquau: { type: "string", description: "Jour (YYYY-MM-DD) du dernier post concerné." },
    },
    required: ["postIds", "n", "jusquau"],
  },
  dureeMs: SEPT_JOURS,
  async apercu(ctx, args) {
    if (!budgetProductionActifPour(ctx.userId)) return { erreur: "fil_inactif" };
    if (!Array.isArray(args.postIds) || args.postIds.length === 0) return { erreur: "rien_a_retirer" };
    return {
      resume: `Retirer ${args.postIds.length} post(s) prévu(s) d'ici le ${args.jusquau}, au-delà du budget de production`,
      changements: [{ libelle: "Posts prévus", avant: String(args.postIds.length), apres: "0 (sujets gardés dans le fil)" }],
      empreinte: [],
    };
  },
  async executer(ctx, args) {
    const bilan: BilanExecution = { reussis: [], echecs: [] };
    const { depsBascule } = await import("./basculer-deps");
    const { retires } = await executerBascule(ctx.userId, args.postIds, new Date(), depsBascule);
    bilan.reussis.push(`${retires} post(s) retiré(s) ; leurs sujets restent dans le fil de la campagne`);
    return bilan;
  },
});
