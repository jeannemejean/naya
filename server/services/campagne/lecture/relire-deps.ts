// Branchement réel de la relecture de la semaine (spec 2026-12-09). La logique est dans relire.ts.
import { and, eq, gte, inArray, isNotNull, isNull } from "drizzle-orm";
import { campaigns, content, engagementPersonnes, engagementPosts, messagesCommunaute, socialAccounts } from "@shared/schema";
import { LECTURES_GARDEES, type LectureCampagne } from "@shared/lecture-campagne";
import { db } from "../../../db";
import type { PiecePlan } from "../budget/pieces";
import type { DepsRelecture } from "./relire";
import { sansPropres } from "./signaux";

const iso = (d: Date | string | null) => (d == null ? null : new Date(d).toISOString());

export const depsRelecture: DepsRelecture = {
  async campagne(campaignId) {
    const [c] = await db.select({
      nom: campaigns.name, objectif: campaigns.objective, coreMessage: campaigns.coreMessage,
      phases: campaigns.phases, messagingFramework: campaigns.messagingFramework, lectures: campaigns.lectures,
    }).from(campaigns).where(eq(campaigns.id, campaignId)).limit(1);
    if (!c) return null;
    return { ...c, objectif: c.objectif ?? "", lectures: Array.isArray(c.lectures) ? (c.lectures as LectureCampagne[]) : [] };
  },

  async postsPublies(userId, projectId, depuis) {
    const lignes = await db.select({
      id: content.id, title: content.title, body: content.body, postFormat: content.postFormat, pillar: content.pillar,
      forme: content.forme, platform: content.platform, campaignId: content.campaignId, publishedAt: content.publishedAt,
      platformPostId: content.platformPostId, scheduledFor: content.scheduledFor,
    }).from(content).where(and(
      eq(content.userId, userId), eq(content.projectId, projectId), isNull(content.supprimeLe),
      isNotNull(content.publishedAt), gte(content.publishedAt, depuis),
    ));
    return lignes.map((l) => ({
      id: l.id, titre: (l.title ?? l.body ?? "").slice(0, 120), format: l.postFormat ?? "", pilier: l.pillar, forme: l.forme,
      plateforme: l.platform ?? "", campagneId: l.campaignId, publieLe: iso(l.publishedAt)!, texte: l.body ?? "", platformPostId: l.platformPostId,
      prevuLe: iso(l.scheduledFor),
    }));
  },

  async stats(userId, projectId, maintenant) {
    const { statsDuProjet } = await import("../../metricool/releve");
    return statsDuProjet(userId, projectId, maintenant);
  },

  async messages(userId, contentIds) {
    if (contentIds.length === 0) return [];
    const lignes = await db.select({
      contentId: messagesCommunaute.contentId, type: messagesCommunaute.type, prospect: messagesCommunaute.prospect,
      categorie: messagesCommunaute.categorie, categorieCorrigee: messagesCommunaute.categorieCorrigee,
      statut: messagesCommunaute.statut, auteurId: messagesCommunaute.auteurId, auteurHandle: messagesCommunaute.auteurHandle,
    }).from(messagesCommunaute).where(and(eq(messagesCommunaute.userId, userId), inArray(messagesCommunaute.contentId, contentIds)));
    // Les messages du compte lui-même (premier commentaire posé par Naya, réponses) ne sont pas de la réception.
    const comptes = await db.select({ id: socialAccounts.accountId, nom: socialAccounts.accountName })
      .from(socialAccounts).where(eq(socialAccounts.userId, userId));
    const propres = {
      ids: new Set(comptes.map((c) => c.id).filter((x): x is string => !!x)),
      handles: new Set(comptes.map((c) => (c.nom ?? "").replace(/^@/, "").trim().toLowerCase()).filter(Boolean)),
    };
    return sansPropres(lignes.flatMap((l) => (l.contentId == null ? [] : [{
      contentId: l.contentId, type: l.type, prospect: l.prospect, categorie: l.categorieCorrigee ?? l.categorie,
      statut: l.statut, auteurId: l.auteurId, auteurHandle: l.auteurHandle,
    }])), propres);
  },

  async engagement(userId, depuis) {
    const posts = await db.select({ cle: engagementPosts.cle, texte: engagementPosts.texte, publieLe: engagementPosts.publieLe })
      .from(engagementPosts).where(and(eq(engagementPosts.userId, userId), gte(engagementPosts.publieLe, depuis)));
    if (posts.length === 0) return { posts: [], personnes: [] };
    const personnes = await db.select({ postCle: engagementPersonnes.postCle, statut: engagementPersonnes.statut, raison: engagementPersonnes.raison })
      .from(engagementPersonnes).where(and(eq(engagementPersonnes.userId, userId), inArray(engagementPersonnes.postCle, posts.map((p) => p.cle))));
    return { posts: posts.map((p) => ({ cle: p.cle, texte: p.texte ?? "", publieLe: iso(p.publieLe) })), personnes };
  },

  async formes(userId, projectId) {
    const { formesDuProjet } = await import("../../cerveau/prospection-contenu-deps");
    return formesDuProjet(userId, projectId);
  },

  async ecrire(userId, projectId, prompt) {
    const { callClaudeWithContext, CLAUDE_MODELS } = await import("../../claude");
    return callClaudeWithContext({
      // Une analyse pour l'utilisatrice, pas un post : pas de voix de marque (destinataire par défaut).
      userId, projectId, userMessage: prompt, model: CLAUDE_MODELS.smart, max_tokens: 4000, temperature: 0.4,
    } as any);
  },

  async titresPrevus(userId, campaignId) {
    const { depsSemaine } = await import("../budget/ecrire-semaine-deps");
    return depsSemaine.titresPrevus(userId, campaignId);
  },

  // Plan et lecture dans la même transaction : refusé si le fil a bougé depuis la lecture, ou si ce lundi est déjà lu.
  async enregistrer(campaignId, plan, lecture, avant) {
    return db.transaction(async (tx) => {
      const [c] = await tx.select({ plan: campaigns.contentPlan, lectures: campaigns.lectures })
        .from(campaigns).where(eq(campaigns.id, campaignId)).for("update");
      if (!c) return false;
      const lectures = Array.isArray(c.lectures) ? (c.lectures as LectureCampagne[]) : [];
      if (lectures.some((l) => l.lundi === lecture.lundi)) return false;
      if (JSON.stringify(c.plan ?? []) !== JSON.stringify(avant as PiecePlan[])) return false;
      await tx.update(campaigns).set({
        contentPlan: plan, lectures: [...lectures, lecture].slice(-LECTURES_GARDEES), updatedAt: new Date(),
      } as any).where(eq(campaigns.id, campaignId));
      return true;
    });
  },
};
